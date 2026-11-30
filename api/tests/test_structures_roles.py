# Issue #288 — Plusieurs associations sur une même plateforme (Claude)
"""PR 3 de #288 : administrateur d'association et gestionnaire, isolation entre associations.

Deux associations : celle de départ (démo : classes, élèves, une famille) et « asso-b » (un professeur, une classe,
une famille). L'administrateur et le gestionnaire de B ne voient ni ne modifient rien de l'association de départ,
même par un appel direct ; tout ce qui n'est pas ouvert explicitement reste au super administrateur.
"""

import pytest
from sqlalchemy import select

from app.db import models
from app.referentiel import STRUCTURE_PAR_DEFAUT
from app.security import hacher_mot_de_passe
from tests.conftest import connecter_admin, connecter_enseignant, offre_complete

MDP = "mot-de-passe-288"


def _compte(client, admin, session, email, structures, role=None):
    """Membre de l'équipe créé par le super administrateur, mot de passe définitif, rôle d'association facultatif."""
    r = client.post("/admin/enseignants", headers=admin, json={"nom": email.split("@")[0], "email": email, "structures": structures})
    assert r.status_code == 201, r.text
    ident = r.json()["enseignant"]["id"]
    compte = session.get(models.Enseignant, ident)
    compte.mot_de_passe_hash, compte.mdp_provisoire = hacher_mot_de_passe(MDP), False
    session.commit()
    if role:
        r = client.post(f"/admin/structures/{structures[0]}/roles", headers=admin, json={"enseignant_id": ident, "role": role})
        assert r.status_code == 200, r.text
    return ident


def _famille_inscrite(client, admin, email, prenom, classe_id):
    famille = client.post("/admin/familles", headers=admin, json={"email": email, "enfants": [{"prenom": prenom, "niveau": "2nde"}]})
    assert famille.status_code == 201, famille.text
    enfant = famille.json()["cartes"][0]["id"]
    r = client.post(f"/admin/classes/{classe_id}/enfants", headers=admin, json={"enfant_ids": [enfant]})
    assert r.status_code == 200, r.text
    return famille.json()["parent_id"], enfant


@pytest.fixture
def monde(client, session):
    """Les deux associations, leurs classes et familles, l'administrateur et le gestionnaire de B."""
    sup = connecter_admin(client)
    assert client.post("/admin/structures", headers=sup, json={"code": "asso-b", "nom": "Association B", "offre": offre_complete()}).status_code == 201
    prof_b = _compte(client, sup, session, "prof-b@x.test", ["asso-b"])
    classe_b = client.post("/admin/classes", headers=sup, json={"niveau": "2nde", "enseignant_id": prof_b, "structure": "asso-b"})
    assert classe_b.status_code == 201, classe_b.text
    parent_b, enfant_b = _famille_inscrite(client, sup, "famille-b@x.test", "Bérénice", classe_b.json()["id"])
    demo = connecter_enseignant(client)
    classe_a = next(c for c in client.get("/enseignants/classes", headers=demo).json() if c["niveau"] == "2nde")
    parent_a, enfant_a = _famille_inscrite(client, sup, "famille-a@x.test", "Amandine", classe_a["id"])
    eleve_a = session.scalar(select(models.Eleve).where(models.Eleve.classe_id == classe_a["id"], models.Eleve.enfant_id.is_(None)))
    _compte(client, sup, session, "admin-b@x.test", ["asso-b"], role="admin")
    _compte(client, sup, session, "gestion-b@x.test", ["asso-b"], role="gestionnaire")
    return {
        "sup": sup, "prof_b": prof_b, "classe_b": classe_b.json()["id"], "parent_b": parent_b, "enfant_b": enfant_b,
        "classe_a": classe_a["id"], "parent_a": parent_a, "enfant_a": enfant_a, "eleve_a": eleve_a.id,
        "admin_b": connecter_admin(client, "admin-b@x.test", MDP),
        "gestion_b": connecter_admin(client, "gestion-b@x.test", MDP),
    }


