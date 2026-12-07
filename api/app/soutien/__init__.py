# Issue #338 — Socle de Boussole Soutien Scolaire, module commercial isolé (Claude)
"""Boussole Soutien Scolaire : activité commerciale de Boussole Maîtrise+, isolée du tronc commun.

Règles (ARCH-11, `PERIMETRE.md`) :
- le tronc commun (`app/`, `engine/`, `web/src/` hors `soutien/`) n'importe jamais ce paquet ; il n'est branché que
  par `PKP_EXTENSIONS=["app.soutien"]` (`app.extensions`) ;
- les chemins listés dans `PERIMETRE.md` sont exclus de tout transfert vers PKP Éducation ;
- tout est fermé par défaut : `BOUSSOLE_SOUTIEN_ACTIF` vaut faux ;
- aucune valeur commerciale (prix, formule, durée) n'est codée ici : elles sont décidées par le propriétaire.
"""

from fastapi import APIRouter
from pydantic import BaseModel
from pydantic_settings import BaseSettings, SettingsConfigDict


class ReglagesSoutien(BaseSettings):
    # Préfixe distinct de `PKP_` : le fichier .env lu par `app.config` n'a pas à connaître ces réglages, et ceux-ci
    # ignorent les autres variables.
    model_config = SettingsConfigDict(env_file=".env", env_prefix="BOUSSOLE_SOUTIEN_", extra="ignore")

    # Ouverture de Boussole Soutien Scolaire : décision du propriétaire, jamais activée par défaut.
    actif: bool = False


reglages = ReglagesSoutien()

router = APIRouter(prefix="/soutien", tags=["soutien"])


class EtatSoutien(BaseModel):
    ouvert: bool


@router.get("/etat", response_model=EtatSoutien)
def etat() -> EtatSoutien:
    """Le site public n'affiche les parcours de Boussole Soutien Scolaire que si ce module est ouvert."""
    return EtatSoutien(ouvert=reglages.actif)
