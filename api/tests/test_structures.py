# Issue #288 — Plusieurs associations sur une même plateforme (Claude)
"""Modèle des associations (PR 1 de #288) : tables, valeurs par défaut, contraintes et migration de l'existant.

Aucun comportement ne change encore : le filtrage par association des routes vient dans les PR suivantes.
"""

import pytest
from alembic import command
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.db import models
from app.db.session import creer_moteur
from app.referentiel import STRUCTURE_PAR_DEFAUT, RoleStructure
from tests.conftest import config_alembic


def _prof(session, email: str) -> models.Enseignant:
    prof = models.Enseignant(nom="Prof", email=email, mot_de_passe_hash="h")
    session.add(prof)
    session.flush()
    return prof


def test_association_de_depart_creee_par_la_migration(session):
    depart = session.get(models.Structure, STRUCTURE_PAR_DEFAUT)
    assert depart is not None and depart.active and depart.nom == "Association principale"


def test_classes_et_groupes_rangés_par_defaut_dans_l_association_de_depart(session):
    prof = _prof(session, "p1@x.test")
    classe = models.Classe(code="2NDE-S1", niveau="2nde", enseignant=prof)
    groupe = models.GroupeAnglais(nom="G1", niveau="4e", enseignant=prof)
    session.add_all([classe, groupe])
    session.flush()
    assert classe.structure_code == groupe.structure_code == STRUCTURE_PAR_DEFAUT


def test_un_professeur_appartient_a_plusieurs_associations_avec_plusieurs_roles(session):
    session.add(models.Structure(code="asso-b", nom="Association B"))
    prof = _prof(session, "p2@x.test")  # déjà professeur de l'association de départ
    prof.appartenances += [
        models.MembreStructure(structure_code="asso-b", role=RoleStructure.PROFESSEUR.value),
        models.MembreStructure(structure_code="asso-b", role=RoleStructure.GESTIONNAIRE.value),
    ]
    session.flush()
    session.expire(prof)
    assert sorted((m.structure_code, m.role) for m in prof.appartenances) == [
        ("asso-b", "gestionnaire"), ("asso-b", "professeur"), (STRUCTURE_PAR_DEFAUT, "professeur"),
    ]


def test_nouveau_compte_rattache_a_l_association_de_depart(session):
    prof = _prof(session, "p0@x.test")
    assert [(m.structure_code, m.role) for m in prof.appartenances] == [(STRUCTURE_PAR_DEFAUT, "professeur")]


def test_meme_role_deux_fois_dans_la_meme_association_refuse(session):
    prof = _prof(session, "p3@x.test")
    session.add_all([
        models.MembreStructure(enseignant=prof, structure_code=STRUCTURE_PAR_DEFAUT, role="admin"),
        models.MembreStructure(enseignant=prof, structure_code=STRUCTURE_PAR_DEFAUT, role="admin"),
    ])
    with pytest.raises(IntegrityError):
        session.flush()


def test_role_inconnu_refuse(session):
    prof = _prof(session, "p4@x.test")
    session.add(models.MembreStructure(enseignant=prof, structure_code=STRUCTURE_PAR_DEFAUT, role="super"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_association_inconnue_refusee(session):
    prof = _prof(session, "p5@x.test")
    session.add(models.Classe(code="2NDE-S5", niveau="2nde", enseignant=prof, structure_code="inconnue"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_association_avec_des_classes_non_supprimable(session):
    session.add(models.Structure(code="asso-c", nom="Association C"))
    prof = _prof(session, "p6@x.test")
    session.add(models.Classe(code="2NDE-S6", niveau="2nde", enseignant=prof, structure_code="asso-c"))
    session.flush()
    session.delete(session.get(models.Structure, "asso-c"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_supprimer_un_professeur_retire_ses_appartenances(session):
    prof = _prof(session, "p7@x.test")
    assert prof.appartenances
    session.delete(prof)
    session.flush()
    assert session.scalars(select(models.MembreStructure).where(models.MembreStructure.enseignant_id == prof.id)).all() == []


def test_0050_range_l_existant_dans_l_association_de_depart(db_url):
    config = config_alembic(db_url)
    command.downgrade(config, "0049")
    moteur = creer_moteur(db_url)
    with moteur.begin() as c:
        for email, role in (("m50@x.test", "enseignant"), ("a50@x.test", "admin")):
            c.exec_driver_sql(
                "insert into enseignant (nom, email, mot_de_passe_hash, role, enseigne_maths, enseigne_anglais, actif, "
                "mdp_provisoire, referent_anglais) values ('E', ?, 'h', ?, 1, 1, 1, 0, 0)", (email, role))
        prof = c.exec_driver_sql("select id from enseignant where email = 'm50@x.test'").scalar()
        c.exec_driver_sql("insert into classe (code, niveau, parcours, enseignant_id) values ('2NDE-M50', '2nde', 'tronc-commun', ?)", (prof,))
        c.exec_driver_sql("insert into groupe_anglais (nom, niveau, enseignant_id) values ('G50', '4e', ?)", (prof,))
        nb_equipe = c.exec_driver_sql("select count(*) from enseignant").scalar()
    moteur.dispose()

    command.upgrade(config, "head")
    moteur = creer_moteur(db_url)
    with moteur.connect() as c:
        assert c.exec_driver_sql("select structure_code from classe where code = '2NDE-M50'").scalar() == STRUCTURE_PAR_DEFAUT
        assert c.exec_driver_sql("select structure_code from groupe_anglais where nom = 'G50'").scalar() == STRUCTURE_PAR_DEFAUT
        membres = c.exec_driver_sql("select structure_code, role from membre_structure").all()
        assert len(membres) == nb_equipe and set(membres) == {(STRUCTURE_PAR_DEFAUT, "professeur")}
    moteur.dispose()

    command.downgrade(config, "0049")
    command.upgrade(config, "head")
