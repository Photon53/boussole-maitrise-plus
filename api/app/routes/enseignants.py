"""Espace enseignant : classes, suivi des élèves, banque de questions.

Un enseignant ne voit que ses classes et leurs élèves (404 sinon, pour ne pas
révéler l'existence des autres). La banque de questions est commune.
"""

import secrets
from datetime import UTC, datetime
from functools import cache
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from pkp_engine import Niveau
from sqlalchemy import func, select
from sqlalchemy.orm import object_session

from app import archives, charte, limitation
from app.auth import ENSEIGNANT, EnseignantAuthentifie, EnseignantCourant, SessionDB
from app.config import settings
from app.db import models
from app.progression import (
    chapitres_du_programme,
    export_eleve,
    historique_reponses,
    nb_questions_servables,
    progression_eleve,
    resume_eleve,
)
from app import enfants, inscriptions, journal, parents, permissions, structures
from app.referentiel import ABREVIATIONS_PARCOURS, domaine_de, matiere_du_domaine
from app.schemas import (
    AcceptationCharte,
    AssociationProfesseur,
    NiveauPropose,
    EleveRenommage,
    ChangementMotDePasse,
    ChapitreProgramme,
    ChoixChapitres,
    ClasseCreation,
    ClasseResume,
    CodeEleve,
    CompetenceInfo,
    ConnexionEnseignant,
    CreationEleves,
    EleveResume,
    JetonEnseignant,
    LienCreation,
    LiensEleve,
    PageHistorique,
    PageQuestionsEnseignant,
    ParentCree,
    ParentCreation,
    ParentVue,
    ProgressionCompetence,
    QuestionEnseignant,
    ResultatCreationEleves,
)
from app.security import (
    ALPHABET_CODE,
    creer_jeton,
    doit_rehacher,
    generer_code_eleve,
    hacher_code_eleve,
    hacher_mot_de_passe,
    verifier_mot_de_passe,
    version_compte,
)

router = APIRouter(prefix="/enseignants", tags=["enseignant"])

# Deux responsables légaux, plus une marge (famille recomposée) : au-delà, c'est sans doute une erreur.
MAX_PARENTS_PAR_ELEVE = 4
PREFIXES_CODE = {
    Niveau.SIXIEME: "6E", Niveau.CINQUIEME: "5E", Niveau.QUATRIEME: "4E", Niveau.TROISIEME: "3E",
    Niveau.SECONDE: "2NDE", Niveau.PREMIERE: "1RE", Niveau.TERMINALE: "TLE",
}
# Sans 0/O ni 1/I/L : le code est recopié à la main par des élèves.


@cache
def _empreinte_leurre() -> str:
    return hacher_mot_de_passe(secrets.token_hex(16))


def verifier_identifiants(corps: ConnexionEnseignant, request: Request, session: SessionDB) -> models.Enseignant:
    """Email + mot de passe, avec limitation des tentatives. Partagé avec la connexion administrateur."""
    ip = limitation.adresse_ip(request)
    compte = f"email:{corps.email}"
    # Le compte est bloqué même si le mot de passe est enfin le bon : sinon
    # l'attaquant saurait qu'il a trouvé.
    limitation.verifier((limitation.par_ip, ip), (limitation.echecs_enseignant, compte))
    limitation.par_ip.enregistrer(ip)

    enseignant = session.scalar(select(models.Enseignant).where(models.Enseignant.email == corps.email))
    # Même calcul (et même durée) que l'email existe ou non : on ne révèle pas les comptes.
    empreinte = enseignant.mot_de_passe_hash if enseignant else _empreinte_leurre()
    if not verifier_mot_de_passe(corps.mot_de_passe, empreinte) or enseignant is None:
        limitation.echecs_enseignant.enregistrer(compte)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email ou mot de passe incorrect.")
    limitation.echecs_enseignant.effacer(compte)
    if not enseignant.actif:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Ce compte est désactivé. Contactez l'équipe Boussole.")
    if doit_rehacher(enseignant.mot_de_passe_hash):
        # Empreinte calculée avec un coût plus faible que l'actuel (audit A-06) : on la
        # renforce maintenant que le mot de passe est connu. Les anciens jetons deviennent invalides.
        enseignant.mot_de_passe_hash = hacher_mot_de_passe(corps.mot_de_passe)
    enseignant.derniere_connexion = datetime.now(UTC)
    session.commit()
    return enseignant


