# Issue #340 — Administration de Boussole Soutien Scolaire : fiches et mises en relation (Claude)
"""Routes réservées au super administrateur (jeton « admin », second facteur), journalisées.

Le traitement général d'une demande (statut, issue, notes, export, effacement) reste dans « Accueil et demandes »
(#172) ; ce module ajoute ce qui est propre au soutien scolaire :
- relire, corriger, valider ou renvoyer « à corriger » la fiche d'un professeur ;
- obtenir le texte d'une fiche **validée**, seul format transmissible à une famille ;
- rattacher des fiches validées à la demande d'une famille (mise en relation manuelle).
"""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from app import accueil, journal
from app.auth import AdminCourant, SessionDB
from app.db import models
from app.soutien import donnees, fiches
from app.soutien.donnees import Classe, Matiere

router = APIRouter(prefix="/admin")


class ResumeDemande(BaseModel):
    id: int  # identifiant de la demande dans « Accueil et demandes »
    reference: str
    type: str
    statut: str
    cree_le: datetime
    matieres: list[str]
    classes: list[str]  # classe de l'élève, ou niveaux du professeur
    offre: str | None = None
    offre_ouverte: bool | None = None
    fiche_statut: str | None = None
    propositions: list[str] = []
    prospection: bool


class Fiche(BaseModel):
    nom_affiche: Annotated[str, Field(min_length=1, max_length=80)]
    presentation: Annotated[str, Field(min_length=20, max_length=1000)]
    matieres: Annotated[list[Matiere], Field(min_length=1, max_length=3)]
    niveaux: Annotated[list[Classe], Field(min_length=1, max_length=12)]
    formats: Annotated[list[Literal["individuel", "groupe"]], Field(min_length=1, max_length=2)]
    modalites: Annotated[list[Literal["presentiel", "distance"]], Field(min_length=1, max_length=2)]
    zone_deplacement: Annotated[str, Field(max_length=200)] | None = None
    diplomes: Annotated[str, Field(min_length=5, max_length=1500)]
    experiences: Annotated[str, Field(min_length=5, max_length=2000)]
    approche: Annotated[str, Field(min_length=20, max_length=1500)]
    disponibilites: Annotated[str, Field(min_length=3, max_length=500)]

    _nettoyage = field_validator(
        "nom_affiche", "presentation", "zone_deplacement", "diplomes", "experiences", "approche", "disponibilites",
        mode="before",
    )(accueil.nettoyer)

    @field_validator("niveaux")
    @classmethod
    def _niveaux(cls, v: list[str]) -> list[str]:
        return donnees.verifier_classes(v)

    @model_validator(mode="after")
    def _zone(self):
        if "presentiel" not in self.modalites:
            self.zone_deplacement = None
        elif not self.zone_deplacement:
            raise ValueError("Zone de déplacement nécessaire pour des cours en présentiel.")
        return self


class FicheProfesseur(BaseModel):
    reference: str
    statut: Literal["brouillon", "validee", "a-corriger"]
    fiche: dict  # contenu tel qu'enregistré (liste blanche `fiches.CHAMPS`)
    validation: dict | None  # {"par": id de l'administrateur, "le": date ISO}
    motif: str | None


class Decision(BaseModel):
    decision: Literal["valider", "a-corriger"]
    motif: Annotated[str, Field(max_length=500)] | None = None

    _nettoyage = field_validator("motif", mode="before")(accueil.nettoyer)

    @model_validator(mode="after")
    def _motif(self):
        if self.decision == "a-corriger" and not self.motif:
            raise ValueError("Indiquer ce qui est à corriger.")
        return self


class Propositions(BaseModel):
    fiches: Annotated[list[Annotated[str, Field(max_length=20)]], Field(max_length=10)]


def _resume(d: models.DemandeAccueil) -> ResumeDemande:
    x = d.details
    famille = x["type"] == donnees.DEMANDE_FAMILLE
    return ResumeDemande(
        id=d.id, reference=d.reference, type=x["type"], statut=d.statut, cree_le=d.cree_le,
        matieres=x.get("matieres") or [],
        classes=[x["eleve"]["classe"]] if famille else x.get("niveaux") or [],
        offre=x.get("offre"), offre_ouverte=x.get("offre_ouverte"), fiche_statut=x.get("fiche_statut"),
        propositions=x.get("propositions") or [], prospection=bool((x.get("prospection") or {}).get("accord")),
    )


