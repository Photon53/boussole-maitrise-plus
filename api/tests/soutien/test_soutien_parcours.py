# Issue #340 — Parcours publics de Boussole Soutien Scolaire : famille et professeur (Claude)
"""Demande d'une famille et profil guidé d'un professeur : ouverture, validation, données minimisées, anti-abus."""

import base64
import json
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app import limitation
from app.config import settings
from app.db import models
from app.soutien import reglages
from tests import pdf_exemples
from tests.conftest import connecter_admin
from tests.soutien.outils_soutien import client_soutien, famille, ouvert, professeur  # noqa: F401 (fixtures)

FAMILLE, PROFESSEUR = "/soutien/familles/demandes", "/soutien/professeurs/profils"


def nombre(session, modele) -> int:
    return session.scalar(select(func.count()).select_from(modele))


def demande(session, reference) -> models.DemandeAccueil:
    session.expire_all()
    return session.scalar(select(models.DemandeAccueil).where(models.DemandeAccueil.reference == reference))


class TestFermeture:
    def test_ferme_par_defaut(self, client_soutien, session):
        assert client_soutien.post(FAMILLE, json=famille()).status_code == 403
        assert client_soutien.post(PROFESSEUR, json=professeur()).status_code == 403
        assert nombre(session, models.DemandeAccueil) == 0

    def test_ferme_sans_responsable_du_traitement(self, client_soutien, session, ouvert, monkeypatch):
        """Information obligatoire avant collecte (#347) : sans responsable ni contact, rien n'est collecté."""
        for champ in ("responsable_traitement", "contact_donnees"):
            with monkeypatch.context() as m:
                m.setattr(reglages, champ, None)
                etat = client_soutien.get("/soutien/etat").json()
                assert etat["information"] is None and etat["formulaires"] == {"famille": False, "professeur": False}
                assert client_soutien.post(FAMILLE, json=famille()).status_code == 403
        assert nombre(session, models.DemandeAccueil) == 0

    def test_ouvert_sans_duree_de_conservation(self, client_soutien, session, ouvert, monkeypatch):
        """Décision du propriétaire : aucune collecte réelle tant que les durées ne sont pas validées."""
        monkeypatch.setattr(settings, "accueil_conservation_jours", {"famille": 30})
        etat = client_soutien.get("/soutien/etat").json()
        assert etat["formulaires"] == {"famille": True, "professeur": False}
        assert client_soutien.post(PROFESSEUR, json=professeur()).status_code == 403
        monkeypatch.setattr(settings, "accueil_conservation_jours", {})
        assert client_soutien.post(FAMILLE, json=famille()).status_code == 403
        assert nombre(session, models.DemandeAccueil) == 0

    def test_durees_sans_ouverture(self, client_soutien, monkeypatch):
        monkeypatch.setattr(settings, "accueil_conservation_jours", {"famille": 30, "candidature": 30})
        assert client_soutien.post(FAMILLE, json=famille()).status_code == 403

    def test_etat_ouvert(self, client_soutien, ouvert):
        etat = client_soutien.get("/soutien/etat").json()
        assert etat["ouvert"] and etat["formulaires"] == {"famille": True, "professeur": True}
        assert etat["information"] == {"responsable": "Boussole (responsable fictif)", "contact": "donnees@exemple.test"}
        assert etat["conservation_jours"] == {"famille": 30, "professeur": 30}
        assert "CP" not in etat["classes"] and "3e" in etat["classes"]


