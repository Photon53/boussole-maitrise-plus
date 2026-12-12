# Issue #183 — Charte d'utilisation : acceptation à la première connexion des adultes (Claude)
"""Décisions RGPD-6 et RGPD-6 bis : sans version en vigueur, rien n'est demandé ; avec une version, professeurs,
administrateurs et parents l'acceptent avant tout autre usage, puis à chaque nouvelle version. Seules la version et
la date sont gardées, sur le compte."""

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.config import Settings, settings
from app.db import models
from app.db.seed import EMAIL_ANGLAIS_DEMO
from tests.conftest import connecter_admin, connecter_enseignant, entete
from tests.test_parents import EMAIL, connecter_parent

PROF = {"email": "demo@pkp.test", "mot_de_passe": "demo-pkp-2026"}
ADMIN = {"email": "admin@pkp.test", "mot_de_passe": "demo-pkp-2026"}


@pytest.fixture
def charte_v1(monkeypatch):
    monkeypatch.setattr(settings, "charte_version", "2027-01")
    monkeypatch.setattr(settings, "charte_responsable", "Responsable fictif")
    monkeypatch.setattr(settings, "charte_contact", "contact@exemple.test")


def _prof(client) -> dict:
    r = client.post("/enseignants/connexion", json=PROF)
    assert r.status_code == 200, r.text
    return r.json()


class TestSansCharteEnVigueur:
    def test_rien_n_est_demande(self, client):
        compte = _prof(client)
        assert compte["charte_a_accepter"] is False
        assert client.get("/enseignants/classes", headers=entete(compte["jeton"])).status_code == 200
        connecter_admin(client)

    def test_page_publique_sans_version(self, client):
        r = client.get("/charte")
        assert r.status_code == 200
        assert r.json()["version"] is None

    def test_acceptation_refusee_sans_version(self, client):
        compte = _prof(client)
        r = client.post("/enseignants/charte", headers=entete(compte["jeton"]), json={"version": "2027-01"})
        assert r.status_code == 409


class TestProfesseur:
    def test_bloque_jusqu_a_l_acceptation(self, client, charte_v1, session):
        compte = _prof(client)
        assert compte["charte_a_accepter"] is True
        h = entete(compte["jeton"])
        r = client.get("/enseignants/classes", headers=h)
        assert r.status_code == 403 and "charte" in r.json()["detail"]

        r = client.post("/enseignants/charte", headers=h, json={"version": "2027-01"})
        assert r.status_code == 200, r.text
        assert r.json()["charte_a_accepter"] is False
        # Même jeton : le mot de passe n'a pas changé.
        assert client.get("/enseignants/classes", headers=h).status_code == 200

        prof = session.scalar(select(models.Enseignant).where(models.Enseignant.email == PROF["email"]))
        assert prof.charte_version == "2027-01" and prof.charte_acceptee_le is not None
        assert _prof(client)["charte_a_accepter"] is False

    def test_version_perimee_refusee(self, client, charte_v1):
        h = entete(_prof(client)["jeton"])
        r = client.post("/enseignants/charte", headers=h, json={"version": "2026-12"})
        assert r.status_code == 409
        assert client.get("/enseignants/classes", headers=h).status_code == 403

    def test_nouvelle_version_redemandee(self, client, charte_v1, monkeypatch):
        h = entete(_prof(client)["jeton"])
        assert client.post("/enseignants/charte", headers=h, json={"version": "2027-01"}).status_code == 200
        monkeypatch.setattr(settings, "charte_version", "2027-09")
        assert _prof(client)["charte_a_accepter"] is True
        assert client.get("/enseignants/classes", headers=h).status_code == 403

    def test_sans_connexion_refuse(self, client, charte_v1):
        assert client.post("/enseignants/charte", json={"version": "2027-01"}).status_code == 401


