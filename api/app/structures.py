"""Associations (#288) : à quelles associations appartient un membre de l'équipe, et ce qu'il peut y voir.

Règles (ARCH-10, ARCH-10 ter) :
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


# --- Matières et niveaux proposés (#296) ------------------------------------------------------------------------


def _valeur(niveau) -> str:
    return getattr(niveau, "value", niveau)


def verifier_offre(session: Session, code: str, domaine: str, niveau) -> None:
    """Une classe ou un groupe ne se crée que dans un domaine et un niveau proposés par sa structure (403 sinon)."""
    niveau = _valeur(niveau)
    structure = verifier_existante(session, code)
    if not any(o.domaine_code == domaine and o.niveau == niveau for o in structure.offre):
        domaine_vu = session.get(models.DomainePedagogique, domaine)
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"« {structure.nom} » ne propose pas {domaine_vu.libelle if domaine_vu else domaine} en {niveau} : "
            "ajoutez-le dans « Associations et établissements ».",
        )


def occupation(session: Session, code: str) -> dict[tuple[str, str], int]:
    """Classes et groupes d'anglais actifs de la structure, par (domaine, niveau)."""
    compte: dict[tuple[str, str], int] = {}
    for modele in (models.Classe, models.GroupeAnglais):
        for domaine, niveau in session.execute(
            select(modele.domaine_code, modele.niveau).where(modele.structure_code == code, modele.archivee_le.is_(None))
        ):
            cle = (domaine, _valeur(niveau))
            compte[cle] = compte.get(cle, 0) + 1
    return compte


def fixer_offre(session: Session, structure: models.Structure, voulue: Iterable[tuple[str, str]]) -> None:
    """Remplace les matières et niveaux proposés. Au moins un ; chaque niveau doit exister dans son domaine ; on ne
    retire pas un niveau qui porte encore des classes ou des groupes actifs."""
    voulue = set(voulue)
    if not voulue:
        raise HTTPException(422, "Choisissez au moins une matière et un niveau.")
    domaines = {d.code: d for d in session.scalars(select(models.DomainePedagogique))}
    for domaine, niveau in sorted(voulue):
        if domaine not in domaines:
            raise HTTPException(422, f"Domaine inconnu : {domaine}.")
        if niveau not in domaines[domaine].niveaux:
            raise HTTPException(422, f"Niveau {niveau} absent de {domaines[domaine].libelle}.")
    occupees = occupation(session, structure.code)
    retires = [o for o in structure.offre if (o.domaine_code, o.niveau) not in voulue]
    bloquants = [f"{domaines[o.domaine_code].libelle} {o.niveau}" for o in retires if occupees.get((o.domaine_code, o.niveau))]
    if bloquants:
        raise HTTPException(
            422,
            f"« {structure.nom} » a encore des classes ou des groupes actifs en {', '.join(bloquants)} : "
            "archivez-les ou transférez-les d'abord.",
        )
    for o in retires:
        structure.offre.remove(o)
    actuelle = {(o.domaine_code, o.niveau) for o in structure.offre}
    for domaine, niveau in sorted(voulue - actuelle):
        structure.offre.append(models.OffreStructure(domaine_code=domaine, niveau=niveau))


def toutes(session: Session) -> list[models.Structure]:
    return list(session.scalars(select(models.Structure).order_by(models.Structure.nom)))


# --- Rôles restreints (PR 3 de #288) ---------------------------------------------------------------------------
# Administrateur d'association (`admin`) et gestionnaire n'agissent que dans leurs associations actives. Toute route
# d'administration reste réservée au super administrateur (`AdminCourant`) tant qu'elle n'est pas ouverte
# explicitement à ces rôles, avec son contrôle de périmètre (liste dans `docs/DECISIONS.md`, ARCH-10 quater).

ADMIN_ASSOCIATION = RoleStructure.ADMIN.value
GESTIONNAIRE = RoleStructure.GESTIONNAIRE.value
ROLES_GESTION = (ADMIN_ASSOCIATION, GESTIONNAIRE)


def codes_actifs(enseignant: models.Enseignant, roles: Iterable[str]) -> set[str]:
    """Associations actives où il a l'un de ces rôles."""
    roles = set(roles)
    return {m.structure_code for m in enseignant.appartenances if m.role in roles and m.structure.active}


def perimetre_gestion(enseignant: models.Enseignant, roles: Iterable[str] = ROLES_GESTION) -> set[str] | None:
    """`None` pour le super administrateur (toutes les associations), sinon celles où il gère avec ces rôles."""
    return None if enseignant.role == Role.ADMIN else codes_actifs(enseignant, roles)


def restreindre(perimetre: set[str] | None, demandee: str | None) -> set[str] | None:
    """Associations à lister : le filtre `?structure=` dans les limites du périmètre ; `None` = aucune limite.

    Une association hors du périmètre est traitée comme inexistante (404), pour ne rien révéler.
    """
    if demandee is not None:
        if perimetre is not None and demandee not in perimetre:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Association introuvable.")
        return {demandee}
    return perimetre


def enfant_dans(codes: set[str]):
    """Condition SQL : l'enfant est inscrit dans une classe ou un groupe de ces associations."""
    return models.Enfant.inscriptions.any(models.Eleve.classe.has(models.Classe.structure_code.in_(codes))) | (
        models.Enfant.inscriptions_anglais.any(models.EleveAnglais.groupe.has(models.GroupeAnglais.structure_code.in_(codes)))
    )


def parent_dans(codes: set[str]):
    """Condition SQL : la famille a un enfant inscrit dans ces associations (ARCH-10 ter)."""
    return models.Parent.enfants.any(models.Eleve.classe.has(models.Classe.structure_code.in_(codes))) | (
        models.Parent.famille.any(enfant_dans(codes))
    )


def introuvable(quoi: str) -> HTTPException:
    return HTTPException(status.HTTP_404_NOT_FOUND, f"{quoi} introuvable.")


def verifier_dans(perimetre: set[str] | None, code: str, quoi: str) -> None:
    """Objet (classe, groupe…) d'une association hors du périmètre : 404, comme s'il n'existait pas."""
    if perimetre is not None and code not in perimetre:
        raise introuvable(quoi)


def verifier_objet(session: Session, perimetre: set[str] | None, modele, ident: int, condition, quoi: str) -> None:
    """Enfant ou parent hors du périmètre (aucune inscription dans ses associations) : 404."""
    if perimetre is None:
        return
    if session.scalar(select(modele.id).where(modele.id == ident, condition(perimetre))) is None:
        raise introuvable(quoi)
