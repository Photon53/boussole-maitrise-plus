#!/usr/bin/env python3
# Issue #297 — Registre des décisions : un fichier par décision, tableaux de docs/DECISIONS.md générés (Claude)
"""Génère les tableaux de docs/DECISIONS.md à partir de docs/decisions/*.md.

Chaque décision est un fichier docs/decisions/<identifiant>.md :

    # ARCH-1

    - Rubrique : prises-architecture
    - Rang : 10
    - Date : 2026 (phase 1)
    - Décision : Moteur pédagogique pur, sans dépendance web ni base
    - Conséquence : …
    - Source : `docs/ARCHITECTURE.md`

Dans docs/DECISIONS.md, la prose reste écrite à la main ; chaque tableau est encadré de marqueurs qui donnent la
rubrique et les colonnes, et son contenu est régénéré :

    <!-- decisions prises-architecture : Id | Date | Décision | Conséquence | Source -->
    …tableau généré…
    <!-- /decisions -->

Les lignes d'une rubrique sont triées par « Rang » (les fichiers sans rang viennent après, par identifiant).
Deux agents qui ajoutent chacun une décision créent deux fichiers distincts : pas de conflit, sinon dans le tableau
généré, que scripts/synchroniser-branche.sh régénère.

    python3 scripts/decisions.py index      # réécrit les tableaux de docs/DECISIONS.md
    python3 scripts/decisions.py verifier   # code 1 si l'index est périmé ou un fichier invalide

Bibliothèque standard seulement ; aucune écriture hors de docs/DECISIONS.md.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
REGISTRE = RACINE / "docs" / "DECISIONS.md"
DOSSIER = RACINE / "docs" / "decisions"
MARQUEUR = re.compile(r"^<!-- decisions (?P<rubrique>[a-z0-9-]+) : (?P<colonnes>.+?) -->$")
FIN = "<!-- /decisions -->"
CHAMP = re.compile(r"^- (?P<cle>[^:]+?) :(?: (?P<valeur>.*))?$")


class Invalide(Exception):
    pass


def lire_decision(chemin: Path) -> dict:
    lignes = chemin.read_text(encoding="utf-8").split("\n")
    if not lignes or not lignes[0].startswith("# "):
        raise Invalide(f"{chemin.name} : la première ligne doit être « # <identifiant> »")
    d = {"Id": lignes[0][2:].strip(), "_fichier": chemin.name}
    for n, ligne in enumerate(lignes[1:], start=2):
        if not ligne.strip():
            continue
        m = CHAMP.match(ligne)
        if not m:
            raise Invalide(f"{chemin.name}:{n} : ligne attendue « - <Champ> : <valeur> »")
        cle = m["cle"].strip()
        if cle in d:
            raise Invalide(f"{chemin.name}:{n} : champ « {cle} » en double")
        d[cle] = (m["valeur"] or "").strip()
    if not d.get("Rubrique"):
        raise Invalide(f"{chemin.name} : champ « Rubrique » manquant")
    if d.get("Rang") and not d["Rang"].isdigit():
        raise Invalide(f"{chemin.name} : « Rang » doit être un entier")
    return d


def lire_decisions() -> list[dict]:
    return [lire_decision(p) for p in sorted(DOSSIER.glob("*.md")) if p.name != "README.md"]


def cellule(texte: str) -> str:
    return f" {texte} " if texte else " "


def tableau(colonnes: list[str], decisions: list[dict]) -> list[str]:
    def cle(d):
        return (0, int(d["Rang"]), d["Id"]) if d.get("Rang") else (1, 0, d["Id"])

    lignes = ["|" + "|".join(cellule(c) for c in colonnes) + "|", "|" + "|".join("---" for _ in colonnes) + "|"]
    for d in sorted(decisions, key=cle):
        lignes.append("|" + "|".join(cellule(d.get(c, "")) for c in colonnes) + "|")
    return lignes


def generer(texte: str, decisions: list[dict]) -> str:
    sortie: list[str] = []
    lignes = texte.split("\n")
    rubriques_vues: set[str] = set()
    i = 0
    while i < len(lignes):
        ligne = lignes[i]
        m = MARQUEUR.match(ligne)
        if not m:
            sortie.append(ligne)
            i += 1
            continue
        rubrique = m["rubrique"]
        colonnes = [c.strip() for c in m["colonnes"].split("|")]
        if colonnes[0] != "Id":
            raise Invalide(f"marqueur {rubrique} : la première colonne doit être « Id »")
        rubriques_vues.add(rubrique)
        try:
            fin = lignes.index(FIN, i + 1)
        except ValueError:
            raise Invalide(f"marqueur {rubrique} sans « {FIN} »") from None
        membres = [d for d in decisions if d["Rubrique"] == rubrique]
        for d in membres:
            inconnus = set(d) - set(colonnes) - {"Rubrique", "Rang", "_fichier"}
            if inconnus:
                raise Invalide(f"{d['_fichier']} : champ(s) hors des colonnes de « {rubrique} » : {', '.join(sorted(inconnus))}")
        sortie += [ligne, *tableau(colonnes, membres), FIN]
        i = fin + 1
    orphelines = sorted(d["_fichier"] for d in decisions if d["Rubrique"] not in rubriques_vues)
    if orphelines:
        raise Invalide(f"rubrique absente de docs/DECISIONS.md pour : {', '.join(orphelines)}")
    return "\n".join(sortie)


def main(argv: list[str]) -> int:
    if len(argv) != 2 or argv[1] not in {"index", "verifier"}:
        print(__doc__.strip().split("\n\n")[-2], file=sys.stderr)
        return 2
    try:
        actuel = REGISTRE.read_text(encoding="utf-8")
        attendu = generer(actuel, lire_decisions())
    except Invalide as e:
        print(f"Décisions invalides : {e}", file=sys.stderr)
        return 1
    if argv[1] == "index":
        if attendu != actuel:
            REGISTRE.write_text(attendu, encoding="utf-8")
            print("docs/DECISIONS.md régénéré.")
        else:
            print("docs/DECISIONS.md déjà à jour.")
        return 0
    if attendu != actuel:
        print("docs/DECISIONS.md périmé : lancer python3 scripts/decisions.py index", file=sys.stderr)
        return 1
    vus: dict[tuple[str, str], str] = {}
    decisions = lire_decisions()
    for d in decisions:
        cle = (d["Rubrique"], d["Id"])
        if cle in vus:
            print(f"AVERTISSEMENT : identifiant {d['Id']} en double dans « {d['Rubrique']} » "
                  f"({vus[cle]}, {d['_fichier']}) : renuméroter l'un des deux", file=sys.stderr)
        vus.setdefault(cle, d["_fichier"])
    print(f"docs/DECISIONS.md à jour ({len(decisions)} décisions).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
