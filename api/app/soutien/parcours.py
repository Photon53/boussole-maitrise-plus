# Issue #340 — Parcours publics de Boussole Soutien Scolaire : famille et professeur (Claude)
"""Formulaires publics, sans compte : demande d'une famille et profil guidé d'un professeur.

Chaque envoi devient une demande d'« Accueil et demandes » (file « famille » ou « candidature »), d'origine
« extension » ; rien d'autre n'est créé : ni compte, ni accès, ni abonnement, ni envoi de message. Un formulaire est
fermé tant que le module n'est pas ouvert (`BOUSSOLE_SOUTIEN_ACTIF`), que la durée de conservation de sa file n'est
pas fixée (`PKP_ACCUEIL_CONSERVATION_JOURS`) ou que le responsable du traitement et son contact ne sont pas réglés.

Base légale : la demande elle-même (le traitement sert à y répondre) ; l'information est affichée et sa lecture
confirmée. L'accord pour recevoir l'offre Boussole (prospection) est **facultatif, distinct, jamais pré-coché**, et
horodaté. Élève : prénom et classe seulement (RGPD-1).
"""

import json
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from app import accueil, collaboration, limitation
from app.auth import SessionDB
from app.config import settings
from app.soutien import donnees, fiches
from app.soutien.configuration import Offre, reglages
from app.soutien.donnees import Classe, Matiere

router = APIRouter()

Parcours = Literal["famille", "professeur"]
FILES: dict[str, str] = {"famille": "famille", "professeur": "candidature"}
OffreDemandee = Literal["mise-en-relation", "cours-boussole", "abonnement-famille"]
Texte = lambda mini, maxi: Annotated[str, Field(min_length=mini, max_length=maxi)]  # noqa: E731


def _lieu(v: str | None) -> str | None:
    v = " ".join(v.split()) if isinstance(v, str) else v
    if v and not donnees.LIEU.match(v):
        raise ValueError("Lettres, chiffres, espaces et ponctuation simple seulement.")
    return v or None


class _Formulaire(accueil.CoordonneesAdulte):
    information_lue: Literal[True]  # information sur l'usage et la conservation affichée et lue
    prospection: bool = False  # accord facultatif et distinct pour recevoir l'offre Boussole
    site_web: Annotated[str, Field(max_length=200)] = ""  # piège à robots, laissé vide par une personne

    _nettoyage_piege = field_validator("site_web", mode="before")(accueil.nettoyer)


class DemandeFamille(_Formulaire):
    ville: Annotated[str, Field(max_length=80)] | None = None
    eleve_prenom: Texte(1, 40)
    classe: Classe
    matieres: Annotated[list[Matiere], Field(min_length=1, max_length=3)]
    offre: OffreDemandee
    format: Literal["individuel", "groupe", "indifferent"]
    modalite: Literal["presentiel", "distance", "indifferent"]
    objectif: Literal["rattrapage", "consolidation", "brevet", "bac", "autre"]
    frequence: Annotated[str, Field(max_length=100)] | None = None
    disponibilites: Annotated[str, Field(max_length=500)] | None = None
    message: Annotated[str, Field(max_length=1000)] | None = None

    _nettoyage = field_validator("eleve_prenom", "frequence", "disponibilites", "message", mode="before")(accueil.nettoyer)
    _ville = field_validator("ville", mode="before")(_lieu)

    @field_validator("eleve_prenom")
    @classmethod
    def _prenom(cls, v: str) -> str:
        v = " ".join(v.split())
        if not donnees.PRENOM.match(v):
            raise ValueError("Prénom de l'élève : lettres, espaces, tirets et apostrophes seulement.")
        return v

    @field_validator("classe")
    @classmethod
    def _classe(cls, v: str) -> str:
        return donnees.verifier_classes([v])[0]

    @model_validator(mode="after")
    def _ville_si_presentiel(self):
        if self.modalite == "presentiel" and not self.ville:
            raise ValueError("Ville ou code postal nécessaire pour un cours en présentiel.")
        return self


