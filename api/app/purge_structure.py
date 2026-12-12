"""Purge d'une association en deux temps, décision RGPD-5 (#288).

1. **Quarantaine** (super administrateur, après l'export des données) : classes et groupes archivés (plus aucune
   connexion d'élève), comptes de l'équipe qui n'appartiennent qu'à elle désactivés, enfants et familles inscrits
   seulement chez elle suspendus, association désactivée. Rien n'est supprimé ; tout se rétablit à l'identique.
2. **Suppression définitive**, au plus tôt 30 jours après la mise en quarantaine, validée par un super administrateur
   qui ressaisit le code de l'association. Enfants et familles présents dans une autre association y restent : ils
   ne perdent que leurs inscriptions ici. Les comptes de l'équipe qui n'appartenaient qu'à elle sont supprimés, sauf
   un compte de super administrateur. Le journal et les contenus communs sont conservés ; la ligne de l'association
   aussi (code et nom, aucune donnée personnelle), pour que le journal reste lisible.

Les sauvegardes contenant ces données s'effacent à leur échéance (60 jours, SEC-D4) ; une restauration doit
réappliquer la purge (`docs/rgpd/procedure-droits-violations.md`).
"""
# Issue #288 — Purge d'une association en deux temps, RGPD-5 (Claude)

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import archives, inscriptions, journal, parents
from app.db import models
from app.export_structure import _ailleurs, _classes, _dans, _familles, _groupes, _membres
from app.referentiel import Role

DELAI_JOURS = 30
# Export remis à l'association : récent, pour qu'il contienne bien ce qui sera supprimé.
EXPORT_RECENT_JOURS = 7
MOTIF = "Quarantaine de l'association (RGPD-5)"


def _aware(d: datetime) -> datetime:
    """SQLite rend les dates sans fuseau : elles sont enregistrées en UTC."""
    return d if d.tzinfo else d.replace(tzinfo=UTC)


def suppression_possible_le(structure: models.Structure) -> datetime | None:
    if structure.quarantaine_le is None or structure.purgee_le is not None:
        return None
    return _aware(structure.quarantaine_le) + timedelta(days=DELAI_JOURS)


def _confirmer(structure: models.Structure, confirmation: str) -> None:
    if confirmation.strip() != structure.code:
        raise HTTPException(422, "Saisissez le code de l'association pour confirmer.")


def _enfants_ici(session: Session, code: str) -> dict[int, models.Enfant]:
    enfants = {f.id: f for p in _familles(session, code) for f in p.famille if _dans(f, code)}
    for c in _classes(session, code):
        enfants.update({e.enfant.id: e.enfant for e in c.eleves if e.enfant is not None})
    for g in _groupes(session, code):
        enfants.update({e.enfant.id: e.enfant for e in g.eleves if e.enfant is not None})
    return enfants


def _parent_seulement_ici(parent: models.Parent, code: str) -> bool:
    return not any(_ailleurs(f, code) for f in parent.famille) and all(
        e.classe.structure_code == code for e in parent.enfants
    )


def _seulement_ici(enseignant: models.Enseignant, code: str) -> bool:
    """Compte qui n'appartient qu'à cette association : aucune autre appartenance, aucune classe ni aucun groupe
    ailleurs (désactiver un professeur bloque aussi ses élèves), et jamais un super administrateur."""
    return (
        enseignant.role != Role.ADMIN
        and {m.structure_code for m in enseignant.appartenances} == {code}
        and all(c.structure_code == code for c in enseignant.classes)
        and all(g.structure_code == code for g in enseignant.groupes_anglais)
    )


def _meme_instant(a: datetime | None, b: datetime | None) -> bool:
    """Suspension posée par la quarantaine elle-même (même horodatage), et non par un administrateur ensuite."""
    return a is not None and b is not None and abs(_aware(a) - _aware(b)) < timedelta(seconds=1)


def _export_fait(session: Session, code: str) -> bool:
    return session.scalar(
        select(models.JournalAdmin.id).where(
            models.JournalAdmin.action == "exporter", models.JournalAdmin.objet == "structure",
            models.JournalAdmin.structure_code == code,
            models.JournalAdmin.le >= datetime.now(UTC) - timedelta(days=EXPORT_RECENT_JOURS),
        ).limit(1)
    ) is not None


def mettre_en_quarantaine(session: Session, structure: models.Structure, admin: models.Enseignant, confirmation: str) -> dict:
    _confirmer(structure, confirmation)
    if structure.purgee_le is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cette association a déjà été purgée.")
    if structure.quarantaine_le is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cette association est déjà en quarantaine.")
    code = structure.code
    if not _export_fait(session, code):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Exportez d'abord les données de l'association (export de moins de {EXPORT_RECENT_JOURS} jours), "
            "pour les lui remettre (RGPD-5).",
        )
    maintenant = datetime.now(UTC)
    par = archives.par_admin(admin)
    etat: dict = {"active": structure.active, "classes": [], "groupes": [], "enseignants": [], "enfants": [], "parents": []}
    for cle, objets in (("classes", _classes(session, code)), ("groupes", _groupes(session, code))):
        for o in objets:
            if o.archivee_le is None:
                o.archivee_le, o.archivee_par, o.motif_archivage = maintenant, par, MOTIF
                etat[cle].append(o.id)
    for e in _membres(session, code):
        if _seulement_ici(e, code) and e.actif and e.id != admin.id:
            e.actif = False
            etat["enseignants"].append(e.id)
    for f in _enfants_ici(session, code).values():
        if not _ailleurs(f, code) and f.bloque_le is None:
            f.bloque_le = maintenant
            etat["enfants"].append(f.id)
    for p in _familles(session, code):
        if _parent_seulement_ici(p, code) and p.bloque_le is None:
            p.bloque_le = maintenant
            etat["parents"].append(p.id)
    structure.active = False
    structure.quarantaine_le, structure.quarantaine_par_id, structure.quarantaine_etat = maintenant, admin.id, etat
    rapport = {k: len(v) for k, v in etat.items() if k != "active"}
    journal.noter(session, admin, "mettre-en-quarantaine", "structure", None, apres={"code": code, **rapport})
    return rapport


