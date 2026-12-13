"""Familles : l'administrateur crée les comptes parents et leurs enfants (une carte par enfant) ; le
professeur, ou l'administrateur, inscrit ensuite chaque enfant dans ses classes de maths et ses groupes
d'anglais ; le parent suit ses enfants et peut renouveler leur accès.
"""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Response, status
from pkp_engine import Niveau
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select

from app import archives, enfants, inscriptions, journal, parents, structures
from app.auth import AdminAssociation, AdminCourant, EnseignantAnglais, EnseignantCourant, FiltreStructure, GestionCourante, ParentCourant, SessionDB
from app.db import models
from app.progression import chapitres_du_programme, resume_eleve
from app.routes.anglais import ELEVES_PAR_GROUPE, _mon_groupe
from app.routes.enseignants import _ma_classe, _programme_de_la_classe, _resume_classe, ouvrir_classe
from app.schemas_admin import ClasseAdmin
from app.schemas import (
    AjoutEnfants,
    ArchiveDetail,
    ArchiveResume,
    CarteEnfant,
    ChapitreProgramme,
    ChoixChapitres,
    ClasseCreation,
    ClasseResume,
    CodeEnfantFamille,
    EleveResume,
    EnfantChoix,
    EnfantFamille,
    EnfantModification,
    EnfantSaisi,
    IdentiteResponsable,
    NouvelleCarte,
    ParentCreation,
    ParentVue,
    ProgressionAnglaisEnfant,
    ResultatAjoutEnfants,
    SuiviEnfant,
)
from app.security import cle_identifiant, hacher_code_eleve, normaliser_code, probleme_code_choisi

router = APIRouter(tags=["familles"])

# Sans recherche, le professeur voit les premiers enfants du niveau de sa classe ; au-delà, il cherche par
# prénom ou identifiant.
LISTE_SANS_RECHERCHE = 40


# --- Administrateur : familles et enfants ----------------------------------------------------------


class FamilleNouvelle(ParentCreation, IdentiteResponsable):
    enfants: Annotated[list[EnfantSaisi], Field(min_length=1, max_length=enfants.MAX_ENFANTS_PAR_FAMILLE)]


class FamilleOuverte(BaseModel):
    """Le mot de passe provisoire et les cartes ne sont donnés qu'une fois, à la création."""

    parent_id: int
    email: str
    mot_de_passe_provisoire: str | None
    cartes: list[CarteEnfant]


class ClasseAdminCreation(ClasseCreation):
    enseignant_id: int


def _par(admin: models.Enseignant) -> str:
    return f"Administrateur : {admin.nom}"


def _enfant(session: SessionDB, enfant_id: int) -> models.Enfant:
    enfant = session.get(models.Enfant, enfant_id)
    if enfant is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Enfant introuvable.")
    return enfant


def _parent(session: SessionDB, parent_id: int) -> models.Parent:
    parent = session.get(models.Parent, parent_id)
    if parent is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Parent introuvable.")
    return parent


@router.post("/admin/familles", response_model=FamilleOuverte, status_code=status.HTTP_201_CREATED)
def creer_famille(corps: FamilleNouvelle, admin: GestionCourante, session: SessionDB) -> FamilleOuverte:
    """Compte parent (mot de passe provisoire, à changer à la première connexion) et ses enfants, chacun avec
    son niveau et sa carte. Si l'adresse a déjà un compte, les enfants s'ajoutent à cette famille."""
    parent = session.scalar(select(models.Parent).where(models.Parent.email == corps.email))
    perimetre = structures.perimetre_gestion(admin)
    if parent is not None and perimetre is not None and session.scalar(
        select(models.Parent.id).where(models.Parent.id == parent.id, structures.parent_dans(perimetre))
    ) is None:
        # Issue #288 : un rôle restreint ne complète pas une famille qui ne relève pas de ses associations.
        raise HTTPException(status.HTTP_409_CONFLICT, "Cette adresse a déjà un compte : voyez le super administrateur.")
    provisoire = None
    if parent is None:
        parent = models.Parent(email=corps.email, mot_de_passe_hash="", mdp_provisoire=True)
        provisoire = parents.reinitialiser(parent)
        session.add(parent)
    _completer_identite(parent, corps)
    if len(parent.famille) + len(corps.enfants) > enfants.MAX_ENFANTS_PAR_FAMILLE:
        raise HTTPException(422, f"Une famille compte au plus {enfants.MAX_ENFANTS_PAR_FAMILLE} enfants.")
    cartes = []
    # RGPD-5 bis : un gestionnaire d'une seule association y rattache les enfants qu'il crée.
    rattachement = next(iter(perimetre)) if perimetre is not None and len(perimetre) == 1 else None
    for saisi in corps.enfants:
        enfant, code = enfants.creer(session, saisi.prenom, saisi.niveau, rattachement)
        parent.famille.append(enfant)
        cartes.append(enfants.carte(enfant, code))
    session.flush()
    journal.noter(session, admin, "creer-famille", "parent", parent.id,
                  apres={"enfants": [c.id for c in cartes], "compte_cree": provisoire is not None})
    session.commit()
    return FamilleOuverte(parent_id=parent.id, email=parent.email, mot_de_passe_provisoire=provisoire, cartes=cartes)