class TestConnexion:
    def test_permissions_exposees(self, client, monde):
        assert {"association.gerer", "association.eleves"} <= set(client.get("/admin/moi", headers=monde["admin_b"]).json()["permissions"])
        gestion = set(client.get("/admin/moi", headers=monde["gestion_b"]).json()["permissions"])
        assert "association.eleves" in gestion and "association.gerer" not in gestion and "comptes.gerer" not in gestion

    def test_un_professeur_sans_role_reste_dehors(self, client, monde):
        r = client.post("/admin/connexion", json={"email": "prof-b@x.test", "mot_de_passe": MDP})
        assert r.status_code == 403

    def test_association_desactivee_ferme_l_acces(self, client, monde):
        client.patch("/admin/structures/asso-b", headers=monde["sup"], json={"active": False})
        assert client.get("/admin/classes", headers=monde["admin_b"]).status_code == 403
        assert client.post("/admin/connexion", json={"email": "admin-b@x.test", "mot_de_passe": MDP}).status_code == 403

    def test_role_retire_effet_immediat(self, client, session, monde):
        ident = session.scalar(select(models.Enseignant.id).where(models.Enseignant.email == "gestion-b@x.test"))
        assert client.delete(f"/admin/structures/asso-b/roles/{ident}/gestionnaire", headers=monde["sup"]).status_code == 200
        assert client.get("/admin/classes", headers=monde["gestion_b"]).status_code == 403

    def test_nommer_hors_de_l_association_refuse(self, client, session, monde):
        demo = session.scalar(select(models.Enseignant.id).where(models.Enseignant.email == "demo@pkp.test"))
        r = client.post("/admin/structures/asso-b/roles", headers=monde["sup"], json={"enseignant_id": demo, "role": "admin"})
        assert r.status_code == 422
        r = client.post("/admin/structures/asso-b/roles", headers=monde["admin_b"], json={"enseignant_id": demo, "role": "admin"})
        assert r.status_code == 403


@pytest.mark.parametrize("qui", ["admin_b", "gestion_b"])
class TestIsolation:
    def test_listes_limitees_a_l_association(self, client, monde, qui):
        h = monde[qui]
        assert [s["code"] for s in client.get("/admin/structures", headers=h).json()] == ["asso-b"]
        assert [c["id"] for c in client.get("/admin/classes", headers=h).json()] == [monde["classe_b"]]
        assert {e["prenom"] for e in client.get("/admin/eleves", headers=h).json()["elements"]} == {"Bérénice"}
        assert [p["id"] for p in client.get("/admin/parents", headers=h).json()["elements"]] == [monde["parent_b"]]
        assert [e["id"] for e in client.get("/admin/enfants", headers=h).json()] == [monde["enfant_b"]]
        assert client.get("/admin/anglais/groupes", headers=h).json() == []

    def test_association_de_depart_inaccessible(self, client, monde, qui):
        h = monde[qui]
        for route in ("/admin/classes", "/admin/eleves", "/admin/parents", "/admin/enfants"):
            assert client.get(route, headers=h, params={"structure": STRUCTURE_PAR_DEFAUT}).status_code == 404, route
        assert client.get(f"/admin/classes/{monde['classe_a']}", headers=h).status_code == 404
        assert client.get(f"/admin/classes/{monde['classe_a']}/eleves", headers=h).status_code == 404
        assert client.get(f"/admin/parents/{monde['parent_a']}", headers=h).status_code == 404
        assert client.post(f"/admin/eleves/{monde['eleve_a']}/code", headers=h).status_code == 404

    def test_pas_d_inscription_d_un_enfant_d_une_autre_association(self, client, monde, qui):
        r = client.post(f"/admin/classes/{monde['classe_b']}/enfants", headers=monde[qui], json={"enfant_ids": [monde["enfant_a"]]})
        assert r.status_code == 404

    def test_cartes_limitees_a_l_association(self, client, monde, qui):
        h, carte = monde[qui], {"origine": "https://boussole.test", "nouveaux_codes": True}
        assert client.post("/admin/cartes/pdf", headers=h, json=carte | {"ids": [monde["enfant_a"]]}).status_code == 404
        assert client.post("/admin/cartes/pdf", headers=h, json=carte | {"classe_id": monde["classe_a"]}).status_code == 404
        r = client.post("/admin/cartes/pdf", headers=h, json=carte | {"ids": [monde["enfant_b"]]})
        assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"

    def test_famille_ouverte_puis_inscrite_dans_l_association(self, client, monde, qui):
        h = monde[qui]
        famille = client.post("/admin/familles", headers=h, json={"email": f"nouvelle-{qui}@x.test", "enfants": [{"prenom": "Basile", "niveau": "2nde"}]})
        assert famille.status_code == 201, famille.text
        enfant = famille.json()["cartes"][0]["id"]
        assert client.post(f"/admin/classes/{monde['classe_b']}/enfants", headers=h, json={"enfant_ids": [enfant]}).status_code == 200
        assert "Basile" in {e["prenom"] for e in client.get("/admin/enfants", headers=h).json()}

    def test_famille_d_une_autre_association_non_modifiable(self, client, monde, qui):
        r = client.post("/admin/familles", headers=monde[qui],
                        json={"email": "famille-a@x.test", "nom": "Intrus", "enfants": [{"prenom": "Iris", "niveau": "2nde"}]})
        assert r.status_code == 409

    def test_detail_d_une_famille_partagee_sans_les_enfants_de_l_autre_association(self, client, monde, qui):
        # La famille de B inscrit aussi un enfant dans l'association de départ : B ne le voit pas.
        sup = monde["sup"]
        r = client.post("/admin/familles", headers=sup, json={"email": "famille-b@x.test", "enfants": [{"prenom": "Zoé", "niveau": "2nde"}]})
        zoe = r.json()["cartes"][0]["id"]
        client.post(f"/admin/classes/{monde['classe_a']}/enfants", headers=sup, json={"enfant_ids": [zoe]})
        detail = client.get(f"/admin/parents/{monde['parent_b']}", headers=monde[qui]).json()
        assert all(not f.startswith("Zoé") for f in detail["famille"])
        assert any(f.startswith("Zoé") for f in client.get(f"/admin/parents/{monde['parent_b']}", headers=sup).json()["famille"])

    @pytest.mark.parametrize("methode,route", [
        ("get", "/admin/statistiques"), ("get", "/admin/journal"), ("get", "/admin/domaines"), ("get", "/admin/recherche?q=lina"),
        ("post", "/admin/structures"), ("get", "/admin/eleves/1/export"), ("delete", "/admin/eleves/1"),
        ("get", "/admin/classes-pilotes"), ("post", "/admin/import/professeurs"),
    ])
    def test_le_reste_de_l_administration_reste_au_super_administrateur(self, client, monde, qui, methode, route):
        r = getattr(client, methode)(route, headers=monde[qui])
        assert r.status_code == 403, (route, r.status_code)


