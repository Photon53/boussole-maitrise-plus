# Issue #288 — Plusieurs associations sur une même plateforme (Claude)
"""PR 2 de #288 : associations gérées par le super administrateur, rattachement des professeurs, création des
classes et des groupes dans une association, filtre `?structure=` des listes de l'administration."""

import pytest
from sqlalchemy import select

from app.db import models
from app.referentiel import STRUCTURE_PAR_DEFAUT
from tests.conftest import connecter_admin, connecter_enseignant, offre_complete

DEMO, ANGLAIS = "demo@pkp.test", "anglais@pkp.test"
MDP = "demo-pkp-2026"


def _creer_association(client, admin, code="asso-b", nom="Association B"):
    r = client.post("/admin/structures", headers=admin, json={"code": code, "nom": nom, "offre": offre_complete()})
    assert r.status_code == 201, r.text
    return r.json()


def _id(session, email):
    return session.scalar(select(models.Enseignant.id).where(models.Enseignant.email == email))


def _rattacher(client, admin, session, email, codes):
    """Fixe les associations d'un compte de démo par la route de modification, en gardant le reste du compte."""
    vue = next(e for e in client.get("/admin/enseignants", headers=admin).json() if e["email"] == email)
    corps = {k: vue[k] for k in ("nom", "email", "role", "enseigne_maths", "enseigne_anglais", "referent_anglais")}
    corps["habilitations"] = [{"role": h["role"], "domaine": h["domaine"], "niveau": h["niveau"]} for h in vue["habilitations"]]
    return client.post(f"/admin/enseignants/{vue['id']}", headers=admin, json=corps | {"structures": codes})


@pytest.fixture
def admin(client):
    return connecter_admin(client)


class TestAssociations:
    def test_association_de_depart_listee_avec_ses_effectifs(self, client, admin):
        listees = client.get("/admin/structures", headers=admin).json()
        # RGPD-5 bis : la structure « online » des élèves sans professeur est listée à part.
        assert [s["code"] for s in listees if s["type"] == "online"] == ["online"]
        (depart,) = [s for s in listees if s["type"] != "online"]
        assert depart["code"] == STRUCTURE_PAR_DEFAUT and depart["active"]
        assert depart["nb_membres"] >= 3 and depart["nb_classes"] >= 1

    def test_creer_renommer_desactiver(self, client, admin):
        _creer_association(client, admin)
        assert client.post("/admin/structures", headers=admin, json={"code": "asso-b", "nom": "Doublon", "offre": offre_complete()}).status_code == 409
        r = client.patch("/admin/structures/asso-b", headers=admin, json={"nom": "Les Amis du Savoir", "active": False})
        assert r.status_code == 200 and r.json()["nom"] == "Les Amis du Savoir" and not r.json()["active"]
        assert client.patch("/admin/structures/inconnue", headers=admin, json={"active": False}).status_code == 404
        journal = client.get("/admin/journal", headers=admin).json()["elements"]
        assert {"creer", "modifier"} <= {e["action"] for e in journal if e["objet"] == "structure"}

    @pytest.mark.parametrize("code", ["A", "avec espace", "Majuscules", "-tiret", "x" * 31])
    def test_code_invalide_refuse(self, client, admin, code):
        assert client.post("/admin/structures", headers=admin, json={"code": code, "nom": "N", "offre": offre_complete()}).status_code == 422

    def test_reserve_au_super_administrateur(self, client):
        prof = connecter_enseignant(client)
        assert client.get("/admin/structures", headers=prof).status_code in (401, 403)
        assert client.post("/admin/structures", headers=prof, json={"code": "x1", "nom": "X", "offre": offre_complete()}).status_code in (401, 403)