class TestFamille:
    def test_demande_enregistree_dans_accueil(self, client_soutien, session, ouvert):
        avant = {m: nombre(session, m) for m in (models.Parent, models.Enfant, models.Eleve, models.Enseignant)}
        r = client_soutien.post(FAMILLE, json=famille())
        assert r.status_code == 201, r.text
        assert r.json()["reference"].startswith("F-") and r.json()["offre_ouverte"] is False
        d = demande(session, r.json()["reference"])
        assert (d.categorie, d.origine, d.statut) == ("famille", "extension", "nouveau")
        x = d.details
        assert (x["module"], x["type"]) == ("soutien", "demande-famille")
        assert x["eleve"] == {"prenom": "Lou", "classe": "3e"}
        assert x["prospection"] == {"accord": False, "le": None}
        assert x["propositions"] == []
        # Ni compte, ni enfant, ni élève, ni professeur créé.
        assert {m: nombre(session, m) for m in avant} == avant

    def test_aucun_nom_de_famille_ni_champ_inconnu_pour_l_eleve(self, client_soutien, session, ouvert):
        r = client_soutien.post(FAMILLE, json=famille(eleve_nom="Fictif", eleve_email="lou@exemple.test"))
        x = demande(session, r.json()["reference"]).details
        assert "eleve_nom" not in json.dumps(x) and "lou@exemple.test" not in json.dumps(x)

    def test_prospection_facultative_et_horodatee(self, client_soutien, session, ouvert):
        x = demande(session, client_soutien.post(FAMILLE, json=famille(prospection=True)).json()["reference"]).details
        assert x["prospection"]["accord"] is True and x["prospection"]["le"]

    def test_offre_ouverte_ou_simple_interet(self, client_soutien, session, ouvert, monkeypatch):
        monkeypatch.setattr(reglages, "offres_ouvertes", {"mise-en-relation"})
        assert client_soutien.post(FAMILLE, json=famille()).json()["offre_ouverte"] is True
        r = client_soutien.post(FAMILLE, json=famille(offre="cours-boussole"))
        assert r.status_code == 201 and r.json()["offre_ouverte"] is False

    @pytest.mark.parametrize("champs", [
        {"information_lue": False},
        {"eleve_prenom": "Lou2"},
        {"eleve_prenom": ""},
        {"classe": "CP"},  # primaire : décision ouverte, fermé par défaut
        {"classe": "Terminale"},
        {"matieres": []},
        {"matieres": ["physique"]},
        {"offre": "abonnement-professeur"},
        {"modalite": "presentiel", "ville": None},
        {"ville": "<script>"},
        {"email": "pas-une-adresse"},
        {"message": "x" * 1001},
    ])
    def test_validation(self, client_soutien, session, ouvert, champs):
        assert client_soutien.post(FAMILLE, json=famille(**champs)).status_code == 422
        assert nombre(session, models.DemandeAccueil) == 0

    def test_primaire_si_le_proprietaire_l_ouvre(self, client_soutien, ouvert, monkeypatch):
        monkeypatch.setattr(reglages, "niveau_primaire", True)
        assert "CP" in client_soutien.get("/soutien/etat").json()["classes"]
        assert client_soutien.post(FAMILLE, json=famille(classe="CM2")).status_code == 201

    def test_presentiel_avec_ville(self, client_soutien, ouvert):
        assert client_soutien.post(FAMILLE, json=famille(modalite="presentiel", ville="75011")).status_code == 201

    def test_piege_a_robots(self, client_soutien, session, ouvert):
        r = client_soutien.post(FAMILLE, json=famille(site_web="http://robot.test"))
        assert r.status_code == 201 and r.json()["reference"] == "F-XXXXXXXX"
        assert nombre(session, models.DemandeAccueil) == 0

    def test_corps_illisible(self, client_soutien, ouvert):
        r = client_soutien.post(FAMILLE, content=b"{pas du json", headers={"Content-Type": "application/json"})
        assert r.status_code == 422

    def test_limitation(self, client_soutien, ouvert, monkeypatch):
        monkeypatch.setattr(limitation.collaboration_par_ip, "max_evenements", 3)
        codes = [client_soutien.post(FAMILLE, json=famille()).status_code for _ in range(4)]
        assert codes == [201, 201, 201, 429]