@router.get("/admin/parents/{parent_id}/famille", response_model=list[EnfantFamille])
def famille(parent_id: int, _: AdminCourant, session: SessionDB) -> list[EnfantFamille]:
    parent = _parent(session, parent_id)
    return [enfants.decrire(e) for e in sorted(parent.famille, key=lambda e: e.prenom)]


@router.post("/admin/parents/{parent_id}/famille", response_model=CarteEnfant, status_code=status.HTTP_201_CREATED)
def ajouter_enfant(parent_id: int, corps: EnfantSaisi, admin: AdminCourant, session: SessionDB) -> CarteEnfant:
    parent = _parent(session, parent_id)
    if len(parent.famille) >= enfants.MAX_ENFANTS_PAR_FAMILLE:
        raise HTTPException(422, f"Une famille compte au plus {enfants.MAX_ENFANTS_PAR_FAMILLE} enfants.")
    enfant, code = enfants.creer(session, corps.prenom, corps.niveau)
    parent.famille.append(enfant)
    session.flush()
    journal.noter(session, admin, "ajouter-enfant", "parent", parent.id, apres={"enfant": enfant.id})
    session.commit()
    return enfants.carte(enfant, code)


@router.post("/admin/parents/{parent_id}/famille/{enfant_id}", response_model=list[EnfantFamille])
def rattacher_enfant(parent_id: int, enfant_id: int, admin: AdminCourant, session: SessionDB) -> list[EnfantFamille]:
    """Second responsable légal : il suit le même enfant (aucune nouvelle carte)."""
    parent, enfant = _parent(session, parent_id), _enfant(session, enfant_id)
    if enfant not in parent.famille:
        parent.famille.append(enfant)
        journal.noter(session, admin, "rattacher-enfant", "parent", parent.id, apres={"enfant": enfant.id})
        session.commit()
    return [enfants.decrire(e) for e in sorted(parent.famille, key=lambda e: e.prenom)]


class ParentModification(ParentCreation):
    """Correction de l'adresse e-mail du compte (identifiant de connexion du parent) et, si fournis, du nom et du
    prénom du responsable légal."""

    nom: str | None = None
    prenom: str | None = None

    @field_validator("nom", "prenom")
    @classmethod
    def _identite(cls, v: str | None) -> str | None:
        return None if v is None else IdentiteResponsable(nom=v).nom


def _completer_identite(parent: models.Parent, saisie: IdentiteResponsable) -> None:
    """Le nom et le prénom saisis complètent le compte ; un champ laissé vide ne remplace rien."""
    if saisie.nom:
        parent.nom = saisie.nom
    if saisie.prenom:
        parent.prenom = saisie.prenom


