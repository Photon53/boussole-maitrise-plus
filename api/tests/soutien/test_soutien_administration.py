# Issue #340 — Administration de Boussole Soutien Scolaire : fiches et mises en relation (Claude)
"""Validation des fiches avant diffusion, texte transmissible, mise en relation manuelle, droits et journal."""

import pytest
from sqlalchemy import select

from app.db import models
from tests.conftest import connecter_admin, connecter_enseignant
from tests.soutien.outils_soutien import client_soutien, famille, ouvert, professeur  # noqa: F401 (fixtures)


@pytest.fixture
def admin(client_soutien):
    return connecter_admin(client_soutien)


def deposer_profil(client, **champs) -> str:
    r = client.post("/soutien/professeurs/profils", json=professeur(**champs))
    assert r.status_code == 201, r.text
    return r.json()["reference"]


def deposer_famille(client, **champs) -> str:
    r = client.post("/soutien/familles/demandes", json=famille(**champs))
    assert r.status_code == 201, r.text
    return r.json()["reference"]


def valider(client, admin, reference):
    r = client.post(f"/soutien/admin/fiches/{reference}/decision", headers=admin, json={"decision": "valider"})
    assert r.status_code == 200, r.text
    return r.json()


def journal(session, action) -> list[models.JournalAdmin]:
    return session.scalars(select(models.JournalAdmin).where(models.JournalAdmin.action == action)).all()


class TestDroits:
    @pytest.mark.parametrize("methode, chemin", [
        ("get", "/soutien/admin/demandes?type=profil-professeur"),
        ("get", "/soutien/admin/fiches/C-AAAAAAAA"),
        ("post", "/soutien/admin/fiches/C-AAAAAAAA/decision"),
        ("put", "/soutien/admin/familles/F-AAAAAAAA/propositions"),
    ])
    def test_reserve_aux_administrateurs(self, client_soutien, methode, chemin):
        assert getattr(client_soutien, methode)(chemin).status_code == 401
        professeur_ = connecter_enseignant(client_soutien)
        assert getattr(client_soutien, methode)(chemin, headers=professeur_).status_code in (401, 403)

    def test_une_candidature_hors_module_est_introuvable(self, client_soutien, admin, session, monkeypatch):
        """Une demande d'« Accueil et demandes » qui n'est pas du module n'est ni lue ni modifiée ici."""
        from app import accueil

        d = accueil.creer_demande(
            session, categorie="candidature", origine="saisie-admin", prenom="Sam", nom="Autre",
            email="sam.autre@exemple.test", details={"type": "profil-professeur", "module": "soutien"},
        )
        session.commit()
        assert client_soutien.get(f"/soutien/admin/fiches/{d.reference}", headers=admin).status_code == 404


