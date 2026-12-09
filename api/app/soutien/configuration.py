# Issue #340 — Réglages de Boussole Soutien Scolaire (Claude)
"""Réglages du module commercial, lus dans l'environnement sous le préfixe `BOUSSOLE_SOUTIEN_`.

Tout est fermé ou vide par défaut. Aucune valeur commerciale n'est fixée ici : les décisions ouvertes du
propriétaire (niveau primaire, tarifs, statut juridique, CGV) restent à « non décidé » tant qu'il ne les a pas prises.

Les durées de conservation des demandes ne sont **pas** réglées ici : les demandes vont dans les files d'« Accueil et
demandes », dont la durée est `PKP_ACCUEIL_CONSERVATION_JOURS` (mécanisme commun : aucune collecte sans durée).
Durées validées par le propriétaire (730 jours pour les deux files), posées à la mise en service : `PERIMETRE.md`.

Issue #341 : formules payantes et liens de paiement, paramétrables. Le fournisseur est interchangeable (lien Stripe
Payment Links ou tout autre lien https). Le mode réel est **refusé au démarrage** tant que le propriétaire n'a pas
autorisé les paiements réels et déclaré réglés les prérequis commerciaux et juridiques.
"""

from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, PositiveInt, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

Offre = Literal["mise-en-relation", "abonnement-professeur", "cours-boussole", "abonnement-famille"]
OffrePayante = Literal["abonnement-professeur", "cours-boussole", "abonnement-famille"]
Fournisseur = Literal["stripe-payment-link", "lien"]
ModePaiement = Literal["test", "reel"]
Periodicite = Literal["unique", "mensuelle", "trimestrielle", "annuelle"]

STRIPE = "https://buy.stripe.com/"
STRIPE_TEST = "https://buy.stripe.com/test_"


class Formule(BaseModel):
    """Une formule payante. Seul le code est obligatoire : tout ce qui n'est pas décidé reste vide (« à définir »)."""

    code: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{1,39}$")]
    offre: OffrePayante
    libelle: Annotated[str, Field(min_length=2, max_length=120)] | None = None
    prix: Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=2)] | None = None  # TTC, en euros
    periodicite: Periodicite | None = None
    duree_acces_jours: PositiveInt | None = None
    fournisseur: Fournisseur = "stripe-payment-link"
    mode: ModePaiement = "test"
    lien: Annotated[str, Field(max_length=500, pattern=r"^https://[^\s<>\"']+$")] | None = None

    @model_validator(mode="after")
    def _lien_coherent(self):
        if self.lien and self.fournisseur == "stripe-payment-link":
            if self.mode == "test" and not self.lien.startswith(STRIPE_TEST):
                raise ValueError(f"Formule {self.code} : un lien Stripe de test commence par {STRIPE_TEST}")
            if self.mode == "reel" and (not self.lien.startswith(STRIPE) or self.lien.startswith(STRIPE_TEST)):
                raise ValueError(f"Formule {self.code} : lien Stripe réel attendu ({STRIPE}…, hors test_).")
        return self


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
    # Issue #347 : responsable du traitement et contact pour les données, affichés avant toute collecte (RGPD,
    # art. 13). Décision du propriétaire ; sans eux, les formulaires restent fermés.
    responsable_traitement: Annotated[str, Field(min_length=2, max_length=150)] | None = None
    contact_donnees: Annotated[str, Field(max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")] | None = None

    @field_validator("responsable_traitement", "contact_donnees", mode="before")
    @classmethod
    def _vide_si_absent(cls, v):
        """Variable vide (Compose sans valeur) : non réglé, formulaires fermés, plutôt qu'un refus de démarrer."""
        return (" ".join(v.split()) or None) if isinstance(v, str) else v

    # Issue #341 : formules payantes (JSON), vides par défaut.
    formules: list[Formule] = []
    # Autorisation explicite du propriétaire d'encaisser réellement (jamais par défaut).
    paiements_reels_autorises: bool = False
    # Tarifs, statut juridique précisé, CGV et mentions légales réglés : déclaration du propriétaire.
    prerequis_commerciaux_valides: bool = False

    @model_validator(mode="after")
    def _formules(self):
        codes = [f.code for f in self.formules]
        if len(codes) != len(set(codes)):
            raise ValueError("BOUSSOLE_SOUTIEN_FORMULES : codes en double.")
        reelles = [f.code for f in self.formules if f.mode == "reel"]
        if reelles and not (self.paiements_reels_autorises and self.prerequis_commerciaux_valides):
            raise ValueError(
                f"Formules en mode réel ({', '.join(reelles)}) refusées : il faut l'autorisation explicite du "
                "propriétaire (BOUSSOLE_SOUTIEN_PAIEMENTS_REELS_AUTORISES) et les prérequis commerciaux et "
                "juridiques réglés (BOUSSOLE_SOUTIEN_PREREQUIS_COMMERCIAUX_VALIDES)."
            )
        return self

    def formule(self, code: str) -> Formule | None:
        return next((f for f in self.formules if f.code == code), None)


reglages = ReglagesSoutien()
