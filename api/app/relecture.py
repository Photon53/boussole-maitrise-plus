"""Issue #73 — Relecture pédagogique externe : export Excel + PDF d'un lot, réimport contrôlé des avis (Claude).

Parcours V1 (sans portail externe) :
1. l'administrateur choisit un lot (matière, niveau, chapitre, statut, recherche) ; `creer_lot` fige un instantané
   (code, version = empreinte #29, statut initial de chaque question) conservé côté serveur dans le journal
   d'administration, et produit **depuis ce même instantané** un classeur Excel et un PDF de référence ;
2. le professeur lit le PDF et remplit les colonnes de revue du classeur ;
3. `analyser` relit le classeur sans rien écrire : décisions applicables, inchangées, refusées, en conflit ;
4. `analyser(..., appliquer=True)` écrit seulement les décisions applicables, chacune journalisée.

Garde-fous : le rapprochement se fait par lot + code + version, jamais par numéro de ligne ni page ; une question
modifiée ou revue par quelqu'un d'autre depuis l'export est en conflit ; une cellule de décision vide n'est pas une
décision ; « Non validée » exige une remarque ; les corrections proposées restent des suggestions ; rien n'est
publié automatiquement. Le classeur ne contient aucune donnée d'élève ni de compte, et aucune formule n'est
interprétée (tout est écrit et relu comme du texte).
"""

import json
import re
import secrets
import zipfile
from dataclasses import dataclass
from datetime import UTC, date, datetime
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

import reportlab
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Font, PatternFill, Protection
from openpyxl.worksheet.datavalidation import DataValidation
from pydantic import BaseModel
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from pkp_engine import Niveau, TypeQuestion

from app import contenu, journal, permissions
from app.db import models
from app.referentiel import StatutValidation

FORMAT = 1  # version du format du classeur : un classeur d'un autre format est refusé
QUESTIONS_MAX = 2500  # toute la banque d'un domaine tient dans un lot
TAILLE_MAX_MO = 5
ACTION_LOT = "creer-lot-relecture"
FEUILLE = "Relecture"
MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

DECISIONS = {
    "À valider": StatutValidation.A_VALIDER,
    "Validée": StatutValidation.VALIDEE,
    "Non validée": StatutValidation.A_CORRIGER,
}
LIBELLE_STATUT = {v: k for k, v in DECISIONS.items()}

# (clé, titre, largeur, colonne de revue ?)
COLONNES = [
    ("lot", "ID de lot", 22, False),
    ("code", "Code question", 24, False),
    ("version", "Version", 18, False),
    ("matiere", "Matière", 16, False),
    ("niveau", "Niveau", 8, False),
    ("chapitre", "Chapitre", 28, False),
    ("competence", "Compétence", 28, False),
    ("difficulte", "Difficulté", 9, False),
    ("type", "Type", 12, False),
    ("enonce", "Énoncé", 50, False),
    ("reponse", "Réponse attendue", 18, False),
    ("corrige", "Corrigé", 50, False),
    ("page", "Page PDF", 8, False),
    ("statut_initial", "Statut à l'export", 14, False),
    ("decision", "Décision", 14, True),
    ("remarque", "Remarque (obligatoire si non validée)", 40, True),
    ("correction_proposee", "Correction proposée", 40, True),
    ("validateur", "Référence du validateur", 22, True),
    ("date_revue", "Date de revue (AAAA-MM-JJ)", 14, True),
]
TITRES = {cle: titre for cle, titre, _, _ in COLONNES}


class RelectureInvalide(ValueError):
    pass


# --- Lot : sélection et instantané ---------------------------------------------------------------------------------

class Filtres(BaseModel):
    """Mêmes filtres que la banque d'exercices de l'administration (`lister_questions`)."""

    domaine: str | None = None
    niveau: Niveau | None = None
    chapitre_id: int | None = None
    type: TypeQuestion | None = None
    statut: StatutValidation | None = None
    q: str | None = None


def _empreinte(q: models.Question) -> str:
    return contenu.empreinte(q.type, q.enonce, q.solution, q.forme, q.correction, q.gabarit)


