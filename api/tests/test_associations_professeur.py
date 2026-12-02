# Issue #303 — Choisir l'association à la création d'une classe ou d'un groupe (Claude)
"""`GET /enseignants/associations` : associations actives où le professeur l'est, avec leurs matières et niveaux."""

from app.referentiel import STRUCTURE_PAR_DEFAUT
from tests.conftest import connecter_admin, connecter_enseignant
from tests.test_structures_routes import DEMO, _rattacher

COLLEGE = [{"domaine": "maths-college", "niveau": "6e"}]


def test_le_professeur_voit_ses_associations_actives_et_leur_offre(client, session):
    admin = connecter_admin(client)
    for code, nom in (("college-x", "Collège X"), ("asso-y", "Association Y")):
        r = client.post("/admin/structures", headers=admin, json={"code": code, "nom": nom, "offre": COLLEGE})
        assert r.status_code == 201, r.text
    assert _rattacher(client, admin, session, DEMO, [STRUCTURE_PAR_DEFAUT, "college-x", "asso-y"]).status_code == 200
    assert client.patch("/admin/structures/asso-y", headers=admin, json={"active": False}).status_code == 200

    prof = connecter_enseignant(client)
    r = client.get("/enseignants/associations", headers=prof)
    assert r.status_code == 200, r.text
    vues = {a["code"]: a for a in r.json()}
    assert set(vues) == {STRUCTURE_PAR_DEFAUT, "college-x"}  # l'association désactivée n'est pas proposée
    assert vues["college-x"] == {"code": "college-x", "nom": "Collège X", "offre": COLLEGE}
    assert {"domaine": "maths-lycee", "niveau": "2nde"} in vues[STRUCTURE_PAR_DEFAUT]["offre"]


def test_sans_connexion_refuse(client):
    assert client.get("/enseignants/associations").status_code == 401