class TestProfesseur:
    def test_profil_et_fiche_brouillon(self, client_soutien, session, ouvert):
        r = client_soutien.post(PROFESSEUR, json=professeur(tarif_horaire_souhaite="35.50", prospection=True))
        assert r.status_code == 201, r.text
        d = demande(session, r.json()["reference"])
        assert (d.categorie, d.origine) == ("candidature", "extension") and d.reference.startswith("C-")
        x = d.details
        assert x["type"] == "profil-professeur" and x["fiche_statut"] == "brouillon" and x["fiche_validation"] is None
        assert x["profil"]["tarif_horaire_souhaite"] == "35.50" and x["profil"]["statut"] == "enseignant-en-poste"
        # Clés lues par l'écran commun des candidatures.
        assert x["matieres"] == ["maths"] and x["niveaux"] == ["3e", "2nde", "1re"]
        assert x["prospection"]["accord"] is True

    def test_la_fiche_ne_contient_aucune_donnee_privee(self, client_soutien, session, ouvert):
        r = client_soutien.post(PROFESSEUR, json=professeur(tarif_horaire_souhaite="40"))
        fiche = demande(session, r.json()["reference"]).details["fiche"]
        assert fiche["nom_affiche"] == "Camille E."
        texte = json.dumps(fiche, ensure_ascii=False)
        for prive in ("Essai", "camille.essai@exemple.test", "06 00 00 00 00", "Villefictive", "40", "enseignant-en-poste"):
            assert prive not in texte, prive

    def test_zone_seulement_en_presentiel(self, client_soutien, session, ouvert):
        assert client_soutien.post(PROFESSEUR, json=professeur(modalites=["presentiel"])).status_code == 422
        r = client_soutien.post(PROFESSEUR, json=professeur(modalites=["presentiel", "distance"], zone_deplacement="Villefictive et alentours"))
        assert demande(session, r.json()["reference"]).details["fiche"]["zone_deplacement"] == "Villefictive et alentours"
        r = client_soutien.post(PROFESSEUR, json=professeur(zone_deplacement="Ailleurs"))
        assert demande(session, r.json()["reference"]).details["fiche"]["zone_deplacement"] is None

    @pytest.mark.parametrize("champs", [
        {"presentation": "Trop court"},
        {"niveaux": ["CP"]},
        {"formats": []},
        {"statut": "inconnu"},
        {"tarif_horaire_souhaite": "-5"},
        {"tarif_horaire_souhaite": "1000.001"},
        {"information_lue": False},
    ])
    def test_validation(self, client_soutien, session, ouvert, champs):
        assert client_soutien.post(PROFESSEUR, json=professeur(**champs)).status_code == 422
        assert nombre(session, models.DemandeAccueil) == 0

    def test_cv_controle_comme_les_candidatures(self, client_soutien, session, ouvert):
        r = client_soutien.post(PROFESSEUR, json=professeur(cv_base64=base64.b64encode(pdf_exemples.javascript_a_l_ouverture()).decode()))
        assert r.status_code == 422 and nombre(session, models.DemandeAccueil) == 0
        r = client_soutien.post(PROFESSEUR, json=professeur(cv_base64=base64.b64encode(pdf_exemples.ordinaire()).decode()))
        assert r.status_code == 201
        d = demande(session, r.json()["reference"])
        assert d.cv_fichier and (Path(settings.dossier_candidatures) / d.cv_fichier).exists()
        assert d.cv_fichier not in json.dumps(d.details)

    def test_piege_a_robots(self, client_soutien, session, ouvert):
        r = client_soutien.post(PROFESSEUR, json=professeur(site_web="x"))
        assert r.json()["reference"] == "C-XXXXXXXX" and nombre(session, models.DemandeAccueil) == 0


class TestAccueilCommun:
    def test_visible_et_effacable_dans_accueil_et_demandes(self, client_soutien, session, ouvert):
        reference = client_soutien.post(PROFESSEUR, json=professeur(cv_base64=base64.b64encode(pdf_exemples.ordinaire()).decode())).json()["reference"]
        fichier = demande(session, reference).cv_fichier
        admin = connecter_admin(client_soutien)
        liste = client_soutien.get("/admin/accueil/demandes?categorie=candidature", headers=admin).json()["demandes"]
        ligne = next(d for d in liste if d["reference"] == reference)
        assert ligne["origine"] == "extension"
        assert client_soutien.delete(f"/admin/accueil/demandes/{ligne['id']}", headers=admin).status_code == 204
        assert demande(session, reference) is None
        assert not (Path(settings.dossier_candidatures) / fichier).exists()
        assert client_soutien.get(f"/soutien/admin/fiches/{reference}", headers=admin).status_code == 404


def test_responsable_vide_vaut_non_regle():
    """Compose transmet une variable vide quand rien n'est réglé : le module démarre, formulaires fermés (#347)."""
    from app.soutien.configuration import ReglagesSoutien

    r = ReglagesSoutien(_env_file=None, responsable_traitement="", contact_donnees="   ")
    assert (r.responsable_traitement, r.contact_donnees) == (None, None)
    with pytest.raises(ValueError):
        ReglagesSoutien(_env_file=None, contact_donnees="pas-une-adresse")
