"""Issue #29 — Rapatrier dans le dépôt les validations pédagogiques faites dans une instance (Claude).

Les validations saisies dans l'application restent dans la base de l'instance (pilote, DEV…). Pour qu'elles
atteignent la production, elles passent par le dépôt : la production les reçoit à l'import du contenu, rejoué à
chaque déploiement, après relecture d'une PR. Aucune base n'écrit dans une autre.

Usage, depuis `api/` :
    python -m app.validations exporter --sortie ../validations-pilote.csv   # lecture seule de la base configurée
    python -m app.validations rapatrier ../validations-pilote.csv --correspondance ../noms-validateurs.yaml  # simulation
    python -m app.validations rapatrier ../validations-pilote.csv --correspondance ../noms-validateurs.yaml --ecrire

L'export ne lit que des questions (aucun compte, aucun résultat d'élève) mais contient les noms des validateurs :
ce fichier ne se versionne pas (`validations*.csv` et `noms-validateurs*.yaml` sont ignorés par Git). Le dépôt étant public, `rapatrier` remplace chaque nom par le libellé choisi dans
la table de correspondance (`Nom dans l'application: Libellé publié`) ; un nom absent de la table bloque ses
questions. Une validation n'est reportée que si le contenu relu sur l'instance est identique au dépôt (même
empreinte, voir `app.contenu.empreinte`) ; sinon la question est signalée en conflit et rien n'est écrit pour elle.

Instance trop ancienne pour cette commande : le même fichier s'obtient en SQL (PostgreSQL), voir
docs/VALIDATIONS-ENTRE-ENVIRONNEMENTS.md.
"""

import argparse
import csv
import json
import re
import sys
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import yaml
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import contenu
from app.db import models
from app.referentiel import StatutValidation

COLONNES = (
    "code", "statut_validation", "valide_par", "valide_le",
    "type", "forme", "enonce", "solution", "correction", "gabarit", "modifiee_admin_le",
)


# --- Export (instance source, lecture seule) ----------------------------------------------------------------------

def exporter(session: Session, sortie) -> int:
    """Écrit en CSV les questions à code dont le statut n'est plus « à valider ». Ne modifie rien."""
    requete = (
        select(models.Question)
        .where(models.Question.code.is_not(None), models.Question.statut_validation != StatutValidation.A_VALIDER)
        .order_by(models.Question.code)
    )
    ecrivain = csv.DictWriter(sortie, fieldnames=COLONNES, lineterminator="\n")
    ecrivain.writeheader()
    n = 0
    for q in session.scalars(requete):
        ecrivain.writerow({
            "code": q.code,
            "statut_validation": q.statut_validation.value,
            "valide_par": q.valide_par or "",
            "valide_le": q.valide_le.isoformat() if q.valide_le else "",
            "type": q.type.value,
            "forme": q.forme.value if q.forme else "",
            "enonce": q.enonce,
            "solution": q.solution,
            "correction": json.dumps(q.correction, ensure_ascii=False) if q.correction else "",
            "gabarit": json.dumps(q.gabarit, ensure_ascii=False) if q.gabarit else "",
            "modifiee_admin_le": q.modifiee_admin_le.isoformat() if q.modifiee_admin_le else "",
        })
        n += 1
    return n


# --- Rapatriement (dépôt) -----------------------------------------------------------------------------------------

class ExportInvalide(Exception):
    pass


@dataclass
class LigneExport:
    code: str
    statut: StatutValidation
    par: str | None
    le: date | None
    empreinte: str