@router.patch("/admin/parents/{parent_id}", response_model=ParentVue)
def modifier_parent(parent_id: int, corps: ParentModification, admin: AdminCourant, session: SessionDB) -> ParentVue:
    parent = _parent(session, parent_id)
    if corps.email != parent.email and session.scalar(select(models.Parent.id).where(models.Parent.email == corps.email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Un autre compte parent utilise déjà cette adresse.")
    avant = {"email": parent.email, "nom": parent.nom, "prenom": parent.prenom}
    parent.email = corps.email
    if corps.nom is not None:
        parent.nom = corps.nom
    if corps.prenom is not None:
        parent.prenom = corps.prenom
    apres = {"email": parent.email, "nom": parent.nom, "prenom": parent.prenom}
    if apres != avant:
        changes = [k for k in avant if avant[k] != apres[k]]
        journal.noter(session, admin, "modifier", "parent", parent.id,
                      avant={k: avant[k] for k in changes}, apres={k: apres[k] for k in changes})
        session.commit()
    return parents.vue(parent)


@router.get("/admin/enfants", response_model=list[EnfantFamille])
def rechercher_enfants(
    admin: GestionCourante, session: SessionDB, structure: FiltreStructure, q: str = "", niveau: Niveau | None = None,
    sans_classe: bool = False,
) -> list[EnfantFamille]:
    """Enfants des familles, inscrits ou non (les 100 premiers par prénom) ; filtres facultatifs.

    Rôle restreint (#288) : seulement les enfants inscrits dans ses associations ; `sans_classe` n'a alors rien à
    montrer (un enfant inscrit nulle part ne relève d'aucune association, ARCH-10 ter)."""
    codes = structures.restreindre(structures.perimetre_gestion(admin), structure)
    return [enfants.decrire(e) for e in enfants.rechercher(
        session, niveau, q, limite=100, sans_classe=sans_classe, structures=codes)]


@router.get("/admin/enfants/{enfant_id}", response_model=EnfantFamille)
def enfant_admin(enfant_id: int, _: AdminCourant, session: SessionDB) -> EnfantFamille:
    return enfants.decrire(_enfant(session, enfant_id))


@router.get("/admin/enfants/{enfant_id}/archives", response_model=list[ArchiveResume])
def archives_enfant(enfant_id: int, _: AdminCourant, session: SessionDB) -> list[models.ArchiveInscription]:
    """Inscriptions retirées ou dont la classe a été supprimée, avec le résumé de leur travail (V3)."""
    return archives.de_l_enfant(session, _enfant(session, enfant_id).id)


@router.get("/admin/archives/{archive_id}", response_model=ArchiveDetail)
def archive_detail(archive_id: int, _: AdminCourant, session: SessionDB) -> models.ArchiveInscription:
    archive = session.get(models.ArchiveInscription, archive_id)
    if archive is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Archive introuvable.")
    return archive


@router.patch("/admin/enfants/{enfant_id}", response_model=EnfantFamille)
def modifier_enfant(enfant_id: int, corps: EnfantModification, admin: AdminCourant, session: SessionDB) -> EnfantFamille:
    """Correction du prénom, ou passage au niveau supérieur. Les inscriptions déjà faites restent :
    le professeur les retire quand il le souhaite."""
    enfant = _enfant(session, enfant_id)
    avant = {"prenom": enfant.prenom, "niveau": enfant.niveau.value}
    try:
        if corps.prenom is not None:
            enfants.renommer(enfant, corps.prenom)
    except enfants.InscriptionImpossible as e:
        raise HTTPException(422, str(e)) from e
    if corps.niveau is not None:
        enfant.niveau = corps.niveau
    journal.noter(session, admin, "modifier", "enfant", enfant.id, avant=avant,
                  apres={"prenom": enfant.prenom, "niveau": enfant.niveau.value})
    session.commit()
    return enfants.decrire(enfant)


@router.post("/admin/enfants/{enfant_id}/carte", response_model=CarteEnfant)
def nouvelle_carte_admin(enfant_id: int, admin: AdminCourant, session: SessionDB) -> CarteEnfant:
    """Carte perdue : nouveau code (l'identifiant ne change pas) ; l'ancien cesse de fonctionner partout."""
    enfant = _enfant(session, enfant_id)
    code = enfants.nouveau_code(enfant)
    journal.noter(session, admin, "nouvelle-carte", "enfant", enfant.id)
    session.commit()
    return enfants.carte(enfant, code)


@router.delete("/admin/enfants/{enfant_id}", status_code=status.HTTP_204_NO_CONTENT)
def supprimer_enfant(enfant_id: int, confirmation: str, admin: AdminCourant, session: SessionDB) -> Response:
    """Efface l'enfant et toutes ses inscriptions (séances et réponses comprises), après saisie de son
    identifiant. Un compte parent qui n'a plus aucun enfant est supprimé (RGPD)."""
    enfant = _enfant(session, enfant_id)
    if cle_identifiant(confirmation) != cle_identifiant(enfant.identifiant):
        raise HTTPException(422, "Saisissez l'identifiant de l'enfant pour confirmer.")
    journal.noter(session, admin, "supprimer", "enfant", enfant.id,
                  avant={"parents": [p.id for p in enfant.parents], "inscriptions": len(enfant.inscriptions)})
    session.delete(enfant)
    parents.supprimer_orphelins(session)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Administrateur : classes et groupes ---------------------------------------------------------------


@router.post("/admin/classes", response_model=ClasseResume, status_code=status.HTTP_201_CREATED)
def creer_classe_admin(corps: ClasseAdminCreation, admin: AdminAssociation, session: SessionDB) -> ClasseResume:
    """L'administrateur crée une classe pour un professeur de la matière (habilitation revérifiée par `ouvrir_classe`).

    Administrateur d'association (#288) : dans l'une de ses associations, pour un professeur qui en est membre."""
    enseignant = session.get(models.Enseignant, corps.enseignant_id)
    perimetre = structures.perimetre_gestion(admin, [structures.ADMIN_ASSOCIATION])
    if perimetre is not None and (enseignant is None or not structures.codes_de(enseignant) & perimetre):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Professeur introuvable.")
    if perimetre is not None:
        if corps.structure is None and len(perimetre & structures.codes_de(enseignant, structures.PROFESSEUR)) == 1:
            corps.structure = next(iter(perimetre & structures.codes_de(enseignant, structures.PROFESSEUR)))
        structures.verifier_dans(perimetre, corps.structure or "", "Association")
    if enseignant is None or not enseignant.actif or (corps.matiere == "maths" and not enseignant.enseigne_maths):
        raise HTTPException(422, "Choisissez un professeur de mathématiques actif.")
    classe = ouvrir_classe(session, enseignant, corps)
    journal.noter(session, admin, "creer", "classe", classe.id, apres={"code": classe.code, "enseignant": enseignant.id})
    session.commit()
    return _resume_classe(session, classe)


class ClasseModification(BaseModel):
    enseignant_id: int


def _classe(session: SessionDB, classe_id: int) -> models.Classe:
    classe = session.get(models.Classe, classe_id)
    if classe is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Classe introuvable.")
    return classe


def _classe_geree(session: SessionDB, admin: models.Enseignant, classe_id: int) -> models.Classe:
    """Issue #288 : classe du périmètre de gestion du compte ; hors périmètre, elle « n'existe pas » (404)."""
    classe = _classe(session, classe_id)
    structures.verifier_dans(structures.perimetre_gestion(admin), classe.structure_code, "Classe")
    return classe


def _vue_classe(c: models.Classe) -> ClasseAdmin:
    return ClasseAdmin(
        id=c.id, code=c.code, niveau=c.niveau, parcours=c.parcours, domaine_code=c.domaine_code,
        enseignant_id=c.enseignant_id, enseignant=c.enseignant.nom, nb_eleves=len(c.eleves),
        nb_chapitres_ouverts=len(c.chapitres_proposes), structure_code=c.structure_code,
        archivee_le=c.archivee_le, archivee_par=c.archivee_par, motif_archivage=c.motif_archivage,
    )


@router.get("/admin/classes/{classe_id}", response_model=ClasseAdmin)
def classe_admin(classe_id: int, admin: GestionCourante, session: SessionDB) -> ClasseAdmin:
    return _vue_classe(_classe_geree(session, admin, classe_id))


@router.patch("/admin/classes/{classe_id}", response_model=ClasseAdmin)
def modifier_classe_admin(classe_id: int, corps: ClasseModification, admin: AdminCourant, session: SessionDB) -> ClasseAdmin:
    """Changer le professeur d'une classe (remplacement, erreur d'affectation). Élèves et chapitres restent."""
    classe = _classe(session, classe_id)
    enseignant = session.get(models.Enseignant, corps.enseignant_id)
    if enseignant is None or not enseignant.actif or not enseignant.enseigne_maths:
        raise HTTPException(422, "Choisissez un professeur de mathématiques actif.")
    if enseignant.id != classe.enseignant_id:
        journal.noter(session, admin, "changer-professeur", "classe", classe.id,
                      avant={"enseignant": classe.enseignant_id}, apres={"enseignant": enseignant.id})
        classe.enseignant = enseignant
        session.commit()
    return _vue_classe(classe)


@router.get("/admin/classes/{classe_id}/eleves", response_model=list[EleveResume])
def eleves_classe_admin(classe_id: int, admin: GestionCourante, session: SessionDB) -> list[EleveResume]:
    classe = _classe_geree(session, admin, classe_id)
    return [resume_eleve(session, e) for e in sorted(classe.eleves, key=lambda e: e.prenom)]


@router.get("/admin/classes/{classe_id}/chapitres", response_model=list[ChapitreProgramme])
def chapitres_classe_admin(classe_id: int, _: AdminCourant, session: SessionDB) -> list[ChapitreProgramme]:
    return _programme_de_la_classe(session, _classe(session, classe_id))


@router.put("/admin/classes/{classe_id}/chapitres", response_model=list[ChapitreProgramme])
def proposer_chapitres_admin(
    classe_id: int, corps: ChoixChapitres, admin: AdminCourant, session: SessionDB
) -> list[ChapitreProgramme]:
    classe = _classe(session, classe_id)
    programme = {c.id: c for c in chapitres_du_programme(session, classe)}
    if any(i not in programme for i in corps.chapitre_ids):
        raise HTTPException(422, "Chapitre hors du programme de cette classe (niveau et parcours).")
    journal.noter(session, admin, "chapitres", "classe", classe.id,
                  avant={"ouverts": len(classe.chapitres_proposes)}, apres={"ouverts": len(set(corps.chapitre_ids))})
    classe.chapitres_proposes = [programme[i] for i in dict.fromkeys(corps.chapitre_ids)]
    session.commit()
    return _programme_de_la_classe(session, classe)


@router.get("/admin/classes/{classe_id}/enfants", response_model=list[EnfantChoix])
def chercher_pour_classe_admin(classe_id: int, _: AdminCourant, session: SessionDB, q: str = "") -> list[EnfantChoix]:
    classe = _classe(session, classe_id)
    return _choix(session, classe.niveau, q, {e.enfant_id for e in classe.eleves if e.enfant_id})


@router.delete("/admin/classes/{classe_id}", status_code=status.HTTP_204_NO_CONTENT)
def supprimer_classe_admin(classe_id: int, confirmation: str, admin: AdminCourant, session: SessionDB) -> Response:
    """Après saisie du code de la classe : supprime la classe, ses inscriptions, leurs séances et réponses.
    Les enfants des familles et leurs autres inscriptions ne sont pas touchés."""
    classe = _classe(session, classe_id)
    if confirmation.strip().upper() != classe.code:
        raise HTTPException(422, "Saisissez le code de la classe pour confirmer.")
    journal.noter(session, admin, "supprimer", "classe", classe.id,
                  avant={"code": classe.code, "enseignant": classe.enseignant_id, "eleves": len(classe.eleves)})
    archives.archiver_classe(session, classe, archives.par_admin(admin))
    for eleve in classe.eleves:
        inscriptions.delier(session, eleve)
    session.delete(classe)
    parents.supprimer_orphelins(session)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _ajout(session: SessionDB, ids: list[int], inscrire) -> ResultatAjoutEnfants:
    ajoutes, refus = enfants.ajouter(session, ids, inscrire)
    session.commit()
    return ResultatAjoutEnfants(ajoutes=ajoutes, refus=refus)


@router.post("/admin/classes/{classe_id}/enfants", response_model=ResultatAjoutEnfants)
def inscrire_en_classe_admin(classe_id: int, corps: AjoutEnfants, admin: GestionCourante, session: SessionDB) -> ResultatAjoutEnfants:
    classe = _classe_geree(session, admin, classe_id)
    perimetre = structures.perimetre_gestion(admin)
    if perimetre is not None:
        # Issue #288 : un enfant d'une autre association reste invisible ; seul un enfant déjà inscrit dans ses
        # associations, ou inscrit nulle part (famille qui vient d'être créée), peut l'être ici.
        for enfant_id in corps.enfant_ids:
            enfant = session.get(models.Enfant, enfant_id)
            if enfant is not None and (enfant.inscriptions or enfant.inscriptions_anglais):
                structures.verifier_objet(session, perimetre, models.Enfant, enfant_id, structures.enfant_dans, "Enfant")
    journal.noter(session, admin, "inscrire", "classe", classe.id, apres={"enfants": corps.enfant_ids})
    return _ajout(session, corps.enfant_ids, lambda e: enfants.inscrire_maths(session, e, classe))


@router.get("/admin/anglais/groupes/{groupe_id}/enfants", response_model=list[EnfantChoix])
def chercher_pour_groupe_admin(groupe_id: int, _: AdminCourant, session: SessionDB, q: str = "") -> list[EnfantChoix]:
    groupe = session.get(models.GroupeAnglais, groupe_id)
    if groupe is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Groupe introuvable.")
    return _choix(session, Niveau(groupe.niveau), q, {e.enfant_id for e in groupe.eleves if e.enfant_id})


@router.post("/admin/anglais/groupes/{groupe_id}/enfants", response_model=ResultatAjoutEnfants)
def inscrire_en_groupe_admin(groupe_id: int, corps: AjoutEnfants, admin: AdminCourant, session: SessionDB) -> ResultatAjoutEnfants:
    groupe = session.get(models.GroupeAnglais, groupe_id)
    if groupe is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Groupe introuvable.")
    _place(groupe, corps)
    journal.noter(session, admin, "inscrire", "groupe_anglais", groupe.id, apres={"enfants": corps.enfant_ids})
    return _ajout(session, corps.enfant_ids, lambda e: enfants.inscrire_anglais(session, e, groupe))


def _place(groupe: models.GroupeAnglais, corps: AjoutEnfants) -> None:
    if len(groupe.eleves) + len(set(corps.enfant_ids)) > ELEVES_PAR_GROUPE:
        raise HTTPException(422, f"Un groupe compte au plus {ELEVES_PAR_GROUPE} élèves.")


# --- Professeurs : ajouter des enfants à leurs classes et groupes ------------------------------------------


def _choix(session: SessionDB, niveau, q: str, deja: set[int]) -> list[EnfantChoix]:
    """Enfants du niveau, ceux à ajouter d'abord ; `q` vide : les premiers du niveau."""
    trouves = enfants.rechercher(session, niveau, q, limite=LISTE_SANS_RECHERCHE if not q.strip() else 20)
    return sorted((enfants.choix(e, e.id in deja) for e in trouves), key=lambda c: c.deja_inscrit)


@router.get("/enseignants/classes/{classe_id}/enfants", response_model=list[EnfantChoix])
def chercher_pour_classe(classe_id: int, enseignant: EnseignantCourant, session: SessionDB, q: str = "") -> list[EnfantChoix]:
    """Enfants du niveau de la classe dont le prénom ou l'identifiant contient `q`."""
    classe = _ma_classe(session, classe_id, enseignant)
    return _choix(session, classe.niveau, q, {e.enfant_id for e in classe.eleves if e.enfant_id})


@router.post("/enseignants/classes/{classe_id}/enfants", response_model=ResultatAjoutEnfants)
def inscrire_en_classe(classe_id: int, corps: AjoutEnfants, enseignant: EnseignantCourant, session: SessionDB) -> ResultatAjoutEnfants:
    classe = _ma_classe(session, classe_id, enseignant)
    return _ajout(session, corps.enfant_ids, lambda e: enfants.inscrire_maths(session, e, classe))


@router.get("/anglais/groupes/{groupe_id}/enfants", response_model=list[EnfantChoix])
def chercher_pour_groupe(groupe_id: int, enseignant: EnseignantAnglais, session: SessionDB, q: str = "") -> list[EnfantChoix]:
    groupe = _mon_groupe(session, groupe_id, enseignant)
    return _choix(session, Niveau(groupe.niveau), q, {e.enfant_id for e in groupe.eleves if e.enfant_id})


@router.post("/anglais/groupes/{groupe_id}/enfants", response_model=ResultatAjoutEnfants)
def inscrire_en_groupe(groupe_id: int, corps: AjoutEnfants, enseignant: EnseignantAnglais, session: SessionDB) -> ResultatAjoutEnfants:
    groupe = _mon_groupe(session, groupe_id, enseignant)
    _place(groupe, corps)
    return _ajout(session, corps.enfant_ids, lambda e: enfants.inscrire_anglais(session, e, groupe))


# --- Parents : leurs enfants, toutes matières ----------------------------------------------------------


def _mon_enfant(parent: models.Parent, enfant_id: int) -> models.Enfant:
    enfant = next((e for e in parent.famille if e.id == enfant_id), None)
    if enfant is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Enfant introuvable.")
    return enfant


def _anglais(eleve: models.EleveAnglais) -> ProgressionAnglaisEnfant:
    faites = [p for p in eleve.progression if p.tentatives]
    scores = [p.meilleur_score / p.total for p in faites if p.total]
    return ProgressionAnglaisEnfant(
        groupe=eleve.groupe.nom, niveau=eleve.groupe.niveau, seances_faites=len(faites),
        score_moyen=sum(scores) / len(scores) if scores else None,
        i_can=sum(len(p.i_can or []) for p in eleve.progression),
    )


@router.get("/parents/famille", response_model=list[SuiviEnfant])
def ma_famille(parent: ParentCourant, session: SessionDB) -> list[SuiviEnfant]:
    """Chaque enfant de la famille : maths (par inscription), anglais, et le français à venir."""
    return [_suivi(session, e) for e in sorted(parent.famille, key=lambda e: e.prenom)]


def _suivi(session: SessionDB, enfant: models.Enfant) -> SuiviEnfant:
    classes = [e for e in sorted(enfant.inscriptions, key=lambda e: e.classe.code) if e.classe.enseignant.actif]
    maths = [parents.resume(session, e) for e in classes if e.classe.domaine_code.startswith("maths-")]
    francais = [parents.resume(session, e) for e in classes if e.classe.domaine_code.startswith("francais-")]
    anglais = [_anglais(e) for e in enfant.inscriptions_anglais if e.groupe.enseignant.actif]
    return SuiviEnfant(enfant=enfants.decrire(enfant), matieres=enfants.matieres(session, enfant), maths=maths,
                       anglais=anglais, francais=francais)


@router.get("/parents/famille/{enfant_id}", response_model=SuiviEnfant)
def suivi_enfant(enfant_id: int, parent: ParentCourant, session: SessionDB) -> SuiviEnfant:
    return _suivi(session, _mon_enfant(parent, enfant_id))


@router.post("/parents/famille/{enfant_id}/acces", response_model=NouvelleCarte)
def renouveler_acces(enfant_id: int, corps: CodeEnfantFamille, parent: ParentCourant, session: SessionDB) -> NouvelleCarte:
    """Le parent réinitialise l'accès de son enfant : code choisi (8 à 16 caractères) ou tiré au hasard.
    L'ancien code et toutes les sessions ouvertes de l'enfant, dans toutes les matières, cessent de fonctionner."""
    enfant = _mon_enfant(parent, enfant_id)
    if not corps.code.strip():
        code = enfants.nouveau_code(enfant)
        session.commit()
        return NouvelleCarte(identifiant=enfant.identifiant, code=code)
    code = normaliser_code(corps.code)
    probleme = probleme_code_choisi(code, parents.mots_interdits(enfant))
    if probleme:
        raise HTTPException(422, probleme)
    enfant.code_hash = hacher_code_eleve(code)
    enfants.synchroniser(enfant)
    session.commit()
    return NouvelleCarte(identifiant=enfant.identifiant)
