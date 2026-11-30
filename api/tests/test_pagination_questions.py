"""Issue #39 — Pagination de la banque d'exercices : taille, bornes, filtres et recherche combinés (Claude)."""

import pytest
from sqlalchemy import select

from app.db import models
from app.referentiel import Niveau
from tests.conftest import connecter_admin, connecter_enseignant
from tests.test_validation_maths import validateur_2nde

ADMIN = "/admin/questions"
VALIDATION = "/enseignants/validation/questions"


def toutes_les_pages(client, url, h, taille, **params) -> tuple[list[int], int]:
    """Parcourt toutes les pages ; renvoie les identifiants dans l'ordre et le total annoncé."""
    ids, page, total = [], 1, None
    while True:
        r = client.get(url, headers=h, params={**params, "taille": taille, "page": page})
        assert r.status_code == 200, r.text
        corps = r.json()
        assert corps["page"] == page and corps["taille"] == taille
        assert len(corps["elements"]) <= taille
        total = corps["total"] if total is None else total
        assert corps["total"] == total  # total stable d'une page à l'autre
        if not corps["elements"]:
            return ids, total
        ids += [q["id"] for q in corps["elements"]]
        page += 1


def mot_et_phrase(session, niveau: Niveau) -> tuple[str, str]:
    """Un mot et une phrase (deux mots consécutifs) tirés d'un énoncé réel du niveau."""
    enonces = session.scalars(
        select(models.Question.enonce).join(models.Competence).join(models.Chapitre)
        .where(models.Chapitre.niveau == niveau, models.Question.archivee.is_(False))
        .order_by(models.Question.id)
    ).all()
    for enonce in enonces:
        mots = [m for m in enonce.split() if m.isalpha() and len(m) >= 5]
        consecutifs = enonce.split()
        for a, b in zip(consecutifs, consecutifs[1:], strict=False):
            if a.isalpha() and b.isalpha() and len(a) >= 4 and len(b) >= 4 and mots:
                return mots[0], f"{a} {b}"
    pytest.skip("aucun énoncé exploitable dans la démonstration")


def contient(q: dict, texte: str) -> bool:
    texte = texte.lower()
    return texte in q["enonce"].lower() or texte in (q["code"] or "").lower()


