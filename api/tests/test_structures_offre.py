# Issue #296 — Matières et niveaux proposés par chaque structure (Claude)
"""Chaque structure propose des domaines et des niveaux ; une classe ou un groupe d'anglais ne s'y crée que dans
ceux-là. L'association de départ propose tout (migration 0051)."""

import pytest
from alembic import command
from sqlalchemy import select

from app.db import models
from app.db.session import creer_moteur
from app.permissions import DOMAINES
from app.referentiel import STRUCTURE_PAR_DEFAUT
from tests.conftest import config_alembic, connecter_admin, connecter_enseignant
from tests.test_structures_routes import DEMO, _rattacher

ANGLAIS = "anglais@pkp.test"
COLLEGE = [{"domaine": "maths-college", "niveau": n} for n in ("6e", "5e", "4e", "3e")] + [
    {"domaine": "anglais-college", "niveau": "4e"}
]


@pytest.fixture
def admin(client):
    return connecter_admin(client)


def _college(client, admin, offre=COLLEGE):
    return client.post("/admin/structures", headers=admin, json={"code": "college-x", "nom": "Collège X", "offre": offre})


def _offre(vue):
    return {(o["domaine"], o["niveau"]) for o in vue["offre"]}


def test_l_association_de_depart_propose_tous_les_niveaux_de_tous_les_domaines(client, admin):
    (depart,) = [s for s in client.get("/admin/structures", headers=admin).json() if s["type"] != "online"]
    assert _offre(depart) == {(d.code, n) for d in DOMAINES for n in d.niveaux}
    # Effectifs par niveau : la démonstration a des classes de maths en seconde.
    assert any(o["nb"] > 0 for o in depart["offre"] if o["domaine"] == "maths-lycee")


def test_creation_avec_ses_matieres_et_niveaux(client, admin):
    r = _college(client, admin)
    assert r.status_code == 201, r.text
    assert _offre(r.json()) == {(o["domaine"], o["niveau"]) for o in COLLEGE}
    assert all(o["nb"] == 0 for o in r.json()["offre"])


@pytest.mark.parametrize("offre, attendu", [
    ([], None),  # au moins un niveau (validation du schéma)
    ([{"domaine": "physique-lycee", "niveau": "2nde"}], "Domaine inconnu"),
    ([{"domaine": "maths-college", "niveau": "2nde"}], "absent de Maths collège"),
])
def test_offre_vide_ou_invalide_refusee(client, admin, offre, attendu):
    r = _college(client, admin, offre)
    assert r.status_code == 422
    if attendu:
        assert attendu in r.json()["detail"]


def test_classe_refusee_hors_de_l_offre_de_sa_structure(client, admin, session):
    assert _college(client, admin).status_code == 201
    assert _rattacher(client, admin, session, DEMO, [STRUCTURE_PAR_DEFAUT, "college-x"]).status_code == 200
    prof = connecter_enseignant(client)
    r = client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde", "structure": "college-x"})
    assert r.status_code == 403 and "ne propose pas Maths lycée en 2nde" in r.json()["detail"]
    # Dans l'association de départ, qui propose tout, rien ne change.
    assert client.post("/enseignants/classes", headers=prof, json={"niveau": "2nde", "structure": STRUCTURE_PAR_DEFAUT}).status_code == 201


def test_groupe_d_anglais_refuse_hors_de_l_offre(client, admin, session):
    assert _college(client, admin).status_code == 201
    assert _rattacher(client, admin, session, ANGLAIS, [STRUCTURE_PAR_DEFAUT, "college-x"]).status_code == 200
    prof = connecter_enseignant(client, ANGLAIS)
    r = client.post("/anglais/groupes", headers=prof, json={"nom": "6e A", "niveau": "6e", "structure": "college-x"})
    assert r.status_code == 403 and "ne propose pas Anglais collège en 6e" in r.json()["detail"]
    r = client.post("/anglais/groupes", headers=prof, json={"nom": "4e A", "niveau": "4e", "structure": "college-x"})
    assert r.status_code == 201, r.text


def test_modifier_l_offre_sans_retirer_un_niveau_occupe(client, admin, session):
    assert _college(client, admin).status_code == 201
    assert _rattacher(client, admin, session, ANGLAIS, [STRUCTURE_PAR_DEFAUT, "college-x"]).status_code == 200
    prof = connecter_enseignant(client, ANGLAIS)
    assert client.post("/anglais/groupes", headers=prof, json={"nom": "4e A", "niveau": "4e", "structure": "college-x"}).status_code == 201

    sans_anglais = COLLEGE[:-1]
    r = client.patch("/admin/structures/college-x", headers=admin, json={"offre": sans_anglais})
    assert r.status_code == 422 and "Anglais collège 4e" in r.json()["detail"]

    plus_francais = COLLEGE + [{"domaine": "francais-college", "niveau": "6e"}]
    r = client.patch("/admin/structures/college-x", headers=admin, json={"offre": plus_francais})
    assert r.status_code == 200, r.text
    assert ("francais-college", "6e") in _offre(r.json())
    assert next(o for o in r.json()["offre"] if o["domaine"] == "anglais-college")["nb"] == 1
    entree = session.scalars(select(models.JournalAdmin).where(models.JournalAdmin.objet == "structure")
                             .order_by(models.JournalAdmin.id.desc())).first()
    assert "francais-college 6e" in str(entree.apres)


def test_0051_donne_toute_l_offre_aux_structures_existantes(db_url):
    config = config_alembic(db_url)
    command.downgrade(config, "0050")
    with creer_moteur(db_url).begin() as c:
        c.exec_driver_sql("insert into structure (code, nom, active) values ('asso-z', 'Z', 1)")
    command.upgrade(config, "0051")
    with creer_moteur(db_url).begin() as c:
        lignes = c.exec_driver_sql("select structure_code, domaine_code, niveau from structure_offre").all()
    attendu = {(d.code, n) for d in DOMAINES for n in d.niveaux}
    for code in (STRUCTURE_PAR_DEFAUT, "asso-z"):
        assert {(d, n) for s, d, n in lignes if s == code} == attendu