class TestAdministrateur:
    def test_connexion_admin_refusee_avant_acceptation(self, client, charte_v1):
        r = client.post("/admin/connexion", json=ADMIN)
        assert r.status_code == 403 and "charte" in r.json()["detail"]

        jeton = client.post("/enseignants/connexion", json=ADMIN).json()["jeton"]
        assert client.post("/enseignants/charte", headers=entete(jeton), json={"version": "2027-01"}).status_code == 200
        connecter_admin(client)


def _prof_accepte(client) -> None:
    """Le professeur de démo, qui crée les comptes parents, accepte d'abord la charte."""
    h = entete(_prof(client)["jeton"])
    assert client.post("/enseignants/charte", headers=h, json={"version": "2027-01"}).status_code == 200


class TestAutresEspaces:
    def test_anglais_francais_et_validation_refuses(self, client, charte_v1):
        anglais = connecter_enseignant(client, email=EMAIL_ANGLAIS_DEMO)
        maths = connecter_enseignant(client)
        for h, chemin in [
            (anglais, "/anglais/seances"),
            (maths, "/francais/dossiers"),
            (maths, "/enseignants/validation/perimetre"),
        ]:
            r = client.get(chemin, headers=h)
            assert r.status_code == 403 and "charte" in r.json()["detail"], (chemin, r.status_code, r.text)

    def test_jeton_admin_refuse_apres_nouvelle_version(self, client, charte_v1, monkeypatch):
        jeton = client.post("/enseignants/connexion", json=ADMIN).json()["jeton"]
        assert client.post("/enseignants/charte", headers=entete(jeton), json={"version": "2027-01"}).status_code == 200
        admin = connecter_admin(client)
        assert client.get("/admin/moi", headers=admin).status_code == 200
        monkeypatch.setattr(settings, "charte_version", "2027-09")
        r = client.get("/admin/moi", headers=admin)
        assert r.status_code == 403 and "charte" in r.json()["detail"]
        r = client.get("/francais/etat", headers=admin)
        assert r.status_code == 403


class TestParent:
    def test_parent_accepte_pour_lui_et_ses_enfants(self, client, charte_v1, session):
        _prof_accepte(client)
        h = connecter_parent(client)
        r = client.get("/parents/enfants", headers=h)
        assert r.status_code == 403 and "charte" in r.json()["detail"]

        r = client.post("/parents/charte", headers=h, json={"version": "2027-01"})
        assert r.status_code == 200, r.text
        assert r.json()["charte_a_accepter"] is False
        assert client.get("/parents/enfants", headers=h).status_code == 200

        parent = session.scalar(select(models.Parent).where(models.Parent.email == EMAIL))
        assert parent.charte_version == "2027-01" and parent.charte_acceptee_le is not None

    def test_mot_de_passe_provisoire_d_abord(self, client, charte_v1):
        from tests.test_parents import creer_parent

        _prof_accepte(client)
        provisoire = creer_parent(client)["mot_de_passe_provisoire"]
        compte = client.post("/parents/connexion", json={"email": EMAIL, "mot_de_passe": provisoire}).json()
        assert compte["mdp_provisoire"] is True and compte["charte_a_accepter"] is True
        r = client.post("/parents/charte", headers=entete(compte["jeton"]), json={"version": "2027-01"})
        assert r.status_code == 403


def test_page_publique_avec_version(client, charte_v1, monkeypatch):
    monkeypatch.setattr(settings, "charte_hebergement", "Union européenne")
    assert client.get("/charte").json() == {
        "version": "2027-01",
        "responsable": "Responsable fictif",
        "contact": "contact@exemple.test",
        "hebergement": "Union européenne",
    }


def test_production_exige_responsable_et_contact():
    base = {
        "environnement": "production",
        "secret_key": "x" * 40,
        "cors_origins": ["https://boussole.exemple"],
        "database_url": "postgresql://u@h/b",
        "servir_questions_non_validees": False,
    }
    Settings(**base)
    with pytest.raises(ValidationError, match="PKP_CHARTE_RESPONSABLE"):
        Settings(**base, charte_version="2027-01")
    Settings(**base, charte_version="2027-01", charte_responsable="R", charte_contact="c@exemple.test")