class ProfilProfesseur(_Formulaire):
    ville: Annotated[str, Field(max_length=80)] | None = None
    statut: Literal["enseignant-en-poste", "retraite", "etudiant", "autre"]
    matieres: Annotated[list[Matiere], Field(min_length=1, max_length=3)]
    niveaux: Annotated[list[Classe], Field(min_length=1, max_length=12)]
    formats: Annotated[list[Literal["individuel", "groupe"]], Field(min_length=1, max_length=2)]
    modalites: Annotated[list[Literal["presentiel", "distance"]], Field(min_length=1, max_length=2)]
    zone_deplacement: Annotated[str, Field(max_length=200)] | None = None
    presentation: Texte(20, 1000)
    diplomes: Texte(5, 1500)
    experiences: Texte(5, 2000)
    approche: Texte(20, 1500)
    disponibilites: Texte(3, 500)
    tarif_horaire_souhaite: Annotated[Decimal, Field(gt=0, le=1000, max_digits=6, decimal_places=2)] | None = None
    interet_methode: bool = False
    cv_base64: str | None = None  # PDF facultatif, contrôles de #171

    _nettoyage = field_validator(
        "presentation", "diplomes", "experiences", "approche", "disponibilites", mode="before"
    )(accueil.nettoyer)
    _lieux = field_validator("ville", "zone_deplacement", mode="before")(_lieu)

    @field_validator("niveaux")
    @classmethod
    def _niveaux(cls, v: list[str]) -> list[str]:
        return donnees.verifier_classes(v)

    @model_validator(mode="after")
    def _zone_si_presentiel(self):
        if "presentiel" in self.modalites and not self.zone_deplacement:
            raise ValueError("Zone de déplacement nécessaire pour des cours en présentiel.")
        return self


class AccuseReception(BaseModel):
    reference: str
    parcours: Parcours
    # Offre demandée pas encore ouverte : la demande est notée comme un intérêt, sans promesse de prestation.
    offre_ouverte: bool | None = None


class Information(BaseModel):
    responsable: str
    contact: str


class EtatSoutien(BaseModel):
    ouvert: bool
    information: Information | None  # responsable du traitement et contact ; sans eux, aucune collecte
    formulaires: dict[Parcours, bool]
    offres_ouvertes: list[Offre]
    classes: list[str]
    conservation_jours: dict[Parcours, int]
    formats_cv: list[str]
    cv_taille_max_mo: int


def _information() -> Information | None:
    if reglages.responsable_traitement and reglages.contact_donnees:
        return Information(responsable=reglages.responsable_traitement, contact=reglages.contact_donnees)
    return None


def _formulaire_ouvert(parcours: str) -> bool:
    """Ouvert si le module l'est, si la durée de la file est fixée et si le responsable est identifié (#347)."""
    return reglages.actif and bool(accueil.conservation(FILES[parcours])) and _information() is not None


@router.get("/etat", response_model=EtatSoutien)
def etat() -> EtatSoutien:
    """Ce que le site public peut afficher : formulaires ouverts, offres ouvertes, niveaux proposés."""
    return EtatSoutien(
        ouvert=reglages.actif,
        information=_information(),
        formulaires={p: _formulaire_ouvert(p) for p in FILES},
        offres_ouvertes=sorted(reglages.offres_ouvertes) if reglages.actif else [],
        classes=list(donnees.classes_ouvertes()),
        conservation_jours={p: j for p, f in FILES.items() if (j := accueil.conservation(f))},
        formats_cv=list(collaboration.FORMATS_CV),
        cv_taille_max_mo=settings.cv_taille_max_mo,
    )


def _exiger_ouverture(parcours: str) -> None:
    if not _formulaire_ouvert(parcours):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ce formulaire n'est pas encore ouvert.")


def _limiter(request: Request) -> None:
    """Budget commun aux formulaires publics sans compte : chaque envoi compte, accepté ou non."""
    ip = limitation.adresse_ip(request)
    limitation.verifier((limitation.collaboration_par_ip, ip), (limitation.collaboration_globale, "toutes"))
    limitation.collaboration_par_ip.enregistrer(ip)
    limitation.collaboration_globale.enregistrer("toutes")


async def _lire(request: Request, schema: type[BaseModel], limite: int, trop_long: str) -> BaseModel:
    morceaux, total = [], 0
    async for morceau in request.stream():
        total += len(morceau)
        if total > limite:
            raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, trop_long)
        morceaux.append(morceau)
    try:
        return schema.model_validate(json.loads(b"".join(morceaux) or b"null"))
    except json.JSONDecodeError:
        raise HTTPException(422, "Formulaire illisible.") from None
    except ValidationError as erreur:
        raise HTTPException(
            422, erreur.errors(include_url=False, include_context=False, include_input=False)
        ) from None


