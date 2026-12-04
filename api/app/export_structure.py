"""Export des données d'une association, et simulation de sa purge (#288, RGPD-4).

Chaque association est responsable des données de ses membres (RGPD-4). Le super administrateur peut :
- **exporter** toutes ses données (portabilité, fin de convention) : équipe, classes et élèves avec leur travail,
  groupes d'anglais, familles, chacune limitée à ce qui relève de l'association ;
- **simuler** sa purge : ce qui serait supprimé et ce qui serait seulement détaché parce que partagé avec une
  autre association. Rien n'est supprimé : la purge réelle attend la décision du propriétaire sur ses règles
  (suppression irréversible de données réelles, AGENTS.md § 1).

Minimisation (RGPD-1) : un enfant n'a qu'un prénom et un identifiant ; aucun code personnel ni empreinte n'est exporté.
"""
# Issue #288 — Export et simulation de purge par association (Claude)

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import models
from app.progression import donnees_eleve
from app.structures import PROFESSEUR, parent_dans


def _iso(d: datetime | None) -> str | None:
    return d.isoformat() if d else None


def _membres(session: Session, code: str) -> list[models.Enseignant]:
    return list(session.scalars(
        select(models.Enseignant)
        .where(models.Enseignant.appartenances.any(models.MembreStructure.structure_code == code))
        .order_by(models.Enseignant.nom, models.Enseignant.id)
    ))


def _classes(session: Session, code: str) -> list[models.Classe]:
    return list(session.scalars(select(models.Classe).where(models.Classe.structure_code == code).order_by(models.Classe.code)))


def _groupes(session: Session, code: str) -> list[models.GroupeAnglais]:
    return list(session.scalars(
        select(models.GroupeAnglais).where(models.GroupeAnglais.structure_code == code).order_by(models.GroupeAnglais.nom)
    ))


def _familles(session: Session, code: str) -> list[models.Parent]:
    return list(session.scalars(select(models.Parent).where(parent_dans({code})).order_by(models.Parent.email)))


def _dans(enfant: models.Enfant, code: str) -> bool:
    return any(i.classe.structure_code == code for i in enfant.inscriptions) or any(
        i.groupe.structure_code == code for i in enfant.inscriptions_anglais
    )


def _ailleurs(enfant: models.Enfant, code: str) -> bool:
    return any(i.classe.structure_code != code for i in enfant.inscriptions) or any(
        i.groupe.structure_code != code for i in enfant.inscriptions_anglais
    )


def exporter(session: Session, structure: models.Structure) -> dict:
    """Toutes les données de l'association, en JSON ; les familles partagées n'y montrent que leurs enfants inscrits ici."""
    code = structure.code
    return {
        "exporte_le": datetime.now(UTC).isoformat(),
        "association": {"code": code, "nom": structure.nom, "active": structure.active, "cree_le": _iso(structure.cree_le)},
        "equipe": [
            {
                "nom": e.nom, "email": e.email, "actif": e.actif, "derniere_connexion": _iso(e.derniere_connexion),
                "roles": sorted(m.role for m in e.appartenances if m.structure_code == code),
            }
            for e in _membres(session, code)
        ],
        "classes": [
            {
                "code": c.code, "niveau": c.niveau.value, "parcours": c.parcours.value, "domaine": c.domaine_code,
                "professeur": c.enseignant.nom, "archivee_le": _iso(c.archivee_le),
                "eleves": [
                    {k: v for k, v in donnees_eleve(session, e).items() if k != "exporte_le"}
                    for e in sorted(c.eleves, key=lambda e: (e.prenom, e.id))
                ],
            }
            for c in _classes(session, code)
        ],
        "groupes_anglais": [
            {
                "nom": g.nom, "niveau": g.niveau, "domaine": g.domaine_code, "professeur": g.enseignant.nom,
                "archivee_le": _iso(g.archivee_le),
                "eleves": [
                    {
                        "prenom": e.prenom, "identifiant": e.identifiant, "cree_le": _iso(e.cree_le),
                        "progression": [
                            {"seance": p.code, "meilleur_score": p.meilleur_score, "total": p.total,
                             "tentatives": p.tentatives, "premier_score": p.premier_score}
                            for p in sorted(e.progression, key=lambda p: p.code)
                        ],
                    }
                    for e in sorted(g.eleves, key=lambda e: (e.prenom, e.id))
                ],
            }
            for g in _groupes(session, code)
        ],
        "familles": [
            {
                "email": p.email, "nom": p.nom, "prenom": p.prenom, "cree_le": _iso(p.cree_le),
                "derniere_connexion": _iso(p.derniere_connexion),
                "enfants": [
                    {"prenom": f.prenom, "niveau": f.niveau.value, "identifiant": f.identifiant}
                    for f in sorted(p.famille, key=lambda f: (f.prenom, f.id)) if _dans(f, code)
                ] + [
                    {"prenom": e.prenom, "classe": e.classe.code}
                    for e in sorted(p.enfants, key=lambda e: (e.prenom, e.id)) if e.classe.structure_code == code
                ],
            }
            for p in _familles(session, code)
        ],
    }


def simuler_purge(session: Session, structure: models.Structure) -> dict:
    """Ce que supprimerait la purge de l'association, et ce qu'elle ne ferait que détacher. Ne modifie rien."""
    code = structure.code
    classes, groupes, familles = _classes(session, code), _groupes(session, code), _familles(session, code)
    enfants = {f.id: f for p in familles for f in p.famille if _dans(f, code)}
    enfants.update({e.enfant.id: e.enfant for c in classes for e in c.eleves if e.enfant is not None})
    enfants.update({e.enfant.id: e.enfant for g in groupes for e in g.eleves if e.enfant is not None})
    enfants_partages = [f for f in enfants.values() if _ailleurs(f, code)]
    familles_partagees = [p for p in familles if any(_ailleurs(f, code) for f in p.famille)]
    membres = _membres(session, code)
    seulement_ici = [e for e in membres if {m.structure_code for m in e.appartenances} == {code}]
    return {
        "simulation": True,
        "association": {"code": code, "nom": structure.nom},
        "supprimes": {
            "classes": len(classes),
            "groupes_anglais": len(groupes),
            "inscriptions_eleves": sum(len(c.eleves) for c in classes) + sum(len(g.eleves) for g in groupes),
            "seances": sum(len(e.seances) for c in classes for e in c.eleves),
            "enfants_inscrits_seulement_ici": len(enfants) - len(enfants_partages),
            "familles_seulement_ici": len(familles) - len(familles_partagees),
        },
        "detaches": {
            "enfants_aussi_ailleurs": len(enfants_partages),
            "familles_aussi_ailleurs": len(familles_partagees),
            "membres_aussi_ailleurs": len(membres) - len(seulement_ici),
        },
        "a_decider": {
            "membres_seulement_ici": len(seulement_ici),
            "professeurs_seulement_ici": sum(
                1 for e in seulement_ici if any(m.role == PROFESSEUR for m in e.appartenances)
            ),
        },
        "conserve": ["journal des actions (traçabilité)", "contenus pédagogiques communs"],
    }