def _debloquer(session: Session, structure: models.Structure) -> tuple[int, int]:
    """Lève les suspensions posées par la quarantaine (pas celles décidées ensuite par un administrateur)."""
    etat, compte = structure.quarantaine_etat or {}, []
    for cle, modele in (("enfants", models.Enfant), ("parents", models.Parent)):
        n = 0
        for ident in etat.get(cle, []):
            if (o := session.get(modele, ident)) is not None and _meme_instant(o.bloque_le, structure.quarantaine_le):
                o.bloque_le = None
                n += 1
        compte.append(n)
    return compte[0], compte[1]


def lever_quarantaine(session: Session, structure: models.Structure, admin: models.Enseignant, confirmation: str) -> dict:
    """Rétablit exactement ce que la quarantaine avait mis à l'écart (et seulement cela)."""
    _confirmer(structure, confirmation)
    if structure.quarantaine_le is None or structure.purgee_le is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cette association n'est pas en quarantaine.")
    etat = structure.quarantaine_etat or {}
    retablis = {"classes": 0, "groupes": 0, "enseignants": 0, "enfants": 0, "parents": 0}
    for cle, modele in (("classes", models.Classe), ("groupes", models.GroupeAnglais)):
        for ident in etat.get(cle, []):
            o = session.get(modele, ident)
            if o is not None and o.motif_archivage == MOTIF:
                o.archivee_le = o.archivee_par = o.motif_archivage = None
                retablis[cle] += 1
    for ident in etat.get("enseignants", []):
        if (e := session.get(models.Enseignant, ident)) is not None and not e.actif:
            e.actif = True
            retablis["enseignants"] += 1
    retablis["enfants"], retablis["parents"] = _debloquer(session, structure)
    structure.active = bool(etat.get("active", True))
    structure.quarantaine_le = structure.quarantaine_par_id = structure.quarantaine_etat = None
    journal.noter(session, admin, "lever-quarantaine", "structure", None, apres={"code": structure.code, **retablis})
    return retablis


def purger(
    session: Session, structure: models.Structure, admin: models.Enseignant, confirmation: str
) -> tuple[dict, list[str | None]]:
    """Suppression définitive, irréversible : au plus tôt 30 jours après la mise en quarantaine. Renvoie le rapport
    et les fichiers de ressources des comptes supprimés, à effacer une fois la transaction validée."""
    _confirmer(structure, confirmation)
    possible = suppression_possible_le(structure)
    if possible is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Mettez d'abord l'association en quarantaine (RGPD-5).")
    if datetime.now(UTC) < possible:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Quarantaine en cours : suppression possible à partir du {possible:%d/%m/%Y}.",
        )
    code = structure.code
    enfants = _enfants_ici(session, code)
    seulement_ici = [f for f in enfants.values() if not _ailleurs(f, code)]
    classes, groupes = _classes(session, code), _groupes(session, code)
    rapport = {
        "classes": len(classes), "groupes_anglais": len(groupes),
        "inscriptions": sum(len(c.eleves) for c in classes) + sum(len(g.eleves) for g in groupes),
        "enfants_supprimes": len(seulement_ici), "enfants_detaches": len(enfants) - len(seulement_ici),
        "comptes_supprimes": 0, "membres_detaches": 0, "familles_supprimees": 0,
    }
    # Pas de copie d'archive : le travail fait ici appartient à l'association et disparaît avec elle.
    for classe in classes:
        for eleve in list(classe.eleves):
            inscriptions.delier(session, eleve)
        session.delete(classe)
    for groupe in groupes:
        session.delete(groupe)
    for enfant in seulement_ici:
        session.delete(enfant)
    session.flush()
    session.expire_all()  # collections des comptes (classes, groupes) relues après les suppressions
    fichiers: list[str | None] = []
    for e in _membres(session, code):
        # Ses classes et groupes, tous ici, viennent d'être supprimés ; un super administrateur n'est jamais concerné.
        if _seulement_ici(e, code):
            fichiers += [r.fichier for r in session.scalars(select(models.Ressource).where(models.Ressource.auteur_id == e.id))]
            session.delete(e)
            rapport["comptes_supprimes"] += 1
        else:
            for m in [m for m in e.appartenances if m.structure_code == code]:
                e.appartenances.remove(m)
            rapport["membres_detaches"] += 1
    rapport["familles_supprimees"] = parents.supprimer_orphelins(session)
    structure = session.get(models.Structure, code)
    # Enfants et familles détachés (inscrits ailleurs, parfois depuis la quarantaine) : plus suspendus.
    _debloquer(session, structure)
    for ident in (structure.quarantaine_etat or {}).get("enseignants", []):
        if (e := session.get(models.Enseignant, ident)) is not None and not _seulement_ici(e, code) and e.appartenances:
            e.actif = True  # devenu membre d'une autre association pendant la quarantaine
    structure.offre.clear()
    structure.active = False
    structure.purgee_le = datetime.now(UTC)
    structure.quarantaine_etat = None
    journal.noter(session, admin, "purger", "structure", None, apres={"code": code, **rapport})
    return rapport, fichiers