def _jeton(enseignant: models.Enseignant) -> JetonEnseignant:
    version = version_compte(enseignant.mot_de_passe_hash, enseignant.totp_secret)
    return JetonEnseignant(
        jeton=creer_jeton(ENSEIGNANT, enseignant.id, settings.duree_jeton_enseignant_h, version),
        nom=enseignant.nom,
        role=enseignant.role,
        mdp_provisoire=enseignant.mdp_provisoire,
        enseigne_maths=enseignant.enseigne_maths,
        enseigne_anglais=enseignant.enseigne_anglais,
        enseigne_francais=permissions.enseigne_francais(enseignant),
        referent_anglais=enseignant.referent_anglais,
        validateur_maths=permissions.valide_des_questions(enseignant),
        charte_a_accepter=charte.a_accepter(enseignant),
    )


@router.post("/connexion", response_model=JetonEnseignant)
def connexion(corps: ConnexionEnseignant, request: Request, session: SessionDB) -> JetonEnseignant:
    return _jeton(verifier_identifiants(corps, request, session))


@router.post("/charte", response_model=JetonEnseignant)
def accepter_charte(corps: AcceptationCharte, enseignant: EnseignantAuthentifie, session: SessionDB) -> JetonEnseignant:
    """Issue #183 : le professeur ou l'administrateur accepte la version en vigueur (version et date gardées)."""
    if enseignant.mdp_provisoire:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Choisissez d'abord un nouveau mot de passe.")
    charte.accepter(enseignant, corps.version)
    session.commit()
    return _jeton(enseignant)


