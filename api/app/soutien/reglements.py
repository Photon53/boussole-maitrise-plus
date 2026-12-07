# Issue #341 — Liens de paiement et suivi manuel des règlements de Boussole Soutien Scolaire (Claude)
"""Suivi manuel des règlements, réservé au super administrateur et journalisé.

Circuit : demande → validation par Boussole → l'administration choisit une formule et obtient le lien de paiement
à transmettre (statut « lien-envoye ») → paiement chez le fournisseur → l'administration note « paye » avec la
référence du fournisseur → accès donné à la main (lot Maîtrise+). Aucun appel au fournisseur, aucun webhook :
l'application ne voit jamais de numéro de carte.

Règlements rangés dans `details["reglements"]` de la demande (ARCH-12) : famille pour les cours Boussole et
l'abonnement famille, profil du professeur pour l'abonnement professeur. Les pièces comptables restent chez le
fournisseur de paiement et dans la comptabilité, avec leurs propres durées légales.

Garde-fous : formule et lien en mode réel seulement si le propriétaire a autorisé les paiements réels, déclaré les
prérequis réglés, ouvert l'offre et fixé le prix ; alerte si l'élève a déjà un accès payé (double abonnement).
"""

import secrets
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_validator

from app import accueil, journal
from app.auth import AdminCourant, SessionDB
from app.db import models
from app.soutien import donnees
from app.soutien.configuration import Formule, reglages

router = APIRouter(prefix="/admin")

StatutReglement = Literal["lien-envoye", "paye", "annule", "rembourse"]
TRANSITIONS = {"lien-envoye": {"paye", "annule"}, "paye": {"rembourse"}, "annule": set(), "rembourse": set()}
# Offres qui donnent à l'élève un accès à Maîtrise+ payé par la famille : une seule à la fois.
ACCES_ELEVE = {"cours-boussole", "abonnement-famille"}
PARCOURS_DE = {
    "abonnement-professeur": donnees.PROFIL_PROFESSEUR,
    "cours-boussole": donnees.DEMANDE_FAMILLE,
    "abonnement-famille": donnees.DEMANDE_FAMILLE,
}


class FormuleAdmin(BaseModel):
    formule: Formule
    utilisable: bool
    obstacles: list[str]  # ce qui empêche de transmettre son lien


class NouveauReglement(BaseModel):
    formule: Annotated[str, Field(max_length=40)]


class Changement(BaseModel):
    statut: Literal["paye", "annule", "rembourse"]
    reference_externe: Annotated[str, Field(max_length=100, pattern=r"^[A-Za-z0-9_.:-]{3,100}$")] | None = None
    note: Annotated[str, Field(max_length=300)] | None = None

    _nettoyage = field_validator("reference_externe", "note", mode="before")(accueil.nettoyer)

    @model_validator(mode="after")
    def _reference(self):
        if self.statut == "paye" and not self.reference_externe:
            raise ValueError("Référence du paiement chez le fournisseur nécessaire pour noter « payé ».")
        return self


class Reglement(BaseModel):
    id: str
    formule: str
    offre: str
    mode: str
    prix: str | None  # prix de la formule au moment de l'envoi, « à définir » si vide
    lien: str
    statut: StatutReglement
    reference_externe: str | None
    note: str | None
    envoye_le: str
    maj_le: str
    par: int


class ReponseReglement(BaseModel):
    reglement: Reglement
    alertes: list[str]


def obstacles(formule: Formule) -> list[str]:
    """Ce qui empêche de transmettre le lien de cette formule (mode test : seulement l'absence de lien)."""
    raisons = [] if formule.lien else ["Lien de paiement non renseigné."]
    if formule.mode == "reel":
        if not reglages.paiements_reels_autorises:
            raisons.append("Paiements réels non autorisés par le propriétaire.")
        if not reglages.prerequis_commerciaux_valides:
            raisons.append("Prérequis commerciaux et juridiques non réglés (tarifs, statut, CGV).")
        if formule.offre not in reglages.offres_ouvertes:
            raisons.append("Offre non ouverte.")
        if formule.prix is None:
            raisons.append("Prix non fixé.")
    return raisons


def _demande(session, reference: str) -> models.DemandeAccueil:
    for type_ in (donnees.DEMANDE_FAMILLE, donnees.PROFIL_PROFESSEUR):
        try:
            return donnees.demande(session, reference, type_)
        except HTTPException:
            continue
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Demande introuvable.")


