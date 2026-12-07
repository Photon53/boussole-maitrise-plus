# Issue #338 — Socle de Boussole Soutien Scolaire, module commercial isolé (Claude)
"""Boussole Soutien Scolaire : activité commerciale de Boussole Maîtrise+, isolée du tronc commun.

Règles (ARCH-11, `PERIMETRE.md`) :
- le tronc commun (`app/`, `engine/`, `web/src/` hors `soutien/`) n'importe jamais ce paquet ; il n'est branché que
  par `PKP_EXTENSIONS=["app.soutien"]` (`app.extensions`) ;
- les chemins listés dans `PERIMETRE.md` sont exclus de tout transfert vers PKP Éducation ;
- tout est fermé par défaut : `BOUSSOLE_SOUTIEN_ACTIF` vaut faux ;
- aucune valeur commerciale (prix, formule, durée) n'est codée ici : elles sont décidées par le propriétaire.

Le paquet réutilise « Accueil et demandes » (#172) : chaque demande déposée ici est une demande d'origine
« extension », avec `details["module"] == "soutien"` (#340).
"""

from fastapi import APIRouter

from app.soutien import administration, parcours, reglements
from app.soutien.configuration import reglages

__all__ = ["reglages", "router"]

router = APIRouter(prefix="/soutien", tags=["soutien"])
router.include_router(parcours.router)
router.include_router(administration.router)
router.include_router(reglements.router)  # issue #341