@router.post("/mot-de-passe", response_model=JetonEnseignant)
def changer_mot_de_passe(corps: ChangementMotDePasse, enseignant: EnseignantAuthentifie, session: SessionDB) -> JetonEnseignant:
    """Change le mot de passe (obligatoire après un mot de passe provisoire). Renvoie un nouveau jeton :
    l'ancien, comme toutes les autres sessions ouvertes, cesse de fonctionner."""
    if not verifier_mot_de_passe(corps.actuel, enseignant.mot_de_passe_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Mot de passe actuel incorrect.")
    if corps.nouveau == corps.actuel:
        raise HTTPException(422, "Le nouveau mot de passe doit être différent de l'actuel.")
    enseignant.mot_de_passe_hash = hacher_mot_de_passe(corps.nouveau)
    enseignant.mdp_provisoire = False
    session.commit()
    return _jeton(enseignant)


# --- Classes et élèves ------------------------------------------------------


def _resume_classe(session: SessionDB, classe: models.Classe) -> ClasseResume:
    nb = session.scalar(select(func.count()).select_from(models.Eleve).where(models.Eleve.classe_id == classe.id))
    return ClasseResume(
        id=classe.id, code=classe.code, niveau=classe.niveau, parcours=classe.parcours, nb_eleves=nb,
        matiere=matiere_du_domaine(classe.domaine_code), structure_code=classe.structure_code,
    )


@router.get("/associations", response_model=list[AssociationProfesseur])
def mes_associations(enseignant: EnseignantAuthentifie) -> list[AssociationProfesseur]:
    """Issue #303 : associations actives où il est professeur, pour choisir celle d'une nouvelle classe ou d'un
    nouveau groupe (l'API revérifie à la création : `structures.association_de_creation`, `verifier_offre`)."""
    siennes = sorted(
        (m.structure for m in enseignant.appartenances if m.role == structures.PROFESSEUR and m.structure.active),
        key=lambda s: s.nom.lower(),
    )
    return [
        AssociationProfesseur(code=s.code, nom=s.nom, offre=[NiveauPropose(domaine=o.domaine_code, niveau=o.niveau) for o in s.offre])
        for s in siennes
    ]


@router.get("/classes", response_model=list[ClasseResume])
def mes_classes(enseignant: EnseignantCourant, session: SessionDB) -> list[ClasseResume]:
    classes = session.scalars(
        select(models.Classe)
        .where(models.Classe.enseignant_id == enseignant.id, models.Classe.archivee_le.is_(None))
        .order_by(models.Classe.code)
    )
    return [_resume_classe(session, c) for c in classes]


@router.post("/classes", response_model=ClasseResume, status_code=status.HTTP_201_CREATED)
def creer_classe(corps: ClasseCreation, enseignant: EnseignantCourant, session: SessionDB) -> ClasseResume:
    classe = ouvrir_classe(session, enseignant, corps)
    session.commit()
    return _resume_classe(session, classe)


def ouvrir_classe(session, enseignant: models.Enseignant, corps: ClasseCreation, pilote: bool = False) -> models.Classe:
    """Crée la classe (code unique, tout le programme ouvert) ; sert aussi à l'administrateur.

    `pilote` : classe pilote créée par un administrateur dans un domaine fermé (#176, SEC-D6) ; EX.4 n'est
    levé que sur ce chemin, l'habilitation du professeur reste exigée.
    """
    domaine = domaine_de(corps.matiere, corps.niveau)
    refus = (None if pilote else permissions.refus_domaine_ferme(session, domaine)) or permissions.refus_matiere_enseignee(enseignant, corps.matiere, domaine, corps.niveau)
    if refus:
        raise HTTPException(status.HTTP_403_FORBIDDEN, refus)
    while True:
        suffixe = "FR" if corps.matiere == "francais" else ABREVIATIONS_PARCOURS[corps.parcours]
        prefixe = f"{PREFIXES_CODE[corps.niveau]}-{suffixe}"
        code = f"{prefixe}-" + "".join(secrets.choice(ALPHABET_CODE) for _ in range(5))
        if not session.scalar(select(models.Classe).where(models.Classe.code == code)):
            break
    structure = structures.association_de_creation(session, enseignant, corps.structure)
    structures.verifier_offre(session, structure, domaine, corps.niveau)  # Issue #296
    classe = models.Classe(
        code=code, niveau=corps.niveau, parcours=corps.parcours, enseignant=enseignant,
        domaine_code=domaine, structure_code=structure,
    )
    session.add(classe)
    # Par défaut, tout le programme est ouvert ; l'enseignant ferme ce qu'il ne veut pas encore proposer.
    classe.chapitres_proposes = chapitres_du_programme(session, classe)
    session.flush()
    return classe


def _ma_classe(session: SessionDB, classe_id: int, enseignant: models.Enseignant) -> models.Classe:
    classe = session.get(models.Classe, classe_id)
    # Une classe archivée sort de l'espace du professeur (V3, Lot 3) ; l'administrateur la retrouve.
    if classe is None or classe.enseignant_id != enseignant.id or classe.archivee_le is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Classe introuvable.")
    return classe


def _mon_eleve(session: SessionDB, eleve_id: int, enseignant: models.Enseignant) -> models.Eleve:
    eleve = session.get(models.Eleve, eleve_id)
    if eleve is None or eleve.classe.enseignant_id != enseignant.id or eleve.classe.archivee_le is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Élève introuvable.")
    return eleve


@router.get("/classes/{classe_id}/eleves", response_model=list[EleveResume])
def eleves_de_la_classe(classe_id: int, enseignant: EnseignantCourant, session: SessionDB) -> list[EleveResume]:
    classe = _ma_classe(session, classe_id, enseignant)
    return [resume_eleve(session, e) for e in sorted(classe.eleves, key=lambda e: e.prenom)]


# --- Chapitres proposés à une classe ------------------------------------------


def _programme_de_la_classe(session: SessionDB, classe: models.Classe) -> list[ChapitreProgramme]:
    chapitres = chapitres_du_programme(session, classe)
    ouverts = {c.id for c in classe.chapitres_proposes}
    nb = nb_questions_servables(session, [c.id for c in chapitres])
    return [
        ChapitreProgramme(
            id=c.id, code=c.code, titre=c.titre, ordre=c.ordre, propose=c.id in ouverts,
            nb_competences=len(c.competences), nb_questions=nb.get(c.id, 0), rubrique=(c.rubrique.value if c.rubrique else None),
        )
        for c in chapitres
    ]


@router.get("/classes/{classe_id}/chapitres", response_model=list[ChapitreProgramme])
def chapitres_de_la_classe(classe_id: int, enseignant: EnseignantCourant, session: SessionDB) -> list[ChapitreProgramme]:
    """Programme de la classe (niveau + spécialité) : chapitres ouverts ou non aux élèves."""
    return _programme_de_la_classe(session, _ma_classe(session, classe_id, enseignant))


@router.put("/classes/{classe_id}/chapitres", response_model=list[ChapitreProgramme])
def proposer_chapitres(
    classe_id: int, corps: ChoixChapitres, enseignant: EnseignantCourant, session: SessionDB
) -> list[ChapitreProgramme]:
    """Remplace la liste des chapitres ouverts aux élèves de la classe."""
    classe = _ma_classe(session, classe_id, enseignant)
    programme = {c.id: c for c in chapitres_du_programme(session, classe)}
    if any(i not in programme for i in corps.chapitre_ids):
        raise HTTPException(422, "Chapitre hors du programme de cette classe (niveau et spécialité).")
    classe.chapitres_proposes = [programme[i] for i in dict.fromkeys(corps.chapitre_ids)]
    session.commit()
    return _programme_de_la_classe(session, classe)


# --- Codes personnels des élèves (audit A-07, décision D1) --------------------
# Le code n'est stocké que haché : il est renvoyé en clair une seule fois, à sa génération,
# pour que l'enseignant l'imprime ou le recopie. Perdu : on en génère un nouveau.


def _attribuer_identifiant(eleve: models.Eleve) -> None:
    """Identifiant de connexion, unique sur toute la plateforme ; attribué une fois pour toutes."""
    if eleve.identifiant:
        return
    session = object_session(eleve)
    eleve.identifiant = enfants.identifiant_libre(session, eleve.prenom)
    session.flush()  # deux élèves créés ensemble ne tirent pas le même identifiant


def _attribuer_code(eleve: models.Eleve) -> CodeEleve:
    if eleve.enfant is not None:  # enfant d'une famille : sa carte unique change pour toutes ses inscriptions
        code = enfants.nouveau_code(eleve.enfant)
        return CodeEleve(id=eleve.id, prenom=eleve.prenom, code=code, identifiant=eleve.enfant.identifiant)
    code = generer_code_eleve()
    eleve.code_hash = hacher_code_eleve(code)  # invalide aussi les jetons émis avec l'ancien code
    _attribuer_identifiant(eleve)
    return CodeEleve(id=eleve.id, prenom=eleve.prenom, code=code, identifiant=eleve.identifiant)


@router.post("/classes/{classe_id}/eleves", response_model=ResultatCreationEleves, status_code=status.HTTP_201_CREATED)
def inscrire_eleves(
    classe_id: int, corps: CreationEleves, enseignant: EnseignantCourant, session: SessionDB
) -> ResultatCreationEleves:
    """Inscrit des élèves (un prénom chacun) et leur attribue un code personnel."""
    classe = _ma_classe(session, classe_id, enseignant)
    existants = {e.prenom for e in classe.eleves}
    nouveaux = [models.Eleve(prenom=p, classe=classe) for p in corps.prenoms if p not in existants]
    session.add_all(nouveaux)
    session.flush()
    crees = [_attribuer_code(e) for e in nouveaux]
    session.commit()
    return ResultatCreationEleves(crees=crees, deja_presents=[p for p in corps.prenoms if p in existants])


@router.post("/classes/{classe_id}/codes-manquants", response_model=list[CodeEleve])
def generer_codes_manquants(classe_id: int, enseignant: EnseignantCourant, session: SessionDB) -> list[CodeEleve]:
    """Pour les élèves inscrits avant les codes personnels : leur en attribuer un."""
    classe = _ma_classe(session, classe_id, enseignant)
    # Un enfant de famille garde sa carte : elle est gérée par l'administrateur et ses parents (#115).
    codes = [
        _attribuer_code(e) for e in sorted(classe.eleves, key=lambda e: e.prenom)
        if e.code_hash is None and e.enfant is None
    ]
    session.commit()
    return codes


@router.post("/classes/{classe_id}/cartes", response_model=list[CodeEleve])
def cartes_de_la_classe(classe_id: int, enseignant: EnseignantCourant, session: SessionDB) -> list[CodeEleve]:
    """Cartes de connexion de toute la classe : un nouveau code par élève (les anciens cessent de
    fonctionner), identifiant inchangé. Sert au passage à la connexion par carte et aux réimpressions."""
    classe = _ma_classe(session, classe_id, enseignant)
    cartes = []
    for eleve in sorted(classe.eleves, key=lambda e: e.prenom):
        if eleve.enfant is not None:  # carte de famille : jamais régénérée par un professeur (#115)
            continue
        cartes.append(_attribuer_code(eleve))
        for autre in inscriptions.liees(session, eleve):
            autre.code_hash = eleve.code_hash  # un seul code pour toutes les inscriptions du même élève
    session.commit()
    return cartes


@router.patch("/eleves/{eleve_id}", response_model=EleveResume)
def renommer_eleve(eleve_id: int, corps: EleveRenommage, enseignant: EnseignantCourant, session: SessionDB) -> EleveResume:
    """Correction du prénom d'un élève que le professeur a inscrit (faute de frappe…)."""
    eleve = _mon_eleve(session, eleve_id, enseignant)
    try:
        enfants.renommer_inscription(eleve, corps.prenom, enseignant.id)
    except enfants.RenommageRefuse as e:
        raise HTTPException(status.HTTP_403_FORBIDDEN, str(e)) from e
    except enfants.InscriptionImpossible as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    session.commit()
    return resume_eleve(session, eleve)


@router.post("/eleves/{eleve_id}/code", response_model=CodeEleve)
def nouveau_code(eleve_id: int, enseignant: EnseignantCourant, session: SessionDB) -> CodeEleve:
    """Code oublié ou divulgué : en génère un nouveau ; l'ancien et ses sessions cessent de fonctionner.
    Il vaut pour toutes les inscriptions reliées du même élève (un seul code à retenir)."""
    eleve = _mon_eleve(session, eleve_id, enseignant)
    if eleve.enfant is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, enfants.CARTE_DE_FAMILLE)
    code = _attribuer_code(eleve)
    for autre in inscriptions.liees(session, eleve):
        autre.code_hash = eleve.code_hash
    session.commit()
    return code