def _eleve(d: models.DemandeAccueil) -> tuple[str, str] | None:
    eleve = d.details.get("eleve")
    return (eleve["prenom"].casefold(), eleve["classe"]) if eleve else None


def doublons(session, d: models.DemandeAccueil, formule: Formule) -> list[str]:
    """Accès déjà payé pour le même élève du même contact : le signaler avant tout second encaissement."""
    if formule.offre not in ACCES_ELEVE or _eleve(d) is None:
        return []
    alertes = []
    for autre in donnees.demandes(session, donnees.DEMANDE_FAMILLE):
        if autre.contact_id != d.contact_id or _eleve(autre) != _eleve(d):
            continue
        for r in autre.details.get("reglements") or []:
            if r["statut"] == "paye" and r["offre"] in ACCES_ELEVE:
                alertes.append(
                    f"Accès déjà payé pour cet élève : {r['offre']} ({r['formule']}), demande {autre.reference}. "
                    "Vérifier avant d'envoyer un nouveau lien (accès inclus, prolongation ou remboursement)."
                )
    return alertes


@router.get("/formules", response_model=list[FormuleAdmin])
def lister_formules(admin: AdminCourant) -> list[FormuleAdmin]:
    return [FormuleAdmin(formule=f, utilisable=not (o := obstacles(f)), obstacles=o) for f in reglages.formules]


@router.get("/demandes/{reference}/reglements", response_model=list[Reglement])
def lister_reglements(reference: str, admin: AdminCourant, session: SessionDB) -> list[Reglement]:
    """Règlements d'une demande, du plus ancien au plus récent (#347, écran d'administration)."""
    return [Reglement(**r) for r in _demande(session, reference).details.get("reglements") or []]


@router.post("/demandes/{reference}/reglements", response_model=ReponseReglement, status_code=status.HTTP_201_CREATED)
def envoyer_lien(reference: str, corps: NouveauReglement, admin: AdminCourant, session: SessionDB) -> ReponseReglement:
    d = _demande(session, reference)
    formule = reglages.formule(corps.formule)
    if formule is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Formule inconnue.")
    if d.details["type"] != PARCOURS_DE[formule.offre]:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cette formule ne s'applique pas à ce type de demande.")
    if raisons := obstacles(formule):
        raise HTTPException(status.HTTP_409_CONFLICT, " ".join(raisons))
    alertes = doublons(session, d, formule)
    instant = accueil.maintenant().isoformat()
    reglement = Reglement(
        id=secrets.token_hex(4), formule=formule.code, offre=formule.offre, mode=formule.mode,
        prix=str(formule.prix) if formule.prix is not None else None, lien=formule.lien, statut="lien-envoye",
        reference_externe=None, note=None, envoye_le=instant, maj_le=instant, par=admin.id,
    )
    donnees.modifier(d, reglements=[*(d.details.get("reglements") or []), reglement.model_dump()])
    journal.noter(
        session, admin, "envoyer-lien-paiement", "demande-accueil", d.id,
        apres={"reglement": reglement.id, "formule": formule.code, "mode": formule.mode, "alertes": len(alertes)},
    )
    session.commit()
    return ReponseReglement(reglement=reglement, alertes=alertes)


@router.post("/demandes/{reference}/reglements/{reglement_id}", response_model=ReponseReglement)
def changer_statut(
    reference: str, reglement_id: str, corps: Changement, admin: AdminCourant, session: SessionDB
) -> ReponseReglement:
    d = _demande(session, reference)
    reglements = [dict(r) for r in d.details.get("reglements") or []]
    r = next((r for r in reglements if r["id"] == reglement_id), None)
    if r is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Règlement introuvable.")
    if corps.statut not in TRANSITIONS[r["statut"]]:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Passage de « {r['statut']} » à « {corps.statut} » impossible.")
    avant = {"reglement": r["id"], "statut": r["statut"]}
    r.update(statut=corps.statut, maj_le=accueil.maintenant().isoformat(), par=admin.id)
    if corps.reference_externe:
        r["reference_externe"] = corps.reference_externe
    if corps.note:
        r["note"] = corps.note
    donnees.modifier(d, reglements=reglements)
    journal.noter(session, admin, f"reglement-{corps.statut}", "demande-accueil", d.id, avant, {"reglement": r["id"], "statut": r["statut"]})
    session.commit()
    return ReponseReglement(reglement=Reglement(**r), alertes=[])
