# Issue #340 — Vocabulaire et accès aux demandes de Boussole Soutien Scolaire (Claude)
"""Vocabulaire commun aux parcours et à l'administration, et accès aux demandes du module.

Une demande du module est une demande d'« Accueil et demandes » (#172) d'origine « extension » dont
`details["module"]` vaut `soutien`, et dont `details["type"]` dit le parcours. Les données du module restent dans
`details` : elles suivent donc la purge, l'export et l'effacement de la demande, sans table ni migration propre.
"""

import re
from typing import Literal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import accueil
from app.db import models
from app.soutien.configuration import reglages

MODULE = "soutien"
ORIGINE = "extension"
DEMANDE_FAMILLE = "demande-famille"  # file « famille »
PROFIL_PROFESSEUR = "profil-professeur"  # file « candidature »
CATEGORIES = {DEMANDE_FAMILLE: "famille", PROFIL_PROFESSEUR: "candidature"}

Matiere = Literal["maths", "francais", "anglais"]
CLASSES_PRIMAIRE = ("CP", "CE1", "CE2", "CM1", "CM2")
CLASSES_SECONDAIRE = ("6e", "5e", "4e", "3e", "2nde", "1re", "Tle")
Classe = Literal["CP", "CE1", "CE2", "CM1", "CM2", "6e", "5e", "4e", "3e", "2nde", "1re", "Tle"]

PRENOM = re.compile(r"^[A-Za-zÀ-ÖØ-öø-ÿ' -]+$")
LIEU = re.compile(r"^[0-9A-Za-zÀ-ÖØ-öø-ÿ' ,()/-]+$")  # ville, code postal, zone


def classes_ouvertes() -> tuple[str, ...]:
    """Le primaire n'est proposé que si le propriétaire l'a ouvert (décision ouverte)."""
    return (CLASSES_PRIMAIRE if reglages.niveau_primaire else ()) + CLASSES_SECONDAIRE


def verifier_classes(classes: list[str]) -> list[str]:
    fermees = [c for c in classes if c not in classes_ouvertes()]
    if fermees:
        raise ValueError(f"Niveau non proposé : {', '.join(fermees)}.")
    return list(dict.fromkeys(classes))


def details(type_: str, **champs) -> dict:
    return {"module": MODULE, "type": type_, **champs}


def du_module(demande: models.DemandeAccueil, type_: str | None = None) -> bool:
    d = demande.details or {}
    return demande.origine == ORIGINE and d.get("module") == MODULE and (type_ is None or d.get("type") == type_)


def demandes(session: Session, type_: str) -> list[models.DemandeAccueil]:
    """Demandes du module pour un parcours, les plus récentes d'abord (filtrage du JSON en Python : portable)."""
    candidates = session.scalars(
        select(models.DemandeAccueil)
        .where(models.DemandeAccueil.origine == ORIGINE, models.DemandeAccueil.categorie == CATEGORIES[type_])
        .order_by(models.DemandeAccueil.cree_le.desc(), models.DemandeAccueil.id.desc())
    ).all()
    return [d for d in candidates if du_module(d, type_)]


def demande(session: Session, reference: str, type_: str) -> models.DemandeAccueil:
    """La demande du module de cette référence et de ce parcours, sinon 404 (sans dire si elle existe ailleurs)."""
    trouvee = session.scalar(select(models.DemandeAccueil).where(models.DemandeAccueil.reference == reference))
    if trouvee is None or not du_module(trouvee, type_):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Demande introuvable.")
    return trouvee


def modifier(demande_: models.DemandeAccueil, **changements) -> None:
    """Remplace les clés données de `details` (nouvel objet : SQLAlchemy voit le changement) ; date de traitement."""
    demande_.details = {**(demande_.details or {}), **changements}
    demande_.maj_le = accueil.maintenant()