# --- Même élève dans plusieurs parcours ----------------------------------------


def _liens(session: SessionDB, eleve: models.Eleve) -> LiensEleve:
    return LiensEleve(
        liees=[inscriptions.decrire(e) for e in inscriptions.liees(session, eleve)],
        suggestions=[inscriptions.decrire(e) for e in inscriptions.suggestions(session, eleve)],
    )


@router.get("/eleves/{eleve_id}/liens", response_model=LiensEleve)
def liens_eleve(eleve_id: int, enseignant: EnseignantCourant, session: SessionDB) -> LiensEleve:
    """Autres inscriptions du même élève, et inscriptions du même prénom dans vos autres classes."""
    return _liens(session, _mon_eleve(session, eleve_id, enseignant))


@router.post("/eleves/{eleve_id}/liens", response_model=LiensEleve)
def relier_eleve(eleve_id: int, corps: LienCreation, enseignant: EnseignantCourant, session: SessionDB) -> LiensEleve:
    """Relie deux inscriptions du même élève (vos deux classes) : il passe de l'une à l'autre avec un seul code,
    celui de l'inscription `eleve_id`."""
    eleve = _mon_eleve(session, eleve_id, enseignant)
    try:
        inscriptions.relier(session, eleve, _mon_eleve(session, corps.eleve_id, enseignant))
    except inscriptions.LienImpossible as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    session.commit()
    return _liens(session, eleve)