def lire_export(chemin: Path) -> list[LigneExport]:
    """Lit un export CSV (commande `exporter` ou requête SQL documentée) ; refuse un fichier ambigu."""
    with chemin.open(encoding="utf-8-sig", newline="") as f:
        lecteur = csv.DictReader(f)
        manquantes = set(COLONNES) - {"modifiee_admin_le"} - set(lecteur.fieldnames or ())
        if manquantes:
            raise ExportInvalide(f"colonnes absentes de l'export : {', '.join(sorted(manquantes))}")
        lignes, vus, erreurs = [], set(), []
        for numero, brut in enumerate(lecteur, start=2):
            code = (brut["code"] or "").strip()
            try:
                if not code:
                    raise ValueError("code vide")
                if code in vus:
                    raise ValueError(f"code {code} présent plusieurs fois")
                vus.add(code)
                lignes.append(LigneExport(
                    code=code,
                    statut=StatutValidation(brut["statut_validation"].strip()),
                    par=(brut["valide_par"] or "").strip() or None,
                    le=date.fromisoformat(brut["valide_le"].strip()) if (brut["valide_le"] or "").strip() else None,
                    empreinte=contenu.empreinte(
                        brut["type"].strip(), brut["enonce"], brut["solution"], (brut["forme"] or "").strip() or None,
                        json.loads(brut["correction"]) if (brut["correction"] or "").strip() else None,
                        json.loads(brut["gabarit"]) if (brut["gabarit"] or "").strip() else None,
                    ),
                ))
            except (ValueError, KeyError, AttributeError) as exc:  # json.JSONDecodeError hérite de ValueError
                erreurs.append(f"ligne {numero} : {exc}")
    if erreurs:
        raise ExportInvalide("export refusé :\n" + "\n".join(erreurs))
    return lignes


def lire_correspondance(chemin: Path) -> dict[str, str]:
    """Table « nom dans l'application → libellé publié dans le dépôt » (YAML, une entrée par ligne)."""
    donnees = yaml.safe_load(chemin.read_text(encoding="utf-8")) or {}
    if not isinstance(donnees, dict) or not all(isinstance(k, str) and isinstance(v, str) and v.strip()
                                                for k, v in donnees.items()):
        raise ExportInvalide("correspondance : attendu « Nom dans l'application: Libellé publié », un par ligne")
    table: dict[str, str] = {}
    for nom, libelle in donnees.items():
        cle = nom.strip().lower()
        if cle in table:
            raise ExportInvalide(f"correspondance : « {nom} » figure deux fois (majuscules ignorées)")
        table[cle] = libelle.strip()
    return table


@dataclass
class Bilan:
    reportees: list[str] = field(default_factory=list)
    deja_a_jour: list[str] = field(default_factory=list)
    conflits_contenu: list[str] = field(default_factory=list)  # contenu relu ≠ contenu du dépôt
    conflits_validation: list[str] = field(default_factory=list)  # le dépôt porte déjà une autre validation
    inconnues: list[str] = field(default_factory=list)  # code absent du dépôt
    incompletes: list[str] = field(default_factory=list)  # validée sans validateur ou sans date
    refusees: dict[str, str] = field(default_factory=dict)  # code → règle E0.2 non respectée dans le dépôt
    noms_sans_correspondance: dict[str, list[str]] = field(default_factory=dict)  # nom → codes bloqués

    def __str__(self) -> str:
        lignes = [f"Validations reportées dans le dépôt : {len(self.reportees)}",
                  f"Déjà à jour : {len(self.deja_a_jour)}"]
        for titre, codes in (
            ("Conflit : contenu de l'instance différent du dépôt (à faire relire ou à reporter d'abord)", self.conflits_contenu),
            ("Conflit : le dépôt porte déjà une autre validation", self.conflits_validation),
            ("Code absent du dépôt", self.inconnues),
            ("Validation incomplète (validateur ou date manquants)", self.incompletes),
        ):
            if codes:
                lignes.append(f"{titre} : {len(codes)} — {', '.join(codes)}")
        for code, motif in self.refusees.items():
            lignes.append(f"Refusée (règle E0.2) : {code} — {motif}")
        for nom, codes in self.noms_sans_correspondance.items():
            # Sortie locale (console du propriétaire) : le nom aide à compléter la table, il n'est écrit nulle part.
            lignes.append(f"Validateur « {nom} » absent de la table de correspondance : {len(codes)} question(s) — {', '.join(codes)}")
        return "\n".join(lignes)


