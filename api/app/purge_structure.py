"""Purge d'une association en deux temps, décision RGPD-5 (#288).

1. **Quarantaine** (super administrateur, après l'export des données) : classes et groupes archivés (plus aucune
   connexion d'élève), comptes de l'équipe qui n'appartiennent qu'à elle désactivés, enfants et familles inscrits
   seulement chez elle suspendus, association désactivée. Rien n'est supprimé ; tout se rétablit à l'identique.
2. **Suppression définitive**, au plus tôt 30 jours après la mise en quarantaine, validée par un super administrateur
   qui ressaisit le code de l'association. Enfants et familles présents dans une autre association y restent : ils
   ne perdent que leurs inscriptions ici. Les comptes de l'équipe qui n'appartenaient qu'à elle sont supprimés, sauf
   un compte de super administrateur. Le journal et les contenus communs sont conservés ; la ligne de l'association
   aussi (code et nom, aucune donnée personnelle), pour que le journal reste lisible.

Décision RGPD-5 bis : pendant la quarantaine, le super administrateur choisit qui **garder** parmi les professeurs,
élèves et parents qui n'appartiennent qu'à l'association (par défaut, personne). À la purge, un professeur gardé
devient « professeur indépendant » (sa propre structure), un élève gardé est rattaché à « online » (l'élève sans carte
de famille devient un enfant, avec une nouvelle carte à imprimer), un parent gardé reste avec ses enfants gardés. Le
travail fait ici par un élève qui reste sur Boussole le suit dans ses archives.

Les sauvegardes contenant ces données s'effacent à leur échéance (60 jours, SEC-D4) ; une restauration doit
réappliquer la purge (`docs/rgpd/procedure-droits-violations.md`).
"""
# Issue #288 — Purge d'une association en deux temps, RGPD-5 (Claude)

from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import archives, enfants as enfants_famille, inscriptions, journal, parents
from app.db import models
from app.export_structure import _ailleurs, _classes, _dans, _familles, _groupes, _membres
from app.referentiel import STRUCTURE_ONLINE, Niveau, Role, RoleStructure, TypeStructure

DELAI_JOURS = 30
# Export remis à l'association : récent, pour qu'il contienne bien ce qui sera supprimé.
EXPORT_RECENT_JOURS = 7
MOTIF = "Quarantaine de l'association (RGPD-5)"
MOTIF_PURGE = "association supprimée"
# Décision RGPD-5 bis : catégories du choix « garder » ; une liste d'identifiants gardés par catégorie.
CATEGORIES = ("professeurs", "enfants", "eleves", "eleves_anglais", "parents")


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


def _ici(enfant: models.Enfant, code: str) -> bool:
    """Inscrit dans l'association, ou rattaché à elle sans être encore inscrit nulle part (RGPD-5 bis)."""
    return _dans(enfant, code) or enfant.structure_code == code


def _enfants_ici(session: Session, code: str) -> dict[int, models.Enfant]:
    enfants = {f.id: f for p in _familles(session, code) for f in p.famille if _ici(f, code)}
    enfants.update({f.id: f for f in session.scalars(select(models.Enfant).where(models.Enfant.structure_code == code))})
    for c in _classes(session, code):
        enfants.update({e.enfant.id: e.enfant for e in c.eleves if e.enfant is not None})
    for g in _groupes(session, code):
        enfants.update({e.enfant.id: e.enfant for e in g.eleves if e.enfant is not None})
    return enfants