def selection(session: Session, admin: models.Enseignant, f: Filtres) -> tuple[list[models.Question], int]:
    """Questions du lot (non archivées, dans le périmètre de validation de l'administrateur) et nombre de questions
    sans code écartées : sans identifiant stable, une question ne s'exporte pas."""
    conditions = [models.Question.archivee.is_(False)]
    if f.domaine:
        conditions.append(models.Chapitre.domaine_code == f.domaine)
    if f.niveau:
        conditions.append(models.Chapitre.niveau == f.niveau)
    if f.chapitre_id is not None:
        conditions.append(models.Chapitre.id == f.chapitre_id)
    if f.type is not None:
        conditions.append(models.Question.type == f.type)
    if f.statut is not None:
        conditions.append(models.Question.statut_validation == f.statut)
    if f.q and f.q.strip():
        motif = f"%{f.q.strip().lower()}%"
        conditions.append(or_(func.lower(models.Question.enonce).like(motif), func.lower(models.Question.code).like(motif)))
    domaines = permissions.domaines_valides(admin)
    conditions.append(models.Chapitre.domaine_code.in_(domaines))
    requete = (
        select(models.Question).join(models.Competence).join(models.Chapitre).where(*conditions)
        .options(selectinload(models.Question.competence).selectinload(models.Competence.chapitre))
        .order_by(models.Chapitre.domaine_code, models.Chapitre.niveau, models.Chapitre.ordre, models.Competence.ordre,
                  models.Question.difficulte, models.Question.code, models.Question.id)
    )
    toutes = list(session.scalars(requete))
    return [q for q in toutes if q.code], sum(1 for q in toutes if not q.code)


def _nouveau_code_lot(numero: int) -> str:
    return f"REL-{numero}-{secrets.token_hex(4).upper()}"


def lot_enregistre(session: Session, code_lot: str) -> dict:
    """Instantané conservé à l'export ; refuse un lot inconnu ou altéré."""
    m = re.fullmatch(r"REL-(\d{1,12})-[0-9A-F]{8}", code_lot or "")
    entree = session.get(models.JournalAdmin, int(m.group(1))) if m else None
    if entree is None or entree.action != ACTION_LOT or (entree.apres or {}).get("lot") != code_lot:
        raise RelectureInvalide(f"Lot « {code_lot} » inconnu : partez d'un classeur exporté par Boussole.")
    return entree.apres