def _bloc_validation(statut: StatutValidation, par: str, le: date, empreinte: str, indentation: str) -> list[str]:
    return [
        f"{indentation}validation:\n",
        f"{indentation}  statut: {statut.value}\n",
        f"{indentation}  par: {json.dumps(par, ensure_ascii=False)}\n",
        f"{indentation}  le: {le.isoformat()}\n",
        f"{indentation}  empreinte: '{empreinte}'\n",
    ]


def _indentation(ligne: str) -> int:
    return len(ligne) - len(ligne.lstrip(" "))


def _regle_e02(q: contenu.QuestionYaml, v: contenu.ValidationYaml) -> str | None:
    """Règles E0.2 qu'une validation « validee » doit respecter dans le dépôt (comme `contenu._verifier_correction`,
    appliquées ici aussi aux questions à gabarit) : corrigé, auteur, relecteur différent de l'auteur."""
    if v.statut is not StatutValidation.VALIDEE:
        return None
    if q.correction is None:
        return "pas de correction détaillée dans le dépôt"
    if q.auteur is None:
        return "pas d'`auteur` dans le dépôt"
    if v.par.strip().lower() == q.auteur.strip().lower():
        return "le libellé du relecteur est celui de l'auteur"
    return None


def remplacer_validation(lignes: list[str], code: str, statut, par: str, le: date, empreinte: str) -> list[str]:
    """Insère (ou remplace) le bloc `validation:` de la question `code`, sans toucher au reste du fichier.

    Format attendu (celui du dépôt) : question en style bloc, `- code: CODE` sur sa propre ligne.
    """
    motif = re.compile(rf"^( *)- code: ['\"]?{re.escape(code)}['\"]?\s*(#.*)?$")
    debuts = [i for i, ligne in enumerate(lignes) if motif.match(ligne.rstrip("\n"))]
    if len(debuts) != 1:
        raise ExportInvalide(f"{code} : question introuvable sous la forme « - code: {code} » (style bloc)")
    debut = debuts[0]
    tiret = _indentation(lignes[debut])
    bloc = _bloc_validation(statut, par, le, empreinte, " " * (tiret + 2))
    fin = debut + 1
    while fin < len(lignes) and (not lignes[fin].strip() or _indentation(lignes[fin]) > tiret):
        fin += 1
    while fin - 1 > debut and not lignes[fin - 1].strip():  # lignes vides finales : hors de la question
        fin -= 1
    cle = tiret + 2
    # Ancien bloc `validation:` éventuel : la clé et ses lignes plus indentées.
    corps = list(range(debut + 1, fin))
    ancien = [i for i in corps if _indentation(lignes[i]) == cle and lignes[i].lstrip().startswith("validation:")]
    if ancien:
        a = ancien[0]
        b = a + 1
        while b < fin and (not lignes[b].strip() or _indentation(lignes[b]) > cle):
            b += 1
        return lignes[:a] + bloc + lignes[b:]
    if not lignes[fin - 1].endswith("\n"):  # dernière ligne du fichier sans fin de ligne
        lignes = [*lignes[:fin - 1], lignes[fin - 1] + "\n", *lignes[fin:]]
    return lignes[:fin] + bloc + lignes[fin:]