class TestAdministrateurDAssociation:
    def test_equipe_limitee_et_reservee_a_l_administrateur(self, client, monde):
        equipe = {e["email"] for e in client.get("/admin/enseignants", headers=monde["admin_b"]).json()}
        assert equipe == {"prof-b@x.test", "admin-b@x.test", "gestion-b@x.test"}
        assert client.get("/admin/enseignants", headers=monde["gestion_b"]).status_code == 403

    def test_cree_un_professeur_dans_son_association_seulement(self, client, monde):
        h = monde["admin_b"]
        corps = {"nom": "Nouveau", "email": "nouveau-b@x.test"}
        r = client.post("/admin/enseignants", headers=h, json=corps | {"structures": ["asso-b"]})
        assert r.status_code == 201, r.text
        for refus in ({"structures": [STRUCTURE_PAR_DEFAUT]}, {}, {"structures": ["asso-b"], "role": "admin"},
                      {"structures": ["asso-b"], "habilitations": [{"role": "validateur", "domaine": "maths-lycee"}]}):
            assert client.post("/admin/enseignants", headers=h, json=corps | {"email": "x-b@x.test"} | refus).status_code == 403, refus
        assert client.post("/admin/enseignants", headers=monde["gestion_b"], json=corps | {"email": "g-b@x.test", "structures": ["asso-b"]}).status_code == 403

    def test_desactive_et_reinitialise_ses_professeurs_seulement(self, client, session, monde):
        h = monde["admin_b"]
        assert client.post(f"/admin/enseignants/{monde['prof_b']}/activation", headers=h, json={"actif": False}).status_code == 200
        assert client.post(f"/admin/enseignants/{monde['prof_b']}/reinitialiser", headers=h).status_code == 200
        demo = session.scalar(select(models.Enseignant.id).where(models.Enseignant.email == "demo@pkp.test"))
        assert client.post(f"/admin/enseignants/{demo}/activation", headers=h, json={"actif": False}).status_code == 404
        gestion = session.scalar(select(models.Enseignant.id).where(models.Enseignant.email == "gestion-b@x.test"))
        assert client.post(f"/admin/enseignants/{gestion}/reinitialiser", headers=h).status_code == 403
        assert client.post(f"/admin/enseignants/{monde['prof_b']}/activation", headers=monde["gestion_b"], json={"actif": True}).status_code == 403

    def test_professeur_partage_avec_une_autre_association_reste_au_super_administrateur(self, client, session, monde):
        partage = _compte(client, monde["sup"], session, "partage@x.test", ["asso-b", STRUCTURE_PAR_DEFAUT])
        assert client.post(f"/admin/enseignants/{partage}/activation", headers=monde["admin_b"], json={"actif": False}).status_code == 403

    def test_cree_une_classe_pour_un_professeur_de_son_association(self, client, session, monde):
        h = monde["admin_b"]
        r = client.post("/admin/classes", headers=h, json={"niveau": "1re", "enseignant_id": monde["prof_b"]})
        assert r.status_code == 201, r.text
        assert session.get(models.Classe, r.json()["id"]).structure_code == "asso-b"
        demo = session.scalar(select(models.Enseignant.id).where(models.Enseignant.email == "demo@pkp.test"))
        assert client.post("/admin/classes", headers=h, json={"niveau": "1re", "enseignant_id": demo}).status_code == 404
        assert client.post("/admin/classes", headers=monde["gestion_b"], json={"niveau": "1re", "enseignant_id": monde["prof_b"]}).status_code == 403


def test_le_super_administrateur_voit_toujours_tout(client, monde):
    sup = monde["sup"]
    assert {s["code"] for s in client.get("/admin/structures", headers=sup).json()} == {STRUCTURE_PAR_DEFAUT, "asso-b"}
    classes = {c["id"] for c in client.get("/admin/classes", headers=sup).json()}
    assert {monde["classe_a"], monde["classe_b"]} <= classes
