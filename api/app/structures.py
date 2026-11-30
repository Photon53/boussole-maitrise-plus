"""Associations (#288) : à quelles associations appartient un membre de l'équipe, et ce qu'il peut y voir.

Règles (ARCH-9, ARCH-9 ter) :
- le super administrateur (`Role.ADMIN`) voit toutes les associations : son périmètre est « tout » (`None`) ;
- tout autre membre de l'équipe ne voit que les associations dont il est membre, quel que soit son rôle ;
- une classe ou un groupe se crée dans une association dont le professeur est membre comme « professeur ». S'il
  n'en a qu'une, elle est prise d'office ; s'il en a plusieurs, l'association doit être choisie.

La banque de contenus, les domaines et les validateurs restent communs : ce module ne filtre que les comptes,
les classes, les groupes, les élèves et les familles.
"""
# Issue #288 — Plusieurs associations sur une même plateforme (Claude)

from collections.abc import Iterable

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import models
from app.referentiel import Role, RoleStructure

PROFESSEUR = RoleStructure.PROFESSEUR.value


def codes_de(enseignant: models.Enseignant, role: str | None = None) -> set[str]:
    """Associations dont il est membre (avec ce rôle, si précisé)."""
    return {m.structure_code for m in enseignant.appartenances if role is None or m.role == role}


def perimetre(enseignant: models.Enseignant) -> set[str] | None:
    """Associations visibles : `None` pour le super administrateur (toutes), sinon celles dont il est membre."""
    return None if enseignant.role == Role.ADMIN else codes_de(enseignant)


def verifier_existante(session: Session, code: str) -> models.Structure:
    structure = session.get(models.Structure, code)
    if structure is None:
        raise HTTPException(422, f"Association inconnue : {code}.")
    return structure


def association_de_creation(session: Session, enseignant: models.Enseignant, demandee: str | None) -> str:
    """Association d'une nouvelle classe ou d'un nouveau groupe de ce professeur.

    Demandée : il doit en être membre comme professeur (403 sinon). Non demandée : son unique association ; s'il en a
    plusieurs, 422 (« choisissez ») ; s'il n'en a aucune, 403.
    """
    siennes = codes_de(enseignant, PROFESSEUR)
    if demandee is not None:
        structure = verifier_existante(session, demandee)
        if demandee not in siennes:
            raise HTTPException(
                status.HTTP_403_FORBIDDEN, f"{enseignant.nom} n'est pas professeur de l'association « {structure.nom} »."
            )
        if not structure.active:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"L'association « {structure.nom} » est désactivée.")
        return demandee
    if len(siennes) == 1:
        return association_de_creation(session, enseignant, next(iter(siennes)))
    if not siennes:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"{enseignant.nom} n'appartient à aucune association : rattachez-le dans « Équipe ».",
        )
    raise HTTPException(422, "Ce professeur appartient à plusieurs associations : choisissez celle de la classe.")


def rattacher(
    session: Session, enseignant: models.Enseignant, codes: Iterable[str], par: models.Enseignant | None
) -> None:
    """Fixe les associations où il est professeur ; ses rôles d'administrateur ou de gestionnaire restent inchangés.

    Au moins une association ; une association retirée ne doit plus porter de classe ou de groupe actif de lui.
    """
    voulues = set(codes)
    if not voulues:
        raise HTTPException(422, "Rattachez le professeur à au moins une association.")
    for code in voulues:
        verifier_existante(session, code)
    actuelles = {m.structure_code: m for m in enseignant.appartenances if m.role == PROFESSEUR}
    for code, membre in actuelles.items():
        if code in voulues:
            continue
        occupees = [c.code for c in enseignant.classes if c.structure_code == code and c.archivee_le is None] + [
            g.nom for g in enseignant.groupes_anglais if g.structure_code == code and g.archivee_le is None
        ]
        if occupees:
            raise HTTPException(
                422,
                f"{enseignant.nom} a encore des classes ou des groupes actifs dans « {code} » ({', '.join(occupees)}) : "
                "transférez-les ou archivez-les d'abord.",
            )
        enseignant.appartenances.remove(membre)
    for code in sorted(voulues - actuelles.keys()):
        enseignant.appartenances.append(models.MembreStructure(structure_code=code, role=PROFESSEUR, accorde_par_id=par.id if par else None))


def toutes(session: Session) -> list[models.Structure]:
    return list(session.scalars(select(models.Structure).order_by(models.Structure.nom)))
