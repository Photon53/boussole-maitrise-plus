# Issue #341 — Liens de paiement en mode test et suivi manuel des règlements (Claude)
"""Formules paramétrables, mode réel verrouillé, transitions de statut, alerte de double abonnement, droits, journal.

Liens Stripe fictifs de mode test seulement ; aucun appel réseau, aucune donnée de paiement réelle.
"""

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from app.db import models
from app.soutien import reglages
from app.soutien.configuration import Formule, ReglagesSoutien
from tests.conftest import connecter_admin, connecter_enseignant
from tests.soutien.outils_soutien import client_soutien, famille, ouvert, professeur  # noqa: F401 (fixtures)

LIEN_TEST = "https://buy.stripe.com/test_fictif000"
LIEN_REEL = "https://buy.stripe.com/fictif000"


def formules(*formules_: Formule):
    return list(formules_)


@pytest.fixture
def admin(client_soutien):
    return connecter_admin(client_soutien)


@pytest.fixture
def catalogue(monkeypatch):
    """Formules de test sans prix ni durée : rien n'est inventé."""
    monkeypatch.setattr(reglages, "formules", formules(
        Formule(code="cours-test", offre="cours-boussole", lien=LIEN_TEST),
        Formule(code="famille-test", offre="abonnement-famille", lien=LIEN_TEST),
        Formule(code="prof-test", offre="abonnement-professeur", lien=LIEN_TEST),
        Formule(code="sans-lien", offre="cours-boussole"),
    ))


def deposer(client, chemin, corps) -> str:
    r = client.post(chemin, json=corps)
    assert r.status_code == 201, r.text
    return r.json()["reference"]


def envoyer(client, admin, reference, formule):
    return client.post(f"/soutien/admin/demandes/{reference}/reglements", headers=admin, json={"formule": formule})


def changer(client, admin, reference, reglement, **corps):
    return client.post(f"/soutien/admin/demandes/{reference}/reglements/{reglement}", headers=admin, json=corps)


class TestConfiguration:
    def test_vide_et_ferme_par_defaut(self):
        r = ReglagesSoutien(_env_file=None)
        assert r.formules == [] and not r.paiements_reels_autorises and not r.prerequis_commerciaux_valides

    def test_seul_le_code_est_obligatoire(self):
        f = Formule(code="a-definir", offre="cours-boussole")
        assert (f.prix, f.periodicite, f.duree_acces_jours, f.lien, f.mode) == (None, None, None, None, "test")

    @pytest.mark.parametrize("champs", [
        {"lien": "https://buy.stripe.com/fictif000"},  # lien réel déclaré en test
        {"lien": "http://buy.stripe.com/test_x"},
        {"lien": "javascript:alert(1)"},
        {"code": "Majuscules"},
        {"prix": "-1"},
        {"offre": "mise-en-relation"},  # gratuite : pas de formule payante
    ])
    def test_formule_invalide(self, champs):
        with pytest.raises(ValidationError):
            Formule(**{"code": "f", "offre": "cours-boussole", **champs})

    def test_autre_fournisseur_par_simple_lien(self):
        assert Formule(code="autre", offre="cours-boussole", fournisseur="lien", lien="https://paiement.exemple.test/x").lien

    def test_mode_reel_refuse_sans_autorisation_et_prerequis(self):
        reelle = Formule(code="reel", offre="cours-boussole", mode="reel", lien=LIEN_REEL, prix="10")
        for autorise, prerequis in ((False, False), (True, False), (False, True)):
            with pytest.raises(ValidationError, match="refusées"):
                ReglagesSoutien(_env_file=None, formules=[reelle], paiements_reels_autorises=autorise, prerequis_commerciaux_valides=prerequis)
        assert ReglagesSoutien(_env_file=None, formules=[reelle], paiements_reels_autorises=True, prerequis_commerciaux_valides=True)

    def test_lien_reel_coherent(self):
        with pytest.raises(ValidationError):
            Formule(code="reel", offre="cours-boussole", mode="reel", lien=LIEN_TEST)

    def test_codes_uniques(self):
        with pytest.raises(ValidationError, match="double"):
            ReglagesSoutien(_env_file=None, formules=[Formule(code="en-double", offre="cours-boussole")] * 2)


class TestDroits:
    @pytest.mark.parametrize("methode, chemin", [
        ("get", "/soutien/admin/formules"),
        ("post", "/soutien/admin/demandes/F-AAAAAAAA/reglements"),
        ("get", "/soutien/admin/demandes/F-AAAAAAAA/reglements"),
        ("post", "/soutien/admin/demandes/F-AAAAAAAA/reglements/abcd"),
    ])
    def test_reserve_aux_administrateurs(self, client_soutien, methode, chemin):
        assert getattr(client_soutien, methode)(chemin).status_code == 401
        assert getattr(client_soutien, methode)(chemin, headers=connecter_enseignant(client_soutien)).status_code in (401, 403)