def _parent_seulement_ici(parent: models.Parent, code: str) -> bool:
    """Tous ses enfants relèvent de cette seule association (un enfant inscrit nulle part et rattaché ailleurs,
    « online » par exemple, garde sa famille)."""
    return all(_ici(f, code) and not _ailleurs(f, code) for f in parent.famille) and all(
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
    if structure.type == TypeStructure.ONLINE.value:
        raise HTTPException(status.HTTP_409_CONFLICT, "La structure « online » des élèves sans professeur ne se supprime pas.")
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
    for p in _parents_ici(session, code):
        if p.bloque_le is None:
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


# --- Choix « garder » (RGPD-5 bis) -------------------------------------------------------------------------------


def _candidats(session: Session, code: str) -> dict[str, list]:
    """Ceux qui n'appartiennent qu'à l'association : ce sont eux que la purge supprimerait sans choix contraire."""
    return {
        "professeurs": [e for e in _membres(session, code) if _seulement_ici(e, code)],
        "enfants": sorted((f for f in _enfants_ici(session, code).values() if not _ailleurs(f, code)), key=lambda f: f.id),
        "eleves": _eleves_sans_carte(session, code),
        "eleves_anglais": [e for g in _groupes(session, code) for e in g.eleves if e.enfant_id is None],
        "parents": _parents_ici(session, code),
    }


def _eleves_sans_carte(session: Session, code: str) -> list[models.Eleve]:
    """Un seul par élève : des inscriptions reliées (même `groupe_id`) sont le même élève, représenté par la plus
    ancienne."""
    vus, retenus = set(), []
    for e in sorted((e for c in _classes(session, code) for e in c.eleves), key=lambda e: e.id):
        if e.enfant_id is None and (e.groupe_id is None or e.groupe_id not in vus):
            retenus.append(e)
            if e.groupe_id is not None:
                vus.add(e.groupe_id)
    return retenus


def _parents_ici(session: Session, code: str) -> list[models.Parent]:
    """Parents dont tous les enfants relèvent de cette seule association."""
    parents = {p.id: p for p in _familles(session, code)}
    for f in _enfants_ici(session, code).values():
        parents.update({p.id: p for p in f.parents})
    retenus = [p for p in parents.values() if _parent_seulement_ici(p, code)]
    return sorted(retenus, key=lambda p: p.id) + _parents_de_classe(session, code)


def _parents_de_classe(session: Session, code: str) -> list[models.Parent]:
    """Parents rattachés seulement à des élèves sans carte de famille de cette association."""
    vus = {p.id for p in _familles(session, code)} | {p.id for f in _enfants_ici(session, code).values() for p in f.parents}
    trouves: dict[int, models.Parent] = {}
    for c in _classes(session, code):
        for e in c.eleves:
            for p in e.parents:
                if p.id not in vus and p.id not in trouves and not p.famille and all(x.classe.structure_code == code for x in p.enfants):
                    trouves[p.id] = p
    return sorted(trouves.values(), key=lambda p: p.id)


def _en_quarantaine(structure: models.Structure) -> None:
    if structure.quarantaine_le is None or structure.purgee_le is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Cette association n'est pas en quarantaine.")


def choix_actuel(structure: models.Structure) -> dict[str, list[int]]:
    gardes = (structure.quarantaine_etat or {}).get("gardes") or {}
    return {k: list(gardes.get(k, [])) for k in CATEGORIES}


def decrire_choix(session: Session, structure: models.Structure) -> dict:
    """Personnes concernées par catégorie, et celles que le super administrateur a choisi de garder."""
    _en_quarantaine(structure)
    c = _candidats(session, structure.code)
    return {
        "candidats": {
            "professeurs": [{"id": e.id, "libelle": f"{e.nom} ({e.email})"} for e in c["professeurs"]],
            "enfants": [{"id": f.id, "libelle": f"{f.prenom} ({f.identifiant}, {f.niveau.value})"} for f in c["enfants"]],
            "eleves": [{"id": e.id, "libelle": f"{e.prenom} ({e.classe.code})"} for e in c["eleves"]],
            "eleves_anglais": [{"id": e.id, "libelle": f"{e.prenom} ({e.groupe.nom})"} for e in c["eleves_anglais"]],
            "parents": [{"id": p.id, "libelle": p.email} for p in c["parents"]],
        },
        "gardes": choix_actuel(structure),
    }


def bilan_choix(session: Session, structure: models.Structure) -> dict[str, dict[str, int]]:
    """Pour la simulation : par catégorie, combien seraient gardés et combien supprimés selon le choix actuel
    (avant tout choix, ou hors quarantaine : personne n'est gardé)."""
    c, gardes = _candidats(session, structure.code), choix_actuel(structure)
    bilan = {}
    for nom, cles in (("professeurs", ("professeurs",)), ("eleves", ("enfants", "eleves", "eleves_anglais")), ("parents", ("parents",))):
        total = sum(len(c[k]) for k in cles)
        n = sum(1 for k in cles for o in c[k] if o.id in gardes[k])
        bilan[nom] = {"gardes": n, "supprimes": total - n}
    return bilan


def fixer_choix(session: Session, structure: models.Structure, admin: models.Enseignant, gardes: dict[str, list[int]]) -> dict:
    """Enregistre qui garder (journalisé) ; modifiable jusqu'à la purge. Seuls des candidats peuvent être gardés."""
    _en_quarantaine(structure)
    c = _candidats(session, structure.code)
    propre: dict[str, list[int]] = {}
    for k in CATEGORIES:
        voulus, possibles = set(gardes.get(k) or []), {o.id for o in c[k]}
        if not voulus <= possibles:
            raise HTTPException(422, "Seuls les comptes qui n'appartiennent qu'à cette association peuvent être gardés.")
        propre[k] = sorted(voulus)
    avant = choix_actuel(structure)
    structure.quarantaine_etat = {**(structure.quarantaine_etat or {}), "gardes": propre}  # nouvel objet : JSON suivi
    journal.noter(session, admin, "choisir-gardes", "structure", None, avant={"code": structure.code, **avant},
                  apres={"code": structure.code, **propre})
    return decrire_choix(session, structure)


def _rendre_independant(session: Session, e: models.Enseignant, structure: models.Structure) -> str:
    """Professeur gardé : sa propre structure « professeur indépendant », avec l'offre de l'association."""
    code, n = f"prof-{e.id}", 1
    while session.get(models.Structure, code) is not None:
        n += 1
        code = f"prof-{e.id}-{n}"
    nouvelle = models.Structure(code=code, nom=f"{e.nom} (professeur indépendant)"[:120], active=True,
                                type=TypeStructure.INDEPENDANT.value)
    session.add(nouvelle)
    session.flush()
    for o in structure.offre:
        session.add(models.OffreStructure(structure_code=code, domaine_code=o.domaine_code, niveau=o.niveau))
    for m in [m for m in e.appartenances if m.structure_code == structure.code]:
        e.appartenances.remove(m)
    e.appartenances.append(models.MembreStructure(structure_code=code, role=RoleStructure.PROFESSEUR.value))
    e.actif = True
    return code


def _identifiant(session: Session, inscription) -> str:
    pris = inscription.identifiant and session.scalar(
        select(models.Enfant.id).where(func.lower(models.Enfant.identifiant) == inscription.identifiant.lower())
    )
    if inscription.identifiant and not pris:
        return inscription.identifiant
    return enfants_famille.identifiant_libre(session, inscription.prenom)


def _convertir(session: Session, inscription, niveau, parents_gardes: set[int], par: str, code: str) -> models.Enfant:
    """Élève sans carte gardé : devient un enfant « online » ; son travail d'ici passe dans ses archives. Il garde
    son code personnel ; il lui faut une carte (identifiant) pour se connecter sans sa classe."""
    enfant = models.Enfant(prenom=inscription.prenom[:50], niveau=niveau, identifiant=_identifiant(session, inscription),
                           code_hash=inscription.code_hash, structure_code=STRUCTURE_ONLINE)
    session.add(enfant)
    session.flush()
    if isinstance(inscription, models.Eleve):
        # Ses inscriptions reliées de l'association (même élève, autre classe) rejoignent le même enfant.
        groupe = [inscription] + [x for x in inscriptions.liees(session, inscription) if x.classe.structure_code == code]
        for x in groupe:
            x.enfant_id = enfant.id
        session.flush()
        for x in groupe:
            archives.archiver_maths(session, x, MOTIF_PURGE, par)
            for p in x.parents:
                if p.id in parents_gardes and enfant not in p.famille:
                    p.famille.append(enfant)
    else:
        inscription.enfant_id = enfant.id
        session.flush()
        archives.archiver_anglais(session, inscription, MOTIF_PURGE, par)
    return enfant


def _archiver_ici(session: Session, enfant: models.Enfant, code: str, par: str) -> int:
    """Le travail fait ici par un enfant qui reste sur Boussole le suit dans ses archives."""
    n = 0
    for i in enfant.inscriptions:
        if i.classe.structure_code == code:
            n += archives.archiver_maths(session, i, MOTIF_PURGE, par) is not None
    for i in enfant.inscriptions_anglais:
        if i.groupe.structure_code == code:
            n += archives.archiver_anglais(session, i, MOTIF_PURGE, par) is not None
    return n


def _structure_suivante(enfant: models.Enfant, code: str) -> str:
    """Enfant détaché : la structure d'une autre de ses inscriptions."""
    for i in enfant.inscriptions:
        if i.classe.structure_code != code:
            return i.classe.structure_code
    for i in enfant.inscriptions_anglais:
        if i.groupe.structure_code != code:
            return i.groupe.structure_code
    return STRUCTURE_ONLINE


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
    gardes = choix_actuel(structure)
    candidats = _candidats(session, code)
    enfants = _enfants_ici(session, code)
    seulement_ici = [f for f in enfants.values() if not _ailleurs(f, code)]
    supprimes = [f for f in seulement_ici if f.id not in gardes["enfants"]]
    classes, groupes = _classes(session, code), _groupes(session, code)
    rapport = {
        "classes": len(classes), "groupes_anglais": len(groupes),
        "inscriptions": sum(len(c.eleves) for c in classes) + sum(len(g.eleves) for g in groupes),
        "enfants_supprimes": len(supprimes), "enfants_detaches": len(enfants) - len(seulement_ici),
        "enfants_gardes": len(seulement_ici) - len(supprimes), "eleves_gardes": 0, "archives": 0,
        "comptes_supprimes": 0, "professeurs_gardes": 0, "membres_detaches": 0,
        "parents_supprimes": 0, "familles_supprimees": 0,
    }
    # RGPD-5 bis : le travail fait ici par un élève qui reste sur Boussole le suit dans ses archives ; celui des
    # élèves supprimés disparaît avec eux.
    par = archives.par_admin(admin)
    for f in enfants.values():
        if f not in supprimes:
            rapport["archives"] += _archiver_ici(session, f, code, par)
            if f in seulement_ici:
                f.structure_code = STRUCTURE_ONLINE
            elif f.structure_code == code:
                f.structure_code = _structure_suivante(f, code)
    parents_gardes = set(gardes["parents"])
    for cle, niveau in (("eleves", lambda e: e.classe.niveau), ("eleves_anglais", lambda e: Niveau(e.groupe.niveau))):
        for inscription in candidats[cle]:
            if inscription.id in gardes[cle]:
                _convertir(session, inscription, niveau(inscription), parents_gardes, par, code)
                rapport["eleves_gardes"] += 1
                rapport["archives"] += 1
    for p in candidats["parents"]:
        if p.id not in parents_gardes:
            session.delete(p)
            rapport["parents_supprimes"] += 1
    session.flush()
    for classe in classes:
        for eleve in list(classe.eleves):
            inscriptions.delier(session, eleve)
        session.delete(classe)
    for groupe in groupes:
        session.delete(groupe)
    for enfant in supprimes:
        session.delete(enfant)
    session.flush()
    session.expire_all()  # collections des comptes (classes, groupes) relues après les suppressions
    fichiers: list[str | None] = []
    for e in _membres(session, code):
        # Ses classes et groupes, tous ici, viennent d'être supprimés ; un super administrateur n'est jamais concerné.
        if _seulement_ici(e, code) and e.id in gardes["professeurs"]:
            _rendre_independant(session, e, structure)
            rapport["professeurs_gardes"] += 1
        elif _seulement_ici(e, code):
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