@router.delete("/eleves/{eleve_id}/liens", response_model=LiensEleve)
def delier_eleve(eleve_id: int, enseignant: EnseignantCourant, session: SessionDB) -> LiensEleve:
    """Détache cette inscription des autres parcours de l'élève."""
    eleve = _mon_eleve(session, eleve_id, enseignant)
    inscriptions.delier(session, eleve)
    session.commit()
    return _liens(session, eleve)


# --- Comptes parents -------------------------------------------------------------
# Le professeur crée le compte (e-mail + mot de passe provisoire, remis en main propre ou par la
# messagerie de l'établissement) ; aucun courriel n'est envoyé par PKP.


def _parents_vus(eleve: models.Eleve, enseignant: models.Enseignant) -> list[ParentVue]:
    return [parents.vue(p, enseignant.id) for p in sorted(eleve.parents, key=lambda p: p.email)]


@router.get("/eleves/{eleve_id}/parents", response_model=list[ParentVue])
def parents_eleve(eleve_id: int, enseignant: EnseignantCourant, session: SessionDB) -> list[ParentVue]:
    return _parents_vus(_mon_eleve(session, eleve_id, enseignant), enseignant)


@router.post("/eleves/{eleve_id}/parents", response_model=ParentCree, status_code=status.HTTP_201_CREATED)
def rattacher_parent(
    eleve_id: int, corps: ParentCreation, enseignant: EnseignantCourant, session: SessionDB
) -> ParentCree:
    """Crée le compte du parent (ou rattache un compte existant, pour un autre enfant) à cet élève.
    Le mot de passe provisoire n'est renvoyé qu'à la création : le parent le changera à sa première connexion."""
    eleve = _mon_eleve(session, eleve_id, enseignant)
    if len(eleve.parents) >= MAX_PARENTS_PAR_ELEVE and corps.email not in {p.email for p in eleve.parents}:
        raise HTTPException(422, f"Au plus {MAX_PARENTS_PAR_ELEVE} comptes parents par élève.")
    parent, provisoire = parents.rattacher(session, eleve, corps.email, f"Professeur : {enseignant.nom}")
    session.commit()
    return ParentCree(parent=parents.vue(parent, enseignant.id), mot_de_passe_provisoire=provisoire)


