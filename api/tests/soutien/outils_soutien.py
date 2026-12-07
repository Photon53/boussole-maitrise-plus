# Issue #340 — Outils de test de Boussole Soutien Scolaire (Claude)
"""Fixtures et corps de formulaires importés par les tests du module (pas de conftest : pas de paquet ici).

Branche le module commercial sur l'application le temps d'un test, puis la remet dans son état d'origine.

Données fictives seulement (domaine `exemple.test`), aucune donnée personnelle réelle.
"""

import pytest

from app import extensions, limitation
from app.config import settings
from app.main import app
from app.soutien import reglages


@pytest.fixture
def client_soutien(client):
    routes = list(app.router.routes)
    extensions.charger(app, ["app.soutien"])
    app.openapi_schema = None
    yield client
    app.router.routes[:] = routes
    app.openapi_schema = None


@pytest.fixture
def ouvert(monkeypatch):
    """Module ouvert, durées de conservation fixées (valeurs de test, pas une décision), limites larges."""
    monkeypatch.setattr(reglages, "actif", True)
    monkeypatch.setattr(reglages, "responsable_traitement", "Boussole (responsable fictif)")
    monkeypatch.setattr(reglages, "contact_donnees", "donnees@exemple.test")
    monkeypatch.setattr(settings, "accueil_conservation_jours", {"famille": 30, "candidature": 30})
    monkeypatch.setattr(limitation.collaboration_par_ip, "max_evenements", 1000)
    monkeypatch.setattr(limitation.collaboration_globale, "max_evenements", 1000)


def famille(**champs) -> dict:
    return {
        "prenom": "Alex", "nom": "Fictif", "email": "alex.fictif@exemple.test", "telephone": "01 23 45 67 89",
        "ville": "Villefictive", "eleve_prenom": "Lou", "classe": "3e", "matieres": ["maths", "francais"],
        "offre": "mise-en-relation", "format": "groupe", "modalite": "distance", "objectif": "brevet",
        "frequence": "Une fois par semaine", "disponibilites": "Mercredi après-midi", "information_lue": True,
        **champs,
    }


def professeur(**champs) -> dict:
    return {
        "prenom": "Camille", "nom": "Essai", "email": "camille.essai@exemple.test", "telephone": "06 00 00 00 00",
        "ville": "Villefictive", "statut": "enseignant-en-poste", "matieres": ["maths"], "niveaux": ["3e", "2nde", "1re"],
        "formats": ["individuel", "groupe"], "modalites": ["distance"],
        "presentation": "Professeure de mathématiques, j'accompagne les élèves vers le brevet et le bac.",
        "diplomes": "Master de mathématiques, CAPES", "experiences": "Dix ans en collège et lycée.",
        "approche": "Des exercices progressifs et beaucoup de méthode, à partir des erreurs de l'élève.",
        "disponibilites": "Lundi et jeudi soir", "information_lue": True, **champs,
    }