class TestTaille:
    @pytest.mark.parametrize("taille", [10, 20, 30])
    def test_taille_respectee_cote_administration(self, client, taille):
        corps = client.get(ADMIN, headers=connecter_admin(client), params={"taille": taille}).json()
        assert corps["total"] > taille, "la démonstration doit dépasser une page"
        assert len(corps["elements"]) == taille and corps["taille"] == taille and corps["page"] == 1

    def test_taille_par_defaut_inchangee(self, client):
        corps = client.get(ADMIN, headers=connecter_admin(client)).json()
        assert corps["taille"] == 50 and len(corps["elements"]) == min(50, corps["total"])

    @pytest.mark.parametrize("taille", ["0", "-1", "51", "1000", "vingt"])
    def test_taille_hors_bornes_refusee(self, client, session, taille):
        assert client.get(ADMIN, headers=connecter_admin(client), params={"taille": taille}).status_code == 422
        validateur_2nde(session)
        assert client.get(VALIDATION, headers=connecter_enseignant(client), params={"taille": taille}).status_code == 422

    def test_page_au_dela_de_la_fin(self, client):
        h = connecter_admin(client)
        total = client.get(ADMIN, headers=h, params={"taille": 30}).json()["total"]
        corps = client.get(ADMIN, headers=h, params={"taille": 30, "page": total // 30 + 2}).json()
        assert corps["elements"] == [] and corps["total"] == total

    def test_page_nulle_ramenee_a_la_premiere(self, client):
        h = connecter_admin(client)
        premiere = client.get(ADMIN, headers=h, params={"taille": 10, "page": 1}).json()
        nulle = client.get(ADMIN, headers=h, params={"taille": 10, "page": 0}).json()
        assert nulle["page"] == 1 and [q["id"] for q in nulle["elements"]] == [q["id"] for q in premiere["elements"]]


class TestParcoursDesPages:
    def test_ni_doublon_ni_omission_quelle_que_soit_la_taille(self, client):
        h = connecter_admin(client)
        filtres = {"niveau": "2nde", "type": "numerique"}
        par_10, total = toutes_les_pages(client, ADMIN, h, 10, **filtres)
        par_30, total_30 = toutes_les_pages(client, ADMIN, h, 30, **filtres)
        assert total == total_30 == len(par_10) > 30
        assert len(set(par_10)) == len(par_10)
        assert par_10 == par_30  # tri stable : même ordre quel que soit le découpage

    def test_filtres_et_recherche_combines(self, client, session):
        h = connecter_admin(client)
        mot, phrase = mot_et_phrase(session, Niveau.SECONDE)
        for texte in (mot, phrase):
            ids, total = toutes_les_pages(client, ADMIN, h, 10, niveau="2nde", statut="a-valider", q=texte)
            assert len(ids) == total == len(set(ids))
            # Chaque page ne contient que des résultats conformes à tous les critères.
            for page in range(1, total // 10 + 2):
                for q in client.get(ADMIN, headers=h, params={"niveau": "2nde", "statut": "a-valider", "q": texte,
                                                              "taille": 10, "page": page}).json()["elements"]:
                    assert q["niveau"] == "2nde" and q["statut_validation"] == "a-valider" and contient(q, texte)
        # La recherche porte sur toute la banque autorisée, pas sur la page affichée.
        sans_recherche = client.get(ADMIN, headers=h, params={"niveau": "2nde", "taille": 10}).json()
        avec = client.get(ADMIN, headers=h, params={"niveau": "2nde", "q": mot, "taille": 50}).json()
        assert avec["total"] >= 1 and avec["total"] < sans_recherche["total"]

    def test_competence_et_recherche_par_code(self, client):
        h = connecter_admin(client)
        premiere = client.get(ADMIN, headers=h, params={"niveau": "2nde", "taille": 10}).json()["elements"][0]
        corps = client.get(ADMIN, headers=h, params={"competence_id": premiere["competence_id"], "taille": 10}).json()
        assert corps["total"] >= 1 and all(q["competence_id"] == premiere["competence_id"] for q in corps["elements"])
        code = client.get(ADMIN, headers=h, params={"q": premiere["code"], "taille": 10}).json()
        assert premiere["id"] in [q["id"] for q in code["elements"]]

    def test_aucun_resultat(self, client):
        corps = client.get(ADMIN, headers=connecter_admin(client), params={"q": "zzz-introuvable-zzz", "taille": 20}).json()
        assert corps == {"total": 0, "elements": [], "page": 1, "taille": 20}


class TestEspaceValidateur:
    def test_pagination_dans_le_perimetre(self, client, session):
        validateur_2nde(session)
        h = connecter_enseignant(client)
        ids, total = toutes_les_pages(client, VALIDATION, h, 20, statut="a-valider")
        assert len(ids) == total == len(set(ids)) > 20
        niveaux = {
            session.get(models.Question, i).competence.chapitre.niveau for i in ids
        }
        assert niveaux == {Niveau.SECONDE}

    def test_recherche_combinee_dans_le_perimetre(self, client, session):
        validateur_2nde(session)
        h = connecter_enseignant(client)
        mot, phrase = mot_et_phrase(session, Niveau.SECONDE)
        for texte in (mot, phrase):
            ids, total = toutes_les_pages(client, VALIDATION, h, 10, niveau="2nde", q=texte)
            assert total >= 1 and len(ids) == total == len(set(ids))
        # Hors périmètre : aucun résultat, même avec une recherche qui en trouve côté administration.
        mot_1ere, _ = mot_et_phrase(session, Niveau.PREMIERE)
        corps = client.get(VALIDATION, headers=h, params={"niveau": Niveau.PREMIERE.value, "q": mot_1ere, "taille": 10}).json()
        assert corps["total"] == 0 and corps["elements"] == []

    def test_taille_ne_contourne_pas_l_habilitation(self, client):
        h = connecter_enseignant(client)
        assert client.get(VALIDATION, headers=h, params={"taille": 10}).status_code == 403
