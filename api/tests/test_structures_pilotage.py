# Issue #288 — Statistiques, journal et recherche par association (Claude)
"""Pilotage par association : le super administrateur filtre ; l'administrateur d'association ne voit que la sienne ;
le gestionnaire n'a ni statistiques ni journal. Même monde que `test_structures_roles` : association de départ
(démo) et « asso-b »."""

from alembic import command
from sqlalchemy import select

from app import statistiques
from app.db import models
from app.db.session import creer_moteur
from app.referentiel import STRUCTURE_PAR_DEFAUT
from tests.conftest import config_alembic
from tests.test_structures_roles import monde  # noqa: F401 — fixture partagée


def _stats(client, h, **params):
    statistiques.vider_cache()
    r = client.get("/admin/statistiques", headers=h, params=params)
    assert r.status_code == 200, r.text
    return r.json()


class TestStatistiques:
    def test_le_super_administrateur_filtre_par_association(self, client, monde):
        tout, b = _stats(client, monde["sup"]), _stats(client, monde["sup"], structure="asso-b")
        assert b["eleves_total"] == 1  # Bérénice, l'enfant inscrit dans la classe de B
        assert b["professeurs_total"] == 3  # professeur, administrateur et gestionnaire de B
        assert tout["eleves_total"] > b["eleves_total"] and tout["professeurs_total"] > b["professeurs_total"]
        assert [(r["niveau"], r["classes"]) for r in b["repartition"]] == [("2nde", 1)]

    def test_l_administrateur_d_association_ne_voit_que_la_sienne(self, client, monde):
        admin, filtre = _stats(client, monde["admin_b"]), _stats(client, monde["sup"], structure="asso-b")
        sans_date = lambda s: {k: v for k, v in s.items() if k != "calcule_le"}  # noqa: E731
        assert sans_date(admin) == sans_date(filtre)  # même périmètre que le filtre du super administrateur
        assert admin["eleves_total"] == 1 and admin["professeurs_total"] == 3
        statistiques.vider_cache()
        assert client.get("/admin/statistiques", headers=monde["admin_b"], params={"structure": STRUCTURE_PAR_DEFAUT}).status_code == 404

    def test_le_gestionnaire_n_a_pas_de_statistiques(self, client, monde):
        assert client.get("/admin/statistiques", headers=monde["gestion_b"]).status_code == 403


class TestJournal:
    def _entrees(self, client, h, **params):
        r = client.get("/admin/journal", headers=h, params=params)
        assert r.status_code == 200, r.text
        return r.json()["elements"]

    def test_chaque_action_porte_son_association(self, client, monde):
        entrees = self._entrees(client, monde["sup"])
        classe_b = next(e for e in entrees if e["objet"] == "classe" and e["objet_id"] == monde["classe_b"] and e["action"] == "creer")
        assert classe_b["structure_code"] == "asso-b"
        nomination = next(e for e in entrees if e["action"] == "nommer")
        assert nomination["structure_code"] == "asso-b"

    def test_l_administrateur_d_association_ne_lit_que_la_sienne(self, client, monde):
        # Une action de l'administrateur de B, sans objet d'association : rattachée à sa seule association.
        r = client.post("/admin/enseignants", headers=monde["admin_b"], json={"nom": "Journal B", "email": "journal-b@x.test", "structures": ["asso-b"]})
        assert r.status_code == 201, r.text
        # Une action du super administrateur dans l'association de départ : invisible pour B.
        demo = client.get("/admin/classes", headers=monde["sup"], params={"structure": STRUCTURE_PAR_DEFAUT}).json()[0]
        client.post(f"/admin/classes/{demo['id']}/enfants", headers=monde["sup"], json={"enfant_ids": []})
        entrees = self._entrees(client, monde["admin_b"])
        assert entrees and {e["structure_code"] for e in entrees} == {"asso-b"}
        assert any(e["objet"] == "enseignant" and e["action"] == "creer" for e in entrees)
        assert client.get("/admin/journal", headers=monde["admin_b"], params={"structure": STRUCTURE_PAR_DEFAUT}).status_code == 404
        depart = self._entrees(client, monde["sup"], structure=STRUCTURE_PAR_DEFAUT)
        assert depart and {e["structure_code"] for e in depart} == {STRUCTURE_PAR_DEFAUT}

    def test_le_gestionnaire_n_a_pas_de_journal(self, client, monde):
        assert client.get("/admin/journal", headers=monde["gestion_b"]).status_code == 403


