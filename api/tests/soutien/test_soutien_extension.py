# Issue #338 — Branchement facultatif du module commercial (Claude)
"""Le module commercial ne se branche que par configuration et reste fermé par défaut (ARCH-11)."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import extensions
from app.config import settings
from app.main import app
from app.soutien import reglages


def test_sans_declaration_aucune_route_commerciale():
    assert settings.extensions == []
    assert not [r.path for r in app.routes if getattr(r, "path", "").startswith("/soutien")]


def test_declare_le_module_se_branche_ferme_par_defaut():
    application = FastAPI()
    assert extensions.charger(application, ["app.soutien", "app.soutien"]) == ["app.soutien"]
    assert reglages.actif is False
    etat = TestClient(application).get("/soutien/etat").json()
    assert etat["ouvert"] is False
    assert etat["formulaires"] == {"famille": False, "professeur": False}
    assert etat["offres_ouvertes"] == []


def test_ouverture_par_reglage(monkeypatch):
    application = FastAPI()
    extensions.charger(application, ["app.soutien"])
    monkeypatch.setattr(reglages, "actif", True)
    assert TestClient(application).get("/soutien/etat").json()["ouvert"] is True


@pytest.mark.parametrize("nom", ["os", "fastapi", "app", "app.Soutien", "app.soutien.sous_module", "app.soutien;x", ""])
def test_nom_mal_forme_refuse(nom):
    with pytest.raises(extensions.ExtensionInvalide, match="refusée"):
        extensions.charger(FastAPI(), [nom])


def test_module_introuvable_refuse():
    with pytest.raises(extensions.ExtensionInvalide, match="introuvable"):
        extensions.charger(FastAPI(), ["app.module_absent"])


def test_module_sans_routeur_refuse():
    with pytest.raises(extensions.ExtensionInvalide, match="sans routeur"):
        extensions.charger(FastAPI(), ["app.referentiel"])