@router.delete("/eleves/{eleve_id}/parents/{parent_id}", response_model=list[ParentVue])
def detacher_parent(eleve_id: int, parent_id: int, enseignant: EnseignantCourant, session: SessionDB) -> list[ParentVue]:
    """Le parent ne suit plus cet élève ; son compte est supprimé s'il ne suit plus aucun enfant."""
    eleve = _mon_eleve(session, eleve_id, enseignant)
    parent = next((p for p in eleve.parents if p.id == parent_id), None)
    if parent is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Parent introuvable.")
    parents.detacher(session, eleve, parent, f"Professeur : {enseignant.nom}")
    session.commit()
    return _parents_vus(session.get(models.Eleve, eleve_id), enseignant)


@router.post("/parents/{parent_id}/mot-de-passe", response_model=ParentCree)
def reinitialiser_parent(parent_id: int, enseignant: EnseignantCourant, session: SessionDB) -> ParentCree:
    """Mot de passe oublié : nouveau mot de passe provisoire ; les sessions ouvertes du parent sont fermées.
    Réservé aux professeurs d'un de ses enfants."""
    parent = session.get(models.Parent, parent_id)
    if parent is None or not any(e.classe.enseignant_id == enseignant.id for e in parent.enfants):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Parent introuvable.")
    # Le mot de passe provisoire ouvre tout le compte : le professeur ne l'obtient que si le parent ne suit
    # que ses élèves. Sinon, rattacher l'adresse d'un parent à son élève suffirait à prendre son compte (#114).
    if not parents.suivi_seulement_par(parent, enseignant.id):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Ce parent suit aussi des enfants d'autres professeurs ou de l'établissement : "
            "demandez la réinitialisation à l'administrateur.",
        )
    provisoire = parents.reinitialiser(parent)
    # Issue #156 : tracé comme la même action d'un administrateur, dans le journal de l'association de ses élèves.
    # Association seulement si elle est unique ; sinon, journal du super administrateur seulement.
    associations = {e.classe.structure_code for e in parent.enfants}
    journal.noter(session, enseignant, "reinitialiser-mot-de-passe", "parent", parent.id, apres={"par": "professeur"},
                  structure=next(iter(associations)) if len(associations) == 1 else None)
    session.commit()
    return ParentCree(parent=parents.vue(parent, enseignant.id), mot_de_passe_provisoire=provisoire)


@router.get("/eleves/{eleve_id}/progression", response_model=list[ProgressionCompetence])
def progression(eleve_id: int, enseignant: EnseignantCourant, session: SessionDB) -> list[ProgressionCompetence]:
    return progression_eleve(session, _mon_eleve(session, eleve_id, enseignant))


@router.get("/eleves/{eleve_id}/historique", response_model=PageHistorique)
def historique(
    eleve_id: int, enseignant: EnseignantCourant, session: SessionDB, page: int = 1, erreurs: bool = False
) -> PageHistorique:
    """Suivi par le professeur : les réponses de son élève, avec les corrections."""
    return historique_reponses(session, _mon_eleve(session, eleve_id, enseignant), page, erreurs)


@router.get("/eleves/{eleve_id}/export")
def exporter_eleve(eleve_id: int, enseignant: EnseignantCourant, session: SessionDB) -> JSONResponse:
    """Droit d'accès et de portabilité (RGPD) : toutes les données d'un élève, en JSON."""
    return export_eleve(session, _mon_eleve(session, eleve_id, enseignant))