class TestRecherche:
    def test_le_super_administrateur_cherche_dans_une_association(self, client, monde):
        def libelles(**params):
            r = client.get("/admin/recherche", headers=monde["sup"], params={"q": "prof-b"} | params)
            assert r.status_code == 200, r.text
            return {x["libelle"] for x in r.json()}

        assert "prof-b" in libelles(structure="asso-b")
        assert "prof-b" not in libelles(structure=STRUCTURE_PAR_DEFAUT)
        r = client.get("/admin/recherche", headers=monde["sup"], params={"q": "famille-b", "structure": "asso-b"})
        assert "famille-b@x.test" in {x["libelle"] for x in r.json()}

    def test_reste_reservee_au_super_administrateur(self, client, monde):
        assert client.get("/admin/recherche", headers=monde["admin_b"], params={"q": "prof"}).status_code == 403


def test_0052_rattache_les_entrees_existantes(db_url):
    config = config_alembic(db_url)
    command.downgrade(config, "0051")
    moteur = creer_moteur(db_url)
    with moteur.begin() as c:
        c.exec_driver_sql(
            "insert into enseignant (nom, email, mot_de_passe_hash, role, enseigne_maths, enseigne_anglais, actif, "
            "mdp_provisoire, referent_anglais) values ('E', 'j52@x.test', 'h', 'enseignant', 1, 0, 1, 0, 0)")
        prof = c.exec_driver_sql("select id from enseignant where email = 'j52@x.test'").scalar()
        c.exec_driver_sql("insert into classe (code, niveau, parcours, enseignant_id) values ('2NDE-J52', '2nde', 'tronc-commun', ?)", (prof,))
        classe = c.exec_driver_sql("select id from classe where code = '2NDE-J52'").scalar()
        for objet, ident in (("classe", classe), ("classe", 999_999), ("chapitre", 1)):
            c.exec_driver_sql("insert into journal_admin (action, objet, objet_id, le) values ('creer', ?, ?, '2026-12-01')", (objet, ident))
    moteur.dispose()

    command.upgrade(config, "head")
    moteur = creer_moteur(db_url)
    with moteur.connect() as c:
        lignes = dict(((o, i), s) for o, i, s in c.exec_driver_sql("select objet, objet_id, structure_code from journal_admin"))
    moteur.dispose()
    assert lignes[("classe", classe)] == STRUCTURE_PAR_DEFAUT
    assert lignes[("classe", 999_999)] is None  # objet disparu : journal du super administrateur seulement
    assert lignes[("chapitre", 1)] is None


def test_noter_deduit_l_association_de_l_objet(session):
    from app import journal

    admin = models.Enseignant(nom="A", email="a-j@x.test", mot_de_passe_hash="h", role="admin")
    prof = models.Enseignant(nom="P", email="p-j@x.test", mot_de_passe_hash="h")
    session.add_all([admin, prof])
    session.flush()
    classe = models.Classe(code="2NDE-JN", niveau="2nde", enseignant=prof)
    session.add(classe)
    session.flush()
    journal.noter(session, admin, "creer", "classe", classe.id)
    journal.noter(session, admin, "modifier", "domaine", None)
    session.flush()
    entrees = session.scalars(select(models.JournalAdmin).order_by(models.JournalAdmin.id.desc()).limit(2)).all()
    assert [e.structure_code for e in reversed(entrees)] == [STRUCTURE_PAR_DEFAUT, None]
