"""Issue #183 — Charte d'utilisation : version en vigueur et acceptation par les adultes (Claude).

Décisions RGPD-6 et RGPD-6 bis : l'adulte (professeur, administrateur, parent) accepte la charte à sa première
connexion, puis à chaque nouvelle version ; le parent l'accepte pour lui et pour ses enfants, qui n'ont rien à
cocher. Seules la version et la date sont conservées, sur le compte. Sans `PKP_CHARTE_VERSION`, rien n'est demandé.
"""

from datetime import UTC, datetime

from fastapi import HTTPException, status

from app.config import settings
from app.db import models

A_ACCEPTER = "Acceptez d'abord la charte d'utilisation."
VERSION_CHANGEE = "La charte a changé depuis l'affichage de la page : relisez-la puis acceptez la nouvelle version."


def en_vigueur() -> str | None:
    return settings.charte_version.strip() or None


def a_accepter(compte: models.Enseignant | models.Parent) -> bool:
    version = en_vigueur()
    return version is not None and compte.charte_version != version


def exiger(compte: models.Enseignant | models.Parent) -> None:
    """403 tant que l'adulte n'a pas accepté la version en vigueur (même règle que le mot de passe provisoire)."""
    if a_accepter(compte):
        raise HTTPException(status.HTTP_403_FORBIDDEN, A_ACCEPTER)


def accepter(compte: models.Enseignant | models.Parent, version: str) -> None:
    """Enregistre l'acceptation de la version affichée ; refusée si elle n'est plus celle en vigueur."""
    attendue = en_vigueur()
    if attendue is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Aucune charte n'est à accepter pour le moment.")
    if version != attendue:
        raise HTTPException(status.HTTP_409_CONFLICT, VERSION_CHANGEE)
    if compte.charte_version != attendue:
        compte.charte_version, compte.charte_acceptee_le = attendue, datetime.now(UTC)
