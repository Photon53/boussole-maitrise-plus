# Issue #340 — Réglages de Boussole Soutien Scolaire (Claude)
"""Réglages du module commercial, lus dans l'environnement sous le préfixe `BOUSSOLE_SOUTIEN_`.

Tout est fermé ou vide par défaut. Aucune valeur commerciale n'est fixée ici : les décisions ouvertes du
propriétaire (niveau primaire, tarifs, statut juridique, CGV) restent à « non décidé » tant qu'il ne les a pas prises.

Les durées de conservation des demandes ne sont **pas** réglées ici : les demandes vont dans les files d'« Accueil et
demandes », dont la durée est `PKP_ACCUEIL_CONSERVATION_JOURS` (mécanisme commun : aucune collecte sans durée).
Durées validées par le propriétaire (730 jours pour les deux files), posées à la mise en service : `PERIMETRE.md`.
"""

from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

Offre = Literal["mise-en-relation", "abonnement-professeur", "cours-boussole", "abonnement-famille"]


class ReglagesSoutien(BaseSettings):
    # Préfixe distinct de `PKP_` : le fichier .env lu par `app.config` n'a pas à connaître ces réglages, et ceux-ci
    # ignorent les autres variables.
    model_config = SettingsConfigDict(env_file=".env", env_prefix="BOUSSOLE_SOUTIEN_", extra="ignore")

    # Ouverture des formulaires publics de Boussole Soutien Scolaire : décision du propriétaire.
    actif: bool = False
    # Offres ouvertes, une à une (ouverture progressive). Une offre fermée peut être demandée : la demande est
    # enregistrée comme un intérêt, sans promesse de prestation.
    offres_ouvertes: set[Offre] = set()
    # Niveau primaire : décision ouverte du propriétaire, proposé seulement s'il l'ouvre.
    niveau_primaire: bool = False


reglages = ReglagesSoutien()