@router.delete("/classes/{classe_id}", status_code=status.HTTP_204_NO_CONTENT)
def supprimer_classe(classe_id: int, enseignant: EnseignantCourant, session: SessionDB) -> Response:
    """Fin d'année : supprime la classe, ses élèves, leurs séances et réponses. Le travail des enfants de
    famille est d'abord archivé sur leur fiche."""
    classe = _ma_classe(session, classe_id, enseignant)
    archives.archiver_classe(session, classe, archives.par_professeur(enseignant))
    for eleve in classe.eleves:
        inscriptions.delier(session, eleve)  # leurs autres parcours restent, sans ce lien
    session.delete(classe)
    parents.supprimer_orphelins(session)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/eleves/{eleve_id}", status_code=status.HTTP_204_NO_CONTENT)
def supprimer_eleve(eleve_id: int, enseignant: EnseignantCourant, session: SessionDB) -> Response:
    """Retire l'élève de la classe. Un enfant de famille garde une copie archivée de son travail ; sans enfant,
    c'est le droit à l'effacement (RGPD) : séances et réponses sont supprimées."""
    eleve = _mon_eleve(session, eleve_id, enseignant)
    archives.archiver_maths(session, eleve, archives.INSCRIPTION_RETIREE, archives.par_professeur(enseignant))
    inscriptions.delier(session, eleve)
    session.delete(eleve)
    parents.supprimer_orphelins(session)
    session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Banque de questions ----------------------------------------------------


@router.get("/competences", response_model=list[CompetenceInfo])
def competences(
    _: EnseignantCourant, session: SessionDB, matiere: Literal["maths", "francais"] | None = None
) -> list[CompetenceInfo]:
    requete = (
        select(models.Competence)
        .join(models.Chapitre)
        .order_by(models.Chapitre.niveau, models.Chapitre.parcours, models.Chapitre.ordre, models.Competence.ordre)
    )
    if matiere is not None:
        requete = requete.where(models.Chapitre.domaine_code.in_(permissions.domaines_de_la_matiere(matiere)))
    return [
        CompetenceInfo(
            id=c.id,
            code=c.code,
            libelle=c.libelle,
            chapitre=c.chapitre.titre,
            niveau=c.chapitre.niveau,
            parcours=c.chapitre.parcours,
        )
        for c in session.scalars(requete)
    ]


TAILLE_BANQUE = 50


@router.get("/banque", response_model=PageQuestionsEnseignant)
def banque(
    _: EnseignantCourant,
    session: SessionDB,
    matiere: Literal["maths", "francais"] = "maths",
    niveau: Niveau | None = None,
    competence_id: int | None = None,
    archivees: bool = False,
    q: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    taille: Annotated[int, Query(ge=1, le=TAILLE_BANQUE)] = TAILLE_BANQUE,
) -> PageQuestionsEnseignant:
    """Banque de questions de l'espace professeur, page par page et limitée à une matière (#329).

    Avant, `/enseignants/questions` renvoyait toute la banque (maths et français) d'un bloc : la page devenait
    très lente. Ordre scolaire : niveau, chapitre, compétence, difficulté.
    """
    filtres = [models.Chapitre.domaine_code.in_(permissions.domaines_de_la_matiere(matiere))]
    if not archivees:
        filtres.append(models.Question.archivee.is_(False))
    if niveau is not None:
        filtres.append(models.Chapitre.niveau == niveau)
    if competence_id is not None:
        filtres.append(models.Question.competence_id == competence_id)
    if q and q.strip():
        motif = f"%{q.strip().lower()}%"
        filtres.append(func.lower(models.Question.enonce).like(motif))
    base = select(models.Question).join(models.Competence).join(models.Chapitre).where(*filtres)
    total = session.scalar(select(func.count()).select_from(base.subquery())) or 0
    elements = session.scalars(
        base.order_by(
            models.Chapitre.niveau, models.Chapitre.ordre, models.Competence.ordre, models.Question.difficulte,
            models.Question.id,
        )
        .offset((page - 1) * taille)
        .limit(taille)
    ).all()
    return PageQuestionsEnseignant(
        total=total, page=page, taille=taille, elements=[QuestionEnseignant.model_validate(e) for e in elements]
    )


@router.get("/questions", response_model=list[QuestionEnseignant])
def questions(
    _: EnseignantCourant, session: SessionDB, competence_id: int | None = None, archivees: bool = False
) -> list[models.Question]:
    requete = select(models.Question).order_by(models.Question.competence_id, models.Question.difficulte, models.Question.id)
    if competence_id is not None:
        requete = requete.where(models.Question.competence_id == competence_id)
    if not archivees:
        requete = requete.where(models.Question.archivee.is_(False))
    return list(session.scalars(requete))