class TestRattachementDesProfesseurs:
    def test_nouveau_professeur_dans_l_association_de_depart_par_defaut(self, client, admin):
        r = client.post("/admin/enseignants", headers=admin, json={"nom": "Mme A", "email": "a288@x.test"})
        assert r.status_code == 201, r.text
        assert r.json()["enseignant"]["appartenances"] == [{"structure": STRUCTURE_PAR_DEFAUT, "role": "professeur"}]

    def test_nouveau_professeur_dans_deux_associations(self, client, admin):
        _creer_association(client, admin)
        r = client.post("/admin/enseignants", headers=admin,
                        json={"nom": "M. B", "email": "b288@x.test", "structures": ["asso-b", STRUCTURE_PAR_DEFAUT]})
        assert r.status_code == 201, r.text
        assert {a["structure"] for a in r.json()["enseignant"]["appartenances"]} == {"asso-b", STRUCTURE_PAR_DEFAUT}

    def test_association_inconnue_ou_liste_vide_refusees(self, client, admin):
        for structures in (["inconnue"], []):
            r = client.post("/admin/enseignants", headers=admin, json={"nom": "C", "email": "c288@x.test", "structures": structures})
            assert r.status_code == 422, r.text

    def test_retirer_une_association_ou_il_a_des_classes_actives_refuse(self, client, admin, session):
        _creer_association(client, admin)
        r = _rattacher(client, admin, session, DEMO, ["asso-b"])
        assert r.status_code == 422 and "classes ou des groupes actifs" in r.json()["detail"]
        r = _rattacher(client, admin, session, DEMO, [STRUCTURE_PAR_DEFAUT, "asso-b"])
        assert r.status_code == 200, r.text
        assert {a["structure"] for a in r.json()["appartenances"]} == {STRUCTURE_PAR_DEFAUT, "asso-b"}


class TestCreationDesClasses:
    def test_professeur_d_une_seule_association_n_a_rien_a_choisir(self, client):
        prof = connecter_enseignant(client)
        r = client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde"})
        assert r.status_code == 201, r.text
        assert r.json()["structure_code"] == STRUCTURE_PAR_DEFAUT

    def test_professeur_de_deux_associations_doit_choisir(self, client, admin, session):
        _creer_association(client, admin)
        assert _rattacher(client, admin, session, DEMO, [STRUCTURE_PAR_DEFAUT, "asso-b"]).status_code == 200
        prof = connecter_enseignant(client)
        r = client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde"})
        assert r.status_code == 422 and "plusieurs associations" in r.json()["detail"]
        r = client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde", "structure": "asso-b"})
        assert r.status_code == 201 and r.json()["structure_code"] == "asso-b"
        assert "asso-b" in {c["structure_code"] for c in client.get("/enseignants/classes", headers=prof).json()}

    def test_association_dont_il_n_est_pas_membre_refusee(self, client, admin):
        _creer_association(client, admin)
        prof = connecter_enseignant(client)
        r = client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde", "structure": "asso-b"})
        assert r.status_code == 403
        assert client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde", "structure": "inconnue"}).status_code == 422

    def test_association_desactivee_refusee(self, client, admin, session):
        _creer_association(client, admin)
        assert _rattacher(client, admin, session, DEMO, [STRUCTURE_PAR_DEFAUT, "asso-b"]).status_code == 200
        client.patch("/admin/structures/asso-b", headers=admin, json={"active": False})
        prof = connecter_enseignant(client)
        r = client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde", "structure": "asso-b"})
        assert r.status_code == 403 and "désactivée" in r.json()["detail"]

    def test_l_administrateur_cree_une_classe_dans_l_association_du_professeur(self, client, admin, session):
        _creer_association(client, admin)
        assert _rattacher(client, admin, session, DEMO, [STRUCTURE_PAR_DEFAUT, "asso-b"]).status_code == 200
        r = client.post("/admin/classes", headers=admin,
                        json={"niveau": "1re", "enseignant_id": _id(session, DEMO), "structure": "asso-b"})
        assert r.status_code == 201, r.text
        assert session.get(models.Classe, r.json()["id"]).structure_code == "asso-b"

    def test_groupe_d_anglais_dans_une_association_choisie(self, client, admin, session):
        _creer_association(client, admin)
        assert _rattacher(client, admin, session, ANGLAIS, [STRUCTURE_PAR_DEFAUT, "asso-b"]).status_code == 200
        prof = connecter_enseignant(client, ANGLAIS, MDP)
        assert client.post("/anglais/groupes", headers=prof, json={"nom": "4e Z", "niveau": "4e"}).status_code == 422
        r = client.post("/anglais/groupes", headers=prof, json={"nom": "4e Z", "niveau": "4e", "structure": "asso-b"})
        assert r.status_code == 201, r.text
        groupe = session.scalar(select(models.GroupeAnglais).where(models.GroupeAnglais.nom == "4e Z"))
        assert groupe.structure_code == "asso-b"