@dataclass
class Lot:
    code: str
    questions: list[models.Question]
    pages: dict[str, int]
    sans_code: int
    pdf: bytes
    xlsx: bytes

    def archive_zip(self) -> bytes:
        tampon = BytesIO()
        with zipfile.ZipFile(tampon, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr(f"{self.code}.xlsx", self.xlsx)
            z.writestr(f"{self.code}.pdf", self.pdf)
            z.writestr("LISEZMOI.txt", _lisez_moi(self))
        return tampon.getvalue()


def creer_lot(session: Session, admin: models.Enseignant, f: Filtres) -> Lot:
    questions, sans_code = selection(session, admin, f)
    if not questions:
        raise RelectureInvalide("Aucune question à code dans cette sélection.")
    if len(questions) > QUESTIONS_MAX:
        raise RelectureInvalide(f"{len(questions)} questions : au plus {QUESTIONS_MAX} par lot, affinez la sélection.")
    instantane = [
        {"id": q.id, "code": q.code, "version": _empreinte(q), "statut": q.statut_validation.value,
         "valide_par": q.valide_par, "valide_le": q.valide_le.isoformat() if q.valide_le else None}
        for q in questions
    ]
    entree = models.JournalAdmin(admin_id=admin.id, action=ACTION_LOT, objet="lot_relecture", apres={})
    session.add(entree)
    session.flush()  # numéro du lot
    code_lot = _nouveau_code_lot(entree.id)
    entree.apres = {
        "lot": code_lot, "format": FORMAT, "filtres": f.model_dump(mode="json", exclude_none=True),
        "sans_code": sans_code, "questions": instantane,
    }
    versions = {i["code"]: i["version"] for i in instantane}
    pdf, pages = _pdf(code_lot, questions, versions)
    xlsx = _classeur(code_lot, questions, versions, pages)
    session.commit()
    return Lot(code_lot, questions, pages, sans_code, pdf, xlsx)


def _lisez_moi(lot: Lot) -> str:
    return (
        f"Lot de relecture {lot.code} — {len(lot.questions)} question(s), format {FORMAT}.\n\n"
        "1. Lire les questions dans le PDF : chaque bloc porte son code et sa version.\n"
        "2. Dans le classeur, remplir seulement les colonnes de revue (fond jaune) : Décision, Remarque, Correction\n"
        "   proposée, Référence du validateur, Date de revue. Une décision vide = pas d'avis.\n"
        "   « Non validée » exige une remarque. Ne pas modifier les autres colonnes.\n"
        "3. Renvoyer le classeur (.xlsx) à l'administrateur, qui l'importera.\n\n"
        "Les formules mathématiques sont écrites en notation LaTeX, entre $ … $.\n"
        + (f"\n{lot.sans_code} question(s) sans code ont été écartées du lot (créées dans l'interface).\n" if lot.sans_code else "")
    )


# --- Textes communs ------------------------------------------------------------------------------------------------

def _corrige(q: models.Question) -> list[tuple[str, str]]:
    """Le corrigé dans l'ordre d'affichage (gabarit #27) ; liste vide s'il manque."""
    c = q.correction or {}
    parties: list[tuple[str, str]] = []
    for cle, titre in (("rappel", "Rappel"), ("formule", "Formule"), ("conditions", "Conditions"), ("methode", "Méthode")):
        if c.get(cle):
            parties.append((titre, str(c[cle])))
    for i, etape in enumerate(c.get("etapes") or [], start=1):
        parties.append((f"Étape {i}", str(etape)))
    for cle, titre in (("resultat", "Résultat"), ("verification", "Vérification"), ("autre_methode", "Autre méthode")):
        if c.get(cle):
            parties.append((titre, str(c[cle])))
    for e in c.get("erreurs_frequentes") or []:
        parties.append(("Erreur fréquente", str(e)))
    return parties


def _contexte(q: models.Question) -> dict[str, str]:
    ch = q.competence.chapitre
    return {
        "matiere": permissions.LIBELLES.get(ch.domaine_code, ch.domaine_code),
        "niveau": ch.niveau.value,
        "chapitre": ch.titre,
        "competence": q.competence.libelle,
    }


# --- PDF de référence ----------------------------------------------------------------------------------------------

_POLICES = Path(reportlab.__file__).parent / "fonts"
try:  # Vera (livrée avec reportlab) : accents et symboles courants, mieux que Helvetica (WinAnsi)
    pdfmetrics.registerFont(TTFont("Vera", _POLICES / "Vera.ttf"))
    pdfmetrics.registerFont(TTFont("Vera-Bold", _POLICES / "VeraBd.ttf"))
    POLICE, POLICE_GRAS = "Vera", "Vera-Bold"
except Exception:  # pragma: no cover — reportlab sans ses polices
    POLICE, POLICE_GRAS = "Helvetica", "Helvetica-Bold"

NAVY = colors.HexColor("#183153")
ROUGE = colors.HexColor("#B42318")
CORPS = ParagraphStyle("rel-corps", fontName=POLICE, fontSize=9.5, leading=13)
REF = ParagraphStyle("rel-ref", parent=CORPS, fontName=POLICE_GRAS, textColor=NAVY, fontSize=10.5, spaceBefore=8)
DOUX = ParagraphStyle("rel-doux", parent=CORPS, textColor=colors.HexColor("#555555"), fontSize=8.5)
ETIQ = ParagraphStyle("rel-etiq", parent=CORPS, leftIndent=0.4 * cm)
ALERTE = ParagraphStyle("rel-alerte", parent=CORPS, textColor=ROUGE, fontName=POLICE_GRAS)


def _p(texte: str, style=CORPS) -> Paragraph:
    return Paragraph(escape(texte).replace("\n", "<br/>"), style)


class _Document(SimpleDocTemplate):
    """Note la page où s'imprime l'en-tête (code · version) de chaque question : référence « Page PDF »."""

    def __init__(self, *args, pages: dict[str, int], **kwargs):
        super().__init__(*args, **kwargs)
        self.pages = pages

    def afterFlowable(self, flowable):
        if code := getattr(flowable, "code_relecture", None):
            self.pages[code] = self.page


def _pdf(code_lot: str, questions: list[models.Question], versions: dict[str, str]) -> tuple[bytes, dict[str, int]]:
    pages: dict[str, int] = {}
    flux: list = [
        _p(f"Relecture pédagogique — lot {code_lot}", ParagraphStyle("t", parent=REF, fontSize=15, leading=19)),
        _p(f"{len(questions)} question(s). Les formules sont en notation LaTeX ($ … $). Chaque bloc porte le code "
           "et la version de la question, identiques dans le classeur Excel.", DOUX),
        Spacer(1, 0.3 * cm),
    ]
    for q in questions:
        ctx = _contexte(q)
        entete = _p(f"{q.code} · version {versions[q.code]}", REF)
        entete.code_relecture = q.code
        entete.keepWithNext = True
        flux += [
            entete,
            _p(f"{ctx['matiere']} · {ctx['niveau']} · {ctx['chapitre']} · {ctx['competence']} · difficulté "
               f"{q.difficulte} · {q.type.value}", DOUX),
            _p(q.enonce),
        ]
        if q.forme:
            flux.append(_p(f"Forme exigée : {q.forme.value}", ETIQ))
        if q.gabarit:
            flux.append(_p("Valeurs variables : " + json.dumps(q.gabarit.get("parametres", {}), ensure_ascii=False), ETIQ))
        flux.append(_p(f"Réponse attendue : {q.solution}", ETIQ))
        parties = _corrige(q)
        if not parties:
            flux.append(_p("Corrigé absent : à signaler dans la remarque.", ALERTE))
        flux += [_p(f"{titre} : {texte}", ETIQ) for titre, texte in parties]
        flux.append(Spacer(1, 0.25 * cm))

    def pied(canv, doc):
        canv.saveState()
        canv.setFont(POLICE, 8)
        canv.setFillColor(colors.HexColor("#555555"))
        canv.drawString(1.8 * cm, 1.1 * cm, f"Lot {code_lot}")
        canv.drawRightString(A4[0] - 1.8 * cm, 1.1 * cm, f"Page {doc.page}")
        canv.restoreState()

    tampon = BytesIO()
    doc = _Document(tampon, pages=pages, pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=1.6 * cm,
                            bottomMargin=1.8 * cm, title=f"Relecture {code_lot}", author="Boussole Maîtrise+")
    doc.build(flux, onFirstPage=pied, onLaterPages=pied)
    return tampon.getvalue(), pages


# --- Classeur Excel ------------------------------------------------------------------------------------------------

def _texte_cellule(cellule, valeur) -> None:
    """Toujours du texte : un énoncé commençant par « = » n'est jamais une formule (#73)."""
    cellule.value = "" if valeur is None else str(valeur)
    cellule.data_type = "s"


def _classeur(code_lot: str, questions: list[models.Question], versions: dict[str, str], pages: dict[str, int]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = FEUILLE
    jaune = PatternFill("solid", fgColor="FFF4C2")
    for j, (cle, titre, largeur, revue) in enumerate(COLONNES, start=1):
        c = ws.cell(row=1, column=j)
        _texte_cellule(c, titre)
        c.font = Font(bold=True)
        c.alignment = Alignment(wrap_text=True, vertical="top")
        if revue:
            c.fill = jaune
        ws.column_dimensions[c.column_letter].width = largeur
    for i, q in enumerate(questions, start=2):
        valeurs = {
            "lot": code_lot, "code": q.code, "version": versions[q.code], **_contexte(q),
            "difficulte": q.difficulte, "type": q.type.value, "enonce": q.enonce, "reponse": q.solution,
            "corrige": "\n".join(f"{t} : {x}" for t, x in _corrige(q)) or "CORRIGÉ ABSENT",
            "page": pages.get(q.code, ""), "statut_initial": LIBELLE_STATUT[q.statut_validation],
        }
        for j, (cle, _, _, revue) in enumerate(COLONNES, start=1):
            c = ws.cell(row=i, column=j)
            _texte_cellule(c, valeurs.get(cle, ""))
            c.alignment = Alignment(wrap_text=True, vertical="top")
            if revue:
                c.fill = jaune
                c.protection = Protection(locked=False)
    derniere = len(questions) + 1
    choix = DataValidation(type="list", formula1='"' + ",".join(DECISIONS) + '"', allow_blank=True)
    choix.error, choix.errorTitle = "Choisir À valider, Validée ou Non validée.", "Décision"
    ws.add_data_validation(choix)
    lettre_decision = ws.cell(row=1, column=[c[0] for c in COLONNES].index("decision") + 1).column_letter
    choix.add(f"{lettre_decision}2:{lettre_decision}{derniere}")
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = f"A1:{ws.cell(row=1, column=len(COLONNES)).column_letter}{derniere}"
    # Protection de confort (sans mot de passe) : les contrôles réels se font au réimport.
    ws.protection.sheet = True
    ws.protection.autoFilter = False
    ws.protection.sort = False
    infos = wb.create_sheet("Lot")
    for ligne in (("Lot", code_lot), ("Format", str(FORMAT)), ("Questions", str(len(questions))),
                  ("Exporté le", datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC"))):
        infos.append(list(ligne))
    tampon = BytesIO()
    wb.save(tampon)
    return tampon.getvalue()


# --- Réimport : analyse puis application ---------------------------------------------------------------------------

class LigneAnalyse(BaseModel):
    ligne: int
    code: str
    decision: str | None = None
    etat: str  # applicable | inchangee | refusee | conflit
    motif: str | None = None


class RapportRelecture(BaseModel):
    lot: str
    applicables: int = 0
    inchangees: int = 0
    refusees: int = 0
    conflits: int = 0
    sans_decision: int = 0
    appliquees: int = 0
    lignes: list[LigneAnalyse] = []


@dataclass
class _Avis:
    ligne: int
    code: str
    version: str
    lot: str
    decision: str
    remarque: str
    correction_proposee: str
    validateur: str
    date_revue: str


def _txt(v) -> str:
    if v is None:
        return ""
    if isinstance(v, datetime):
        return v.date().isoformat()
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return str(v).strip()


DECOMPRESSE_MAX_MO = 60  # un lot complet décompressé pèse quelques Mo : au-delà, archive suspecte


def lire_classeur(contenu_xlsx: bytes) -> list[_Avis]:
    if len(contenu_xlsx) > TAILLE_MAX_MO * 1024 * 1024:
        raise RelectureInvalide(f"Fichier trop lourd (au plus {TAILLE_MAX_MO} Mo).")
    try:
        with zipfile.ZipFile(BytesIO(contenu_xlsx)) as z:
            if sum(i.file_size for i in z.infolist()) > DECOMPRESSE_MAX_MO * 1024 * 1024:
                raise RelectureInvalide("Classeur anormalement volumineux une fois décompressé.")
        wb = load_workbook(BytesIO(contenu_xlsx), read_only=True, data_only=False)
    except RelectureInvalide:
        raise
    except Exception as e:
        raise RelectureInvalide("Ce fichier n'est pas un classeur Excel (.xlsx) exporté par Boussole.") from e
    try:
        return _lire_feuille(wb)
    except RelectureInvalide:
        raise
    except Exception as e:  # XML de feuille abîmé, lu au fil de l'itération
        raise RelectureInvalide("Classeur illisible : repartez du classeur exporté.") from e
    finally:
        wb.close()


def _lire_feuille(wb) -> list[_Avis]:
    if FEUILLE not in wb.sheetnames:
        raise RelectureInvalide(f"Feuille « {FEUILLE} » absente : partez du classeur exporté.")
    lignes = wb[FEUILLE].iter_rows(values_only=True)
    entetes = [_txt(t) for t in (next(lignes, None) or ())]
    index = {}
    for cle, titre in TITRES.items():
        if titre not in entetes:
            raise RelectureInvalide(f"Colonne « {titre} » absente : ne pas renommer les colonnes du classeur.")
        index[cle] = entetes.index(titre)
    avis = []
    for numero, valeurs in enumerate(lignes, start=2):
        if numero > QUESTIONS_MAX + 1:
            raise RelectureInvalide(f"Plus de {QUESTIONS_MAX} lignes : ce n'est pas un classeur de lot.")
        v = {cle: _txt(valeurs[i]) if i < len(valeurs) else "" for cle, i in index.items()}
        if not v["code"] and not v["lot"]:  # ligne hors du tableau (note, ligne vide) : ignorée
            continue
        avis.append(_Avis(numero, v["code"], v["version"], v["lot"], v["decision"], v["remarque"],
                          v["correction_proposee"], v["validateur"], v["date_revue"]))
    return avis


def _juger(session: Session, admin: models.Enseignant, a: _Avis, attendu: dict | None, doublons: set[str]):
    """(état, motif, cible) d'un avis : seul « applicable » s'écrit."""
    if a.code in doublons:
        return "refusee", "code présent sur plusieurs lignes : garder une seule ligne", None
    if attendu is None:
        return "refusee", "code absent de ce lot", None
    if a.version != attendu["version"]:
        return "refusee", "version modifiée dans le fichier", None
    if a.decision not in DECISIONS:
        return "refusee", f"décision « {a.decision} » inconnue (À valider, Validée ou Non validée)", None
    cible = DECISIONS[a.decision]
    q = session.get(models.Question, attendu["id"])
    if q is None or q.code != a.code:
        return "refusee", "question introuvable", None
    if q.archivee:
        return "refusee", "question archivée depuis l'export", None
    if _empreinte(q) != attendu["version"]:
        return "conflit", "question modifiée depuis l'export : l'avis porte sur une ancienne version", None
    if cible is not StatutValidation.A_VALIDER and not a.validateur:
        return "refusee", "référence du validateur manquante", None
    if len(a.validateur) > 100:
        return "refusee", "référence du validateur trop longue (100 caractères au plus)", None
    if cible is StatutValidation.A_CORRIGER and not a.remarque:
        return "refusee", "remarque obligatoire pour « Non validée »", None
    if a.date_revue:
        try:
            if date.fromisoformat(a.date_revue[:10]) > date.today():
                return "refusee", "date de revue dans le futur", None
        except ValueError:
            return "refusee", "date de revue illisible (AAAA-MM-JJ)", None
    if q.statut_validation is cible and (cible is StatutValidation.A_VALIDER or q.valide_par == a.validateur):
        return "inchangee", None, cible
    if q.statut_validation.value != attendu["statut"]:
        return "conflit", (f"statut changé depuis l'export ({LIBELLE_STATUT[StatutValidation(attendu['statut'])]} → "
                           f"{LIBELLE_STATUT[q.statut_validation]}) : décision concurrente à trancher"), None
    if (q.valide_par, q.valide_le.isoformat() if q.valide_le else None) != (attendu["valide_par"], attendu["valide_le"]):
        return "conflit", "question revue par quelqu'un d'autre depuis l'export : décision concurrente à trancher", None
    ch = q.competence.chapitre
    if refus := permissions.refus_validation(admin, ch.domaine_code, ch.niveau.value):
        return "refusee", refus, None
    if cible is StatutValidation.VALIDEE:  # règles E0.2, comme `contenu._verifier_correction`
        if not q.correction:
            return "refusee", "pas de validation sans corrigé détaillé (règle E0.2) : signaler le manque en remarque", None
        if q.auteur and q.auteur.strip().lower() == a.validateur.strip().lower():
            return "refusee", "le validateur est l'auteur de la question (règle E0.2)", None
    return "applicable", None, cible


COMPTEURS = {"applicable": "applicables", "inchangee": "inchangees", "refusee": "refusees", "conflit": "conflits"}


def analyser(session: Session, admin: models.Enseignant, contenu_xlsx: bytes, *, appliquer: bool = False) -> RapportRelecture:
    avis = lire_classeur(contenu_xlsx)
    lots = {a.lot for a in avis}
    if len(lots) != 1:
        raise RelectureInvalide("Le classeur doit porter un seul ID de lot, celui de l'export.")
    code_lot = lots.pop()
    lot = lot_enregistre(session, code_lot)
    if lot.get("format") != FORMAT:
        raise RelectureInvalide("Classeur d'un autre format : exporter un nouveau lot.")
    attendus = {i["code"]: i for i in lot["questions"]}
    vus: dict[str, int] = {}
    for a in avis:
        vus[a.code] = vus.get(a.code, 0) + 1
    doublons = {c for c, n in vus.items() if n > 1}
    rapport = RapportRelecture(lot=code_lot)
    a_ecrire = []
    for a in avis:
        if not a.decision:
            rapport.sans_decision += 1
            continue
        etat, motif, cible = _juger(session, admin, a, attendus.get(a.code), doublons)
        rapport.lignes.append(LigneAnalyse(ligne=a.ligne, code=a.code, decision=a.decision, etat=etat, motif=motif))
        compteur = COMPTEURS[etat]
        setattr(rapport, compteur, getattr(rapport, compteur) + 1)
        if etat == "applicable":
            a_ecrire.append((a, attendus[a.code], cible))
    if appliquer:
        for a, attendu, cible in a_ecrire:
            _appliquer(session, admin, code_lot, a, attendu, cible)
        if a_ecrire:
            journal.noter(session, admin, "importer-relecture", "lot_relecture", None,
                          apres={"lot": code_lot, "decisions_appliquees": len(a_ecrire)})
        session.commit()
        rapport.appliquees = len(a_ecrire)
    return rapport


def _appliquer(session: Session, admin: models.Enseignant, code_lot: str, a: _Avis, attendu: dict, cible) -> None:
    q = session.get(models.Question, attendu["id"])
    avant = journal.instantane(q, ("statut_validation", "valide_par", "valide_le"))
    q.statut_validation = cible
    if cible is StatutValidation.A_VALIDER:
        q.valide_par, q.valide_le = None, None
    else:
        q.valide_par = a.validateur[:100]
        q.valide_le = date.fromisoformat(a.date_revue[:10]) if a.date_revue else date.today()
    q.modifiee_admin_le = datetime.now(UTC)
    apres = journal.instantane(q, ("statut_validation", "valide_par", "valide_le"))
    apres |= {"lot": code_lot, "version": attendu["version"], "source": "relecture-externe",
              "validateur_declare": a.validateur or None, "date_revue_declaree": a.date_revue or None}
    if a.remarque:
        apres["remarque"] = a.remarque[:2000]
        if cible is StatutValidation.A_CORRIGER:
            apres["motif"] = a.remarque[:2000]  # affiché à l'auteur comme un motif saisi à l'écran (#231)
    if a.correction_proposee:
        apres["correction_proposee"] = a.correction_proposee[:4000]  # suggestion : jamais appliquée au contenu
    journal.noter(session, admin, "valider", "question", q.id, avant, apres)


# --- Audit des codes (première étape obligatoire de #73) -----------------------------------------------------------

class AuditCodes(BaseModel):
    total: int
    avec_code: int
    sans_code: int
    codes_en_double: list[str]
    codes_invalides: list[str]
    par_domaine: dict[str, dict[str, int]]


def audit_codes(session: Session) -> AuditCodes:
    """Bilan chiffré des identifiants de la banque (questions non archivées) de l'instance."""
    lignes = session.execute(
        select(models.Question.code, models.Chapitre.domaine_code).select_from(models.Question)
        .join(models.Competence, models.Question.competence_id == models.Competence.id)
        .join(models.Chapitre, models.Competence.chapitre_id == models.Chapitre.id).where(models.Question.archivee.is_(False))
    ).all()
    codes = [c for c, _ in lignes if c]
    vus: dict[str, int] = {}
    for c in codes:
        vus[c] = vus.get(c, 0) + 1
    par_domaine: dict[str, dict[str, int]] = {}
    for c, d in lignes:
        p = par_domaine.setdefault(d, {"total": 0, "avec_code": 0, "sans_code": 0})
        p["total"] += 1
        p["avec_code" if c else "sans_code"] += 1
    motif = re.compile(r"^[A-Z0-9][A-Z0-9-]{1,59}$")
    return AuditCodes(
        total=len(lignes), avec_code=len(codes), sans_code=len(lignes) - len(codes),
        codes_en_double=sorted(c for c, n in vus.items() if n > 1),
        codes_invalides=sorted(c for c in codes if not motif.match(c)),
        par_domaine=par_domaine,
    )
