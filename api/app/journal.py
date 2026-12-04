"""Journal des actions d'administration (EA2.3) : qui, quoi, sur quel objet, avant et après.

L'entrée est ajoutée à la session de l'action : elle est enregistrée dans la même transaction,
ou pas du tout si l'action échoue.
"""

from datetime import date, datetime
from enum import Enum

from sqlalchemy.orm import Session

from app.db import models
from app.referentiel import Role


def instantane(objet, champs: tuple[str, ...]) -> dict:
    """Valeurs JSON des champs d'un objet (dates en ISO, énumérations par leur valeur)."""

    def json(v):
        if isinstance(v, Enum):
            return v.value
        if isinstance(v, (date, datetime)):
            return v.isoformat()
        return v

    return {c: json(getattr(objet, c)) for c in champs}


def noter(
    session: Session,
    admin: models.Enseignant,
    action: str,
    objet: str,
    objet_id: int | None = None,
    avant: dict | None = None,
    apres: dict | None = None,
    structure: str | None = None,
) -> None:
    session.add(models.JournalAdmin(
        admin_id=admin.id, action=action, objet=objet, objet_id=objet_id, avant=avant, apres=apres,
        structure_code=structure or _structure_de(session, admin, objet, objet_id, avant, apres),
    ))


def _structure_de(session: Session, admin: models.Enseignant, objet: str, objet_id: int | None, avant, apres) -> str | None:
    """Issue #288 : association concernée par l'action, déduite de son objet (classe, élève, groupe) ; sinon, pour un
    administrateur d'association ou un gestionnaire, sa seule association. Inconnue : rien (journal du super
    administrateur seulement)."""
    if objet == "structure":
        return (apres or avant or {}).get("code")
    if association := (apres or avant or {}).get("association"):  # rôle nommé ou retiré dans une association
        return association
    if objet_id is not None:
        if objet == "classe" and (c := session.get(models.Classe, objet_id)):
            return c.structure_code
        if objet == "eleve" and (e := session.get(models.Eleve, objet_id)):
            return e.classe.structure_code
        if objet == "groupe_anglais" and (g := session.get(models.GroupeAnglais, objet_id)):
            return g.structure_code
        if objet == "eleve_anglais" and (ea := session.get(models.EleveAnglais, objet_id)):
            return ea.groupe.structure_code
    if admin.role != Role.ADMIN:
        from app.structures import ROLES_GESTION, codes_actifs

        siennes = codes_actifs(admin, ROLES_GESTION)
        if len(siennes) == 1:
            return next(iter(siennes))
    return None