class TestFiches:
    def test_liste_des_profils_et_des_demandes(self, client_soutien, admin, ouvert):
        ref_p, ref_f = deposer_profil(client_soutien), deposer_famille(client_soutien, prospection=True)
        profils = client_soutien.get("/soutien/admin/demandes?type=profil-professeur", headers=admin).json()
        assert [(p["reference"], p["fiche_statut"], p["classes"]) for p in profils] == [(ref_p, "brouillon", ["3e", "2nde", "1re"])]
        familles = client_soutien.get("/soutien/admin/demandes?type=demande-famille", headers=admin).json()
        assert [(f["reference"], f["classes"], f["offre"], f["prospection"]) for f in familles] == [
            (ref_f, ["3e"], "mise-en-relation", True)
        ]

    def test_brouillon_non_transmissible(self, client_soutien, admin, ouvert):
        reference = deposer_profil(client_soutien)
        assert client_soutien.get(f"/soutien/admin/fiches/{reference}/texte", headers=admin).status_code == 409

    def test_validation_puis_texte_sans_donnee_privee(self, client_soutien, admin, session, ouvert):
        reference = deposer_profil(client_soutien, tarif_horaire_souhaite="40")
        fiche = valider(client_soutien, admin, reference)
        assert fiche["statut"] == "validee" and fiche["validation"]["par"] and fiche["motif"] is None
        texte = client_soutien.get(f"/soutien/admin/fiches/{reference}/texte", headers=admin).text
        assert "Professeur : Camille E." in texte and "Mathématiques" in texte and "Approche pédagogique" in texte
        for prive in ("Essai", "camille.essai@exemple.test", "06 00 00 00 00", "Villefictive", "40"):
            assert prive not in texte, prive
        assert len(journal(session, "fiche-valider")) == 1

    def test_a_corriger_exige_un_motif(self, client_soutien, admin, ouvert):
        reference = deposer_profil(client_soutien)
        chemin = f"/soutien/admin/fiches/{reference}/decision"
        assert client_soutien.post(chemin, headers=admin, json={"decision": "a-corriger"}).status_code == 422
        r = client_soutien.post(chemin, headers=admin, json={"decision": "a-corriger", "motif": "Préciser les diplômes."})
        assert r.json()["statut"] == "a-corriger" and r.json()["motif"] == "Préciser les diplômes."

    def test_toute_correction_remet_en_brouillon(self, client_soutien, admin, session, ouvert):
        reference = deposer_profil(client_soutien)
        valider(client_soutien, admin, reference)
        fiche = client_soutien.get(f"/soutien/admin/fiches/{reference}", headers=admin).json()["fiche"]
        r = client_soutien.put(
            f"/soutien/admin/fiches/{reference}", headers=admin, json={**fiche, "diplomes": "Agrégation de mathématiques"}
        )
        assert r.status_code == 200, r.text
        assert (r.json()["statut"], r.json()["validation"]) == ("brouillon", None)
        assert r.json()["fiche"]["diplomes"] == "Agrégation de mathématiques"
        assert client_soutien.get(f"/soutien/admin/fiches/{reference}/texte", headers=admin).status_code == 409
        assert len(journal(session, "corriger-fiche")) == 1

    def test_correction_validee_comme_un_formulaire(self, client_soutien, admin, ouvert):
        reference = deposer_profil(client_soutien)
        fiche = client_soutien.get(f"/soutien/admin/fiches/{reference}", headers=admin).json()["fiche"]
        for erreur in ({"niveaux": ["CP"]}, {"modalites": ["presentiel"], "zone_deplacement": None}, {"presentation": ""}):
            assert client_soutien.put(f"/soutien/admin/fiches/{reference}", headers=admin, json={**fiche, **erreur}).status_code == 422


class TestMiseEnRelation:
    def test_seules_les_fiches_validees_sont_proposees(self, client_soutien, admin, session, ouvert):
        ref_f, ref_p = deposer_famille(client_soutien), deposer_profil(client_soutien)
        chemin = f"/soutien/admin/familles/{ref_f}/propositions"
        assert client_soutien.put(chemin, headers=admin, json={"fiches": [ref_p]}).status_code == 409
        valider(client_soutien, admin, ref_p)
        r = client_soutien.put(chemin, headers=admin, json={"fiches": [ref_p, ref_p]})
        assert r.status_code == 200 and r.json()["propositions"] == [ref_p]
        assert len(journal(session, "proposer-professeurs")) == 1

    def test_references_inconnues_ou_d_un_autre_parcours(self, client_soutien, admin, ouvert):
        ref_f, autre_f = deposer_famille(client_soutien), deposer_famille(client_soutien)
        chemin = f"/soutien/admin/familles/{ref_f}/propositions"
        assert client_soutien.put(chemin, headers=admin, json={"fiches": ["C-INCONNUE"]}).status_code == 404
        assert client_soutien.put(chemin, headers=admin, json={"fiches": [autre_f]}).status_code == 404
        assert client_soutien.put("/soutien/admin/familles/C-INCONNUE/propositions", headers=admin, json={"fiches": []}).status_code == 404