class TestFiltresDeL_administration:
    @pytest.fixture
    def classe_b(self, client, admin, session):
        """Une classe de l'enseignant de démo dans l'association B, avec deux élèves et un enfant de famille."""
        _creer_association(client, admin)
        assert _rattacher(client, admin, session, DEMO, [STRUCTURE_PAR_DEFAUT, "asso-b"]).status_code == 200
        prof = connecter_enseignant(client)
        classe = client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde", "structure": "asso-b"}).json()
        client.post(f"/enseignants/classes/{classe['id']}/eleves", headers=prof, json={"prenoms": ["Bastien", "Bérénice"]})
        famille = client.post("/admin/familles", headers=admin,
                              json={"email": "famille-b@x.test", "enfants": [{"prenom": "Basile", "niveau": "2nde"}]}).json()
        enfant = famille["cartes"][0]["id"]
        assert client.post(f"/admin/classes/{classe['id']}/enfants", headers=admin, json={"enfant_ids": [enfant]}).status_code == 200
        return classe

    def test_classes_et_eleves(self, client, admin, classe_b):
        classes = client.get("/admin/classes", headers=admin, params={"structure": "asso-b"}).json()
        assert [c["code"] for c in classes] == [classe_b["code"]] and classes[0]["structure_code"] == "asso-b"
        toutes = client.get("/admin/classes", headers=admin).json()
        assert len(toutes) > 1
        eleves = client.get("/admin/eleves", headers=admin, params={"structure": "asso-b"}).json()["elements"]
        assert {e["prenom"] for e in eleves} == {"Bastien", "Bérénice", "Basile"}

    def test_repertoire_des_eleves(self, client, admin, classe_b):
        """Issue #315 : « Tous les élèves » (enfants des familles) filtré par association, comme les autres listes."""
        client.post("/admin/familles", headers=admin, json={"email": "famille-c@x.test", "enfants": [{"prenom": "Capucine", "niveau": "6e"}]})
        prenoms = lambda params: {e["prenom"] for e in client.get("/admin/repertoire", headers=admin, params=params).json()["elements"]}  # noqa: E731
        assert {"Basile", "Capucine"} <= prenoms({})
        assert prenoms({"structure": "asso-b"}) == {"Basile"}  # Capucine n'est inscrite nulle part
        assert not prenoms({"structure": STRUCTURE_PAR_DEFAUT}) & {"Basile", "Capucine"}
        assert client.get("/admin/repertoire", headers=admin, params={"structure": "inconnue"}).status_code == 422

    def test_equipe(self, client, admin, classe_b):
        equipe = client.get("/admin/enseignants", headers=admin, params={"structure": "asso-b"}).json()
        assert [e["email"] for e in equipe] == [DEMO]

    def test_familles_et_enfants(self, client, admin, classe_b):
        familles = client.get("/admin/parents", headers=admin, params={"structure": "asso-b"}).json()["elements"]
        assert [f["email"] for f in familles] == ["famille-b@x.test"]
        enfants = client.get("/admin/enfants", headers=admin, params={"structure": "asso-b"}).json()
        assert [e["prenom"] for e in enfants] == ["Basile"]
        # Une famille sans aucune inscription ne relève encore d'aucune association (ARCH-10 ter).
        client.post("/admin/familles", headers=admin, json={"email": "seule@x.test", "enfants": [{"prenom": "Solal", "niveau": "4e"}]})
        emails = {f["email"] for f in client.get("/admin/parents", headers=admin, params={"structure": "asso-b"}).json()["elements"]}
        assert "seule@x.test" not in emails
        assert "seule@x.test" in {f["email"] for f in client.get("/admin/parents", headers=admin, params={"q": "seule"}).json()["elements"]}

    def test_groupes_d_anglais(self, client, admin, classe_b):
        prof = connecter_enseignant(client, ANGLAIS, MDP)  # une seule association : celle de départ
        assert client.post("/anglais/groupes", headers=prof, json={"nom": "4e Y", "niveau": "4e"}).status_code == 201
        assert client.get("/admin/anglais/groupes", headers=admin, params={"structure": "asso-b"}).json() == []
        groupes = client.get("/admin/anglais/groupes", headers=admin, params={"structure": STRUCTURE_PAR_DEFAUT}).json()
        assert [(g["nom"], g["structure_code"]) for g in groupes] == [("4e Y", STRUCTURE_PAR_DEFAUT)]

    @pytest.mark.parametrize("route", ["/admin/classes", "/admin/eleves", "/admin/enseignants", "/admin/parents",
                                       "/admin/enfants", "/admin/anglais/groupes"])
    def test_association_inconnue_refusee(self, client, admin, route):
        assert client.get(route, headers=admin, params={"structure": "inconnue"}).status_code == 422