def rapatrier(export: list[LigneExport], correspondance: dict[str, str], dossier: Path, *, ecrire: bool) -> Bilan:
    """Reporte dans les YAML les validations de l'export dont le contenu est identique au dépôt.

    Simulation par défaut. Avec `ecrire`, les fichiers sont modifiés puis rechargés : si le contenu ne se vérifie
    plus ou si une validation n'est pas relue telle qu'écrite, tous les fichiers reprennent leur état d'origine.
    """
    fichiers = contenu.charger(dossier)
    questions = {q.code: (chemin, q) for chemin, f in fichiers for c in f.competences for q in c.questions}
    bilan = Bilan()
    a_ecrire: dict[Path, list[tuple[str, contenu.ValidationYaml]]] = {}
    for ligne in export:
        if ligne.statut is StatutValidation.A_VALIDER:
            continue
        if ligne.code not in questions:
            bilan.inconnues.append(ligne.code)
            continue
        chemin, q = questions[ligne.code]
        if ligne.empreinte != q.empreinte():
            bilan.conflits_contenu.append(ligne.code)
            continue
        if ligne.par is None or ligne.le is None:
            bilan.incompletes.append(ligne.code)
            continue
        publie = correspondance.get(ligne.par.lower())
        if publie is None:
            bilan.noms_sans_correspondance.setdefault(ligne.par, []).append(ligne.code)
            continue
        voulue = contenu.ValidationYaml(statut=ligne.statut, par=publie, le=ligne.le, empreinte=ligne.empreinte)
        if q.validation == voulue:
            bilan.deja_a_jour.append(ligne.code)
            continue
        if q.validation.statut is not StatutValidation.A_VALIDER:
            bilan.conflits_validation.append(ligne.code)
            continue
        if motif := _regle_e02(q, voulue):
            bilan.refusees[ligne.code] = motif
            continue
        a_ecrire.setdefault(chemin, []).append((ligne.code, voulue))
        bilan.reportees.append(ligne.code)

    if not ecrire or not a_ecrire:
        return bilan
    originaux = {chemin: chemin.read_text(encoding="utf-8") for chemin in a_ecrire}
    try:
        for chemin, modifs in a_ecrire.items():
            lignes = originaux[chemin].splitlines(keepends=True)
            for code, v in modifs:
                lignes = remplacer_validation(lignes, code, v.statut, v.par, v.le, v.empreinte)
            chemin.write_text("".join(lignes), encoding="utf-8")
        relus = {q.code: q for _, f in contenu.charger(dossier) for c in f.competences for q in c.questions}
        for modifs in a_ecrire.values():
            for code, voulue in modifs:
                avant, apres = questions[code][1], relus[code]
                if apres.validation != voulue or apres.model_dump(exclude={"validation"}) != avant.model_dump(exclude={"validation"}):
                    raise ExportInvalide(f"{code} : relecture du fichier différente de l'attendu, rien n'est écrit")
    except Exception:
        for chemin, texte in originaux.items():
            chemin.write_text(texte, encoding="utf-8")
        raise
    return bilan


def main() -> None:
    parser = argparse.ArgumentParser(description="Validations pédagogiques entre environnements (#29)")
    sous = parser.add_subparsers(dest="commande", required=True)
    exp = sous.add_parser("exporter", help="exporte les validations de la base configurée (lecture seule)")
    exp.add_argument("--sortie", required=True, help="fichier CSV produit, ou « - » pour la sortie standard")
    rap = sous.add_parser("rapatrier", help="reporte un export dans les fichiers YAML du dépôt")
    rap.add_argument("export", type=Path)
    rap.add_argument("--correspondance", type=Path, required=True, help="YAML « Nom dans l'application: Libellé publié »")
    rap.add_argument("--dossier", type=Path, default=contenu.DOSSIER_PAR_DEFAUT)
    rap.add_argument("--ecrire", action="store_true", help="modifie les YAML (sinon : simulation)")
    args = parser.parse_args()
    sys.stdout.reconfigure(errors="replace")

    if args.commande == "exporter":
        from app.db.session import SessionLocale

        with SessionLocale() as session:
            if args.sortie == "-":
                n = exporter(session, sys.stdout)
            else:
                with open(args.sortie, "w", encoding="utf-8", newline="") as f:
                    n = exporter(session, f)
            session.rollback()  # lecture seule : rien à valider
        print(f"{n} question(s) exportée(s).", file=sys.stderr)
        return
    try:
        bilan = rapatrier(lire_export(args.export), lire_correspondance(args.correspondance), args.dossier, ecrire=args.ecrire)
    except (ExportInvalide, contenu.ContenuInvalide) as exc:
        sys.exit(str(exc))
    print(("" if args.ecrire else "[simulation] ") + str(bilan))


if __name__ == "__main__":
    main()