def _prospection(accord: bool) -> dict:
    return {"accord": accord, "le": accueil.maintenant().isoformat() if accord else None}


def _accuse_factice(parcours: str) -> AccuseReception:
    """Réponse au robot qui a rempli le piège : identique en apparence, rien n'est enregistré."""
    return AccuseReception(reference=accueil.PREFIXES[FILES[parcours]] + "X" * 8, parcours=parcours)


@router.post("/familles/demandes", response_model=AccuseReception, status_code=status.HTTP_201_CREATED)
async def demander(request: Request, session: SessionDB) -> AccuseReception:
    _exiger_ouverture("famille")
    _limiter(request)
    corps: DemandeFamille = await _lire(request, DemandeFamille, 64 * 1024, "Formulaire trop long.")
    if corps.site_web:
        return _accuse_factice("famille")
    offre_ouverte = corps.offre in reglages.offres_ouvertes
    demande = accueil.creer_demande(
        session, categorie="famille", origine=donnees.ORIGINE, prenom=corps.prenom, nom=corps.nom, email=corps.email,
        telephone=corps.telephone or None, message=corps.message or None,
        details=donnees.details(
            donnees.DEMANDE_FAMILLE,
            eleve={"prenom": corps.eleve_prenom, "classe": corps.classe},
            matieres=list(dict.fromkeys(corps.matieres)), offre=corps.offre, offre_ouverte=offre_ouverte,
            format=corps.format, modalite=corps.modalite, ville=corps.ville, objectif=corps.objectif,
            frequence=corps.frequence or None, disponibilites=corps.disponibilites or None,
            prospection=_prospection(corps.prospection), propositions=[],
        ),
    )
    session.commit()
    return AccuseReception(reference=demande.reference, parcours="famille", offre_ouverte=offre_ouverte)


@router.post("/professeurs/profils", response_model=AccuseReception, status_code=status.HTTP_201_CREATED)
async def proposer_profil(request: Request, session: SessionDB) -> AccuseReception:
    _exiger_ouverture("professeur")
    _limiter(request)
    corps: ProfilProfesseur = await _lire(
        request, ProfilProfesseur, collaboration.taille_max_corps(), f"Le CV dépasse {settings.cv_taille_max_mo} Mo."
    )
    if corps.site_web:
        return _accuse_factice("professeur")
    contenu = collaboration.decoder_cv(corps.cv_base64) if corps.cv_base64 else None
    if contenu is not None:
        await run_in_threadpool(collaboration.controler_cv, contenu)  # analyse isolée et bloquante (#4)
    profil = corps.model_dump(
        include={
            "ville", "statut", "matieres", "niveaux", "formats", "modalites", "zone_deplacement", "presentation",
            "diplomes", "experiences", "approche", "disponibilites", "interet_methode",
        }
    )
    profil["matieres"] = list(dict.fromkeys(profil["matieres"]))
    profil["formats"], profil["modalites"] = list(dict.fromkeys(corps.formats)), list(dict.fromkeys(corps.modalites))
    profil["tarif_horaire_souhaite"] = str(corps.tarif_horaire_souhaite) if corps.tarif_horaire_souhaite else None
    demande = accueil.creer_demande(
        session, categorie="candidature", origine=donnees.ORIGINE, prenom=corps.prenom, nom=corps.nom,
        email=corps.email, telephone=corps.telephone or None, message=corps.presentation,
        details=donnees.details(
            donnees.PROFIL_PROFESSEUR,
            # Clés lues par l'écran commun « Accueil et demandes » pour une candidature.
            matieres=profil["matieres"], niveaux=profil["niveaux"], disponibilites=profil["disponibilites"],
            profil=profil, fiche=fiches.generer(corps.prenom, corps.nom, profil), fiche_statut="brouillon",
            fiche_validation=None, fiche_motif=None, prospection=_prospection(corps.prospection),
        ),
    )
    if contenu is not None:
        demande.cv_fichier, demande.cv_taille_octets = collaboration.ecrire_cv(contenu), len(contenu)
    try:
        session.commit()
    except Exception:
        collaboration.supprimer_cv(demande.cv_fichier)  # pas de CV sans demande
        raise
    return AccuseReception(reference=demande.reference, parcours="professeur")

