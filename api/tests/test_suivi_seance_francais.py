"""Tableau « séance en direct » (#36) avec une classe de français : mêmes garanties que pour les maths.

Scénarios connus sur une classe pilote de français de 5e (chapitre « Le présent », une question validée) :
erreurs puis réussite, avis « Je n'ai pas compris » sur le cours, demande d'aide sur un corrigé et son traitement,
séparation d'avec les classes de maths du même professeur, isolement d'un autre professeur de français, export
sans prénom et vue conservée après la révocation de la classe pilote.
"""
# Issue #36 — Tableau de bord professeur : scénarios avec une classe de français (Claude)

import pytest
from sqlalchemy import select

from app import permissions
from app.db import models
from tests.conftest import connecter_eleve, connecter_enseignant
from tests.test_classes_pilotes import _classe_pilote, _preparer

TABLEAU = "/enseignants/seance-en-direct"


def _tableau(client, prof, **params) -> dict:
    r = client.get(TABLEAU, headers=prof, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def _seance(client, h) -> int:
    r = client.post("/seances", headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _repondre(client, h, seance: int, reponse: str) -> int:
    q = client.get(f"/seances/{seance}/question", headers=h)
    assert q.status_code == 200, q.text
    r = client.post(f"/seances/{seance}/reponses", headers=h, json={"question_id": q.json()["id"], "reponse_donnee": reponse})
    assert r.status_code == 200, r.text
    return q.json()["id"]


@pytest.fixture
def fr(client, session, tmp_path):
    """Classe pilote de français du professeur de démo (qui a aussi ses classes de maths), élève Lina connectée."""
    ctx = _preparer(client, session, tmp_path)
    ctx["classe"], ctx["lina"] = _classe_pilote(client, ctx, "Lina")
    ctx["prof"] = connecter_enseignant(client)
    ctx["question"] = session.scalar(select(models.Question.id).where(models.Question.code == "FR5-PRES-01"))
    return ctx


class TestScenarios:
    def test_erreur_puis_reussite_sur_une_question_de_francais(self, client, fr):
        s = _seance(client, fr["lina"])
        assert _repondre(client, fr["lina"], s, "finisent") == fr["question"]
        t = _tableau(client, fr["prof"], classe_id=fr["classe"])
        (ligne,) = t["questions"]
        assert (ligne["code"], ligne["chapitre"], ligne["competence"]) == ("FR5-PRES-01", "Le présent", "Conjuguer au présent")
        assert ligne["nb_erreurs"] == 1 and ligne["eleves_en_echec"] == ["Lina"] and ligne["taux_erreur"] == 1.0
        assert ligne["solution"] and ligne["correction"]  # côté professeur seulement (ARCH-4)
        (notion,) = t["notions"]
        assert notion["competence_id"] == fr["competence"] and notion["nb_eleves_en_difficulte"] == 1
        assert t["compteurs"]["eleves_actifs"] == 1

        # Nouvelle séance, bonne réponse : réussite après une erreur, la notion n'est plus prioritaire.
        _repondre(client, fr["lina"], _seance(client, fr["lina"]), "finissent")
        t = _tableau(client, fr["prof"], classe_id=fr["classe"])
        (ligne,) = t["questions"]
        assert (ligne["nb_tentatives"], ligne["nb_reussites"], ligne["nb_reussies_apres_erreur"]) == (2, 1, 1)
        assert ligne["eleves_en_echec"] == [] and t["notions"] == []

    def test_non_reponse_et_filtre_erreurs_uniquement(self, client, fr):
        s = _seance(client, fr["lina"])
        client.get(f"/seances/{s}/question", headers=fr["lina"])  # question affichée, pas encore répondue
        t = _tableau(client, fr["prof"], classe_id=fr["classe"])
        (ligne,) = t["questions"]
        assert ligne["eleves_sans_reponse"] == ["Lina"] and ligne["nb_tentatives"] == 0
        assert _tableau(client, fr["prof"], classe_id=fr["classe"], erreurs_uniquement=True)["questions"] == []

    def test_avis_sur_le_cours_de_francais_et_changement_d_avis(self, client, fr):
        avis = {"competence_id": fr["competence"], "compris": False}
        assert client.post("/eleves/moi/comprehension", headers=fr["lina"], json=avis).status_code == 200
        t = _tableau(client, fr["prof"], classe_id=fr["classe"])
        (demande,) = t["demandes_cours"]
        assert (demande["eleve"], demande["chapitre"], demande["objet"]) == ("Lina", "Le présent", "cours")
        assert t["compteurs"]["demandes_cours"] == 1 and t["notions"][0]["nb_demandes"] == 1
        client.post("/eleves/moi/comprehension", headers=fr["lina"], json={**avis, "compris": True})
        assert _tableau(client, fr["prof"], classe_id=fr["classe"])["demandes_cours"] == []

    def test_demande_sur_un_corrige_puis_traitement(self, client, fr):
        s = _seance(client, fr["lina"])
        q = _repondre(client, fr["lina"], s, "finisent")
        r = client.post(f"/seances/{s}/aide", headers=fr["lina"], json={"question_id": q, "objet": "corrige"})
        assert r.status_code == 201, r.text
        t = _tableau(client, fr["prof"], classe_id=fr["classe"])
        assert t["compteurs"]["demandes_corriges"] == 1
        (demande,) = t["demandes_exercices"]
        assert demande["question_code"] == "FR5-PRES-01" and "-FR-" in demande["classe"]
        r = client.post(f"/enseignants/demandes/{demande['id']}", headers=fr["prof"], json={"statut": "resolue"})
        assert r.status_code == 200 and r.json()["statut"] == "resolue"
        t = _tableau(client, fr["prof"], classe_id=fr["classe"])
        assert t["demandes_exercices"] == [] and t["compteurs"]["resolues"] == 1


class TestSeparationEtDroits:
    def test_classe_de_francais_et_classe_de_maths_du_meme_professeur(self, client, fr):
        _repondre(client, fr["lina"], _seance(client, fr["lina"]), "finisent")
        yanis = connecter_eleve(client, "Yanis")  # élève de maths de 2nde du même professeur
        q_maths = _repondre(client, yanis, _seance(client, yanis), "faux")
        classes = {c["code"]: c["id"] for c in client.get("/enseignants/classes", headers=fr["prof"]).json()}

        francais = _tableau(client, fr["prof"], classe_id=fr["classe"])
        assert {l["question_id"] for l in francais["questions"]} == {fr["question"]}
        assert francais["compteurs"]["eleves_actifs"] == 1
        maths = _tableau(client, fr["prof"], classe_id=classes["2NDE-A-DEMO"])
        assert {l["question_id"] for l in maths["questions"]} == {q_maths}
        # Sans filtre : toutes les classes du professeur, les deux disciplines.
        assert {l["question_id"] for l in _tableau(client, fr["prof"])["questions"]} == {fr["question"], q_maths}

    def test_filtre_par_chapitre_de_francais(self, client, fr):
        _repondre(client, fr["lina"], _seance(client, fr["lina"]), "finisent")
        chapitres = client.get(f"/enseignants/classes/{fr['classe']}/chapitres", headers=fr["prof"]).json()
        assert fr["chapitre"] in {c["id"] for c in chapitres if c["propose"]}
        t = _tableau(client, fr["prof"], classe_id=fr["classe"], chapitre_id=fr["chapitre"])
        assert [l["question_id"] for l in t["questions"]] == [fr["question"]]
        assert _tableau(client, fr["prof"], classe_id=fr["classe"], competence_id=fr["competence"])["questions"]

    def test_un_autre_professeur_de_francais_ne_voit_rien(self, client, session, fr):
        s = _seance(client, fr["lina"])
        q = _repondre(client, fr["lina"], s, "finisent")
        client.post(f"/seances/{s}/aide", headers=fr["lina"], json={"question_id": q, "objet": "exercice"})
        autre = session.scalar(select(models.Enseignant).where(models.Enseignant.email == "anglais@pkp.test"))
        permissions.appliquer(session, autre, [*permissions.portees(autre), permissions.Portee(permissions.PROFESSEUR, "francais-college")], None)
        session.commit()
        h = connecter_enseignant(client, "anglais@pkp.test")
        t = _tableau(client, h)
        assert t["questions"] == [] and t["demandes_exercices"] == [] and t["compteurs"]["eleves_actifs"] == 0
        assert client.get(TABLEAU, headers=h, params={"classe_id": fr["classe"]}).status_code == 404
        demande = session.scalar(select(models.DemandeAide.id))
        assert client.post(f"/enseignants/demandes/{demande}", headers=h, json={"statut": "resolue"}).status_code == 404
        assert client.get(TABLEAU, headers=fr["lina"]).status_code == 401

    def test_export_agrege_sans_prenom(self, client, fr):
        _repondre(client, fr["lina"], _seance(client, fr["lina"]), "finisent")
        r = client.get(f"{TABLEAU}/export.csv", headers=fr["prof"], params={"classe_id": fr["classe"]})
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
        assert "FR5-PRES-01" in r.text and "Conjuguer au présent" in r.text and "Lina" not in r.text

    def test_la_revocation_de_la_classe_pilote_garde_la_vue_du_professeur(self, client, fr):
        _repondre(client, fr["lina"], _seance(client, fr["lina"]), "finisent")
        assert client.delete(f"/admin/classes-pilotes/{fr['classe']}", headers=fr["admin"]).status_code == 204
        # L'élève ne peut plus travailler ; le professeur garde ce qui a été fait (rien n'est supprimé).
        assert client.post("/seances", headers=fr["lina"]).status_code == 403
        (ligne,) = _tableau(client, fr["prof"], classe_id=fr["classe"])["questions"]
        assert ligne["nb_erreurs"] == 1
