"""Issue #183 — Page publique « Charte et confidentialité » : version en vigueur et valeurs publiées (Claude).

Aucune authentification : la charte et la notice se lisent avant toute connexion. Les valeurs viennent de la
configuration (`PKP_CHARTE_*`), renseignée hors du dépôt public ; vides tant que la charte n'est pas approuvée.
"""

from fastapi import APIRouter

from app import charte
from app.config import settings
from app.schemas import CharteEnVigueur

router = APIRouter(prefix="/charte", tags=["charte"])


@router.get("", response_model=CharteEnVigueur)
def en_vigueur() -> CharteEnVigueur:
    return CharteEnVigueur(
        version=charte.en_vigueur(),
        responsable=settings.charte_responsable.strip(),
        contact=settings.charte_contact.strip(),
        hebergement=settings.charte_hebergement.strip(),
    )