class TestModeTest:
    def test_formules_et_obstacles(self, client_soutien, admin, catalogue):
        liste = {f["formule"]["code"]: f for f in client_soutien.get("/soutien/admin/formules", headers=admin).json()}
        assert liste["cours-test"]["utilisable"] and liste["cours-test"]["formule"]["prix"] is None
        assert liste["sans-lien"]["obstacles"] == ["Lien de paiement non renseigné."]

    def test_lien_envoye_puis_paye(self, client_soutien, admin, session, ouvert, catalogue):
        reference = deposer(client_soutien, "/soutien/familles/demandes", famille(offre="cours-boussole"))
        r = envoyer(client_soutien, admin, reference, "cours-test")
        assert r.status_code == 201, r.text
        reglement = r.json()["reglement"]
        assert (reglement["statut"], reglement["mode"], reglement["lien"], reglement["prix"]) == ("lien-envoye", "test", LIEN_TEST, None)
        assert r.json()["alertes"] == []
        assert changer(client_soutien, admin, reference, reglement["id"], statut="paye").status_code == 422  # référence exigée
        r = changer(client_soutien, admin, reference, reglement["id"], statut="paye", reference_externe="cs_test_fictif_001")
        assert r.status_code == 200 and r.json()["reglement"]["reference_externe"] == "cs_test_fictif_001"
        actions = session.scalars(select(models.JournalAdmin.action).where(models.JournalAdmin.action.like("%reglement%") | models.JournalAdmin.action.like("%paiement%"))).all()
        assert sorted(actions) == ["envoyer-lien-paiement", "reglement-paye"]
        liste = client_soutien.get(f"/soutien/admin/demandes/{reference}/reglements", headers=admin).json()
        assert [(r["id"], r["statut"]) for r in liste] == [(reglement["id"], "paye")]

    def test_transitions(self, client_soutien, admin, ouvert, catalogue):
        reference = deposer(client_soutien, "/soutien/familles/demandes", famille())
        rid = envoyer(client_soutien, admin, reference, "cours-test").json()["reglement"]["id"]
        assert changer(client_soutien, admin, reference, rid, statut="rembourse").status_code == 409
        assert changer(client_soutien, admin, reference, rid, statut="annule").status_code == 200
        assert changer(client_soutien, admin, reference, rid, statut="paye", reference_externe="abc").status_code == 409
        assert changer(client_soutien, admin, reference, "inconnu", statut="annule").status_code == 404

    def test_formule_et_type_de_demande(self, client_soutien, admin, ouvert, catalogue):
        ref_f = deposer(client_soutien, "/soutien/familles/demandes", famille())
        ref_p = deposer(client_soutien, "/soutien/professeurs/profils", professeur())
        assert envoyer(client_soutien, admin, ref_f, "prof-test").status_code == 409
        assert envoyer(client_soutien, admin, ref_p, "cours-test").status_code == 409
        assert envoyer(client_soutien, admin, ref_p, "prof-test").status_code == 201
        assert envoyer(client_soutien, admin, ref_f, "inconnue").status_code == 404
        assert envoyer(client_soutien, admin, ref_f, "sans-lien").status_code == 409
        assert envoyer(client_soutien, admin, "F-INCONNUE", "cours-test").status_code == 404

    def test_alerte_double_abonnement(self, client_soutien, admin, ouvert, catalogue):
        premiere = deposer(client_soutien, "/soutien/familles/demandes", famille(offre="cours-boussole"))
        rid = envoyer(client_soutien, admin, premiere, "cours-test").json()["reglement"]["id"]
        changer(client_soutien, admin, premiere, rid, statut="paye", reference_externe="cs_test_fictif_002")
        # Même contact, même élève : alerte ; autre élève du même contact : aucune.
        seconde = deposer(client_soutien, "/soutien/familles/demandes", famille(offre="abonnement-famille"))
        alertes = envoyer(client_soutien, admin, seconde, "famille-test").json()["alertes"]
        assert len(alertes) == 1 and premiere in alertes[0]
        autre = deposer(client_soutien, "/soutien/familles/demandes", famille(eleve_prenom="Sacha"))
        assert envoyer(client_soutien, admin, autre, "famille-test").json()["alertes"] == []


class TestModeReel:
    """Même configuré, le mode réel reste bloqué tant que chaque condition n'est pas remplie."""

    def test_verrous_successifs(self, client_soutien, admin, ouvert, monkeypatch):
        reelle = Formule.model_construct(
            code="reel", offre="cours-boussole", libelle=None, prix=None, periodicite=None, duree_acces_jours=None,
            fournisseur="stripe-payment-link", mode="reel", lien=LIEN_REEL,
        )
        monkeypatch.setattr(reglages, "formules", [reelle])
        reference = deposer(client_soutien, "/soutien/familles/demandes", famille(offre="cours-boussole"))
        r = envoyer(client_soutien, admin, reference, "reel")
        assert r.status_code == 409 and "non autorisés" in r.json()["detail"] and "Prix non fixé" in r.json()["detail"]
        monkeypatch.setattr(reglages, "paiements_reels_autorises", True)
        monkeypatch.setattr(reglages, "prerequis_commerciaux_valides", True)
        assert "Offre non ouverte" in envoyer(client_soutien, admin, reference, "reel").json()["detail"]
        monkeypatch.setattr(reglages, "offres_ouvertes", {"cours-boussole"})
        assert envoyer(client_soutien, admin, reference, "reel").json()["detail"] == "Prix non fixé."