def _fiche(d: models.DemandeAccueil) -> FicheProfesseur:
    x = d.details
    return FicheProfesseur(
        reference=d.reference, statut=x["fiche_statut"], fiche=x["fiche"],
        validation=x.get("fiche_validation"), motif=x.get("fiche_motif"),
    )


def _instantane(d: models.DemandeAccueil) -> dict:
    return {"fiche_statut": d.details.get("fiche_statut"), "fiche_motif": d.details.get("fiche_motif")}


@router.get("/demandes", response_model=list[ResumeDemande])
def lister(
    admin: AdminCourant, session: SessionDB, type: Literal["demande-famille", "profil-professeur"]
) -> list[ResumeDemande]:
    return [_resume(d) for d in donnees.demandes(session, type)]


@router.get("/fiches/{reference}", response_model=FicheProfesseur)
def lire_fiche(reference: str, admin: AdminCourant, session: SessionDB) -> FicheProfesseur:
    return _fiche(donnees.demande(session, reference, donnees.PROFIL_PROFESSEUR))


@router.put("/fiches/{reference}", response_model=FicheProfesseur)
def corriger_fiche(reference: str, corps: Fiche, admin: AdminCourant, session: SessionDB) -> FicheProfesseur:
    """Correction par l'administration : la fiche repasse en brouillon et doit être validée à nouveau."""
    d = donnees.demande(session, reference, donnees.PROFIL_PROFESSEUR)
    avant = _instantane(d)
    donnees.modifier(d, fiche=corps.model_dump(), fiche_statut="brouillon", fiche_validation=None, fiche_motif=None)
    journal.noter(session, admin, "corriger-fiche", "demande-accueil", d.id, avant, _instantane(d))
    session.commit()
    return _fiche(d)


@router.post("/fiches/{reference}/decision", response_model=FicheProfesseur)
def decider(reference: str, corps: Decision, admin: AdminCourant, session: SessionDB) -> FicheProfesseur:
    d = donnees.demande(session, reference, donnees.PROFIL_PROFESSEUR)
    avant = _instantane(d)
    if corps.decision == "valider":
        try:
            Fiche.model_validate(d.details["fiche"])  # une fiche incomplète ou hors des niveaux ouverts ne se valide pas
        except ValidationError:
            raise HTTPException(status.HTTP_409_CONFLICT, "Fiche incomplète : la corriger avant de la valider.") from None
        donnees.modifier(
            d, fiche_statut="validee", fiche_motif=None,
            fiche_validation={"par": admin.id, "le": accueil.maintenant().isoformat()},
        )
    else:
        donnees.modifier(d, fiche_statut="a-corriger", fiche_motif=corps.motif, fiche_validation=None)
    journal.noter(session, admin, f"fiche-{corps.decision}", "demande-accueil", d.id, avant, _instantane(d))
    session.commit()
    return _fiche(d)


@router.get("/fiches/{reference}/texte", response_class=PlainTextResponse)
def texte_fiche(reference: str, admin: AdminCourant, session: SessionDB) -> str:
    """Texte à transmettre à une famille : seulement une fiche validée."""
    d = donnees.demande(session, reference, donnees.PROFIL_PROFESSEUR)
    if d.details.get("fiche_statut") != "validee":
        raise HTTPException(status.HTTP_409_CONFLICT, "Fiche non validée : elle ne peut pas être transmise.")
    return fiches.texte(d.details["fiche"])


@router.put("/familles/{reference}/propositions", response_model=ResumeDemande)
def proposer(reference: str, corps: Propositions, admin: AdminCourant, session: SessionDB) -> ResumeDemande:
    """Mise en relation manuelle : les fiches proposées à une famille, toutes validées (liste remplacée)."""
    d = donnees.demande(session, reference, donnees.DEMANDE_FAMILLE)
    refs = list(dict.fromkeys(corps.fiches))
    for ref in refs:
        p = donnees.demande(session, ref, donnees.PROFIL_PROFESSEUR)
        if p.details.get("fiche_statut") != "validee":
            raise HTTPException(status.HTTP_409_CONFLICT, f"Fiche {ref} non validée : elle ne peut pas être proposée.")
    avant = {"propositions": d.details.get("propositions") or []}
    donnees.modifier(d, propositions=refs)
    journal.noter(session, admin, "proposer-professeurs", "demande-accueil", d.id, avant, {"propositions": refs})
    session.commit()
    return _resume(d)
