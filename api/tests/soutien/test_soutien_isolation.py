# Issue #338 — Le tronc commun n'importe jamais le code commercial (Claude)
"""Isolation du code commercial (ARCH-11) : analyse statique, sans base ni serveur.

Échoue si un fichier hors des chemins commerciaux (`api/app/soutien/PERIMETRE.md`) importe le module commercial ou
le nomme dans une chaîne (chargement détourné). Bibliothèque standard seulement : lançable sans dépendance.
"""

import ast
import re
from pathlib import Path

RACINE = Path(__file__).resolve().parents[3]
PERIMETRE = RACINE / "api" / "app" / "soutien" / "PERIMETRE.md"
MODULE = "app.soutien"
IGNORES = {".git", "node_modules", ".venv", "venv", "__pycache__", "dist", "build"}
# `import … from '…/soutien…'`, `import '…/soutien…'`, `import('…/soutien…')`, `require('…/soutien…')`.
IMPORT_WEB = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'][^"']*/soutien(?:[/."']|$)""")


def chemins_commerciaux() -> list[str]:
    texte = PERIMETRE.read_text(encoding="utf-8")
    bloc = texte.split("<!-- chemins-commerciaux:debut -->", 1)[1].split("<!-- chemins-commerciaux:fin -->", 1)[0]
    return [ligne.strip() for ligne in bloc.splitlines() if ligne.strip()]


def _hors_perimetre(dossier: Path, motif: str) -> list[Path]:
    exclus = [RACINE / chemin for chemin in chemins_commerciaux()]
    return sorted(
        f for f in dossier.rglob(motif)
        if not IGNORES & set(f.relative_to(RACINE).parts)
        and not any(f.is_relative_to(e) for e in exclus)
    )


def _vise_le_module(nom: str | None) -> bool:
    return bool(nom) and (nom == MODULE or nom.startswith(MODULE + "."))


def imports_commerciaux_python(fichier: Path) -> list[str]:
    arbre = ast.parse(fichier.read_text(encoding="utf-8"), filename=str(fichier))
    dans_app = fichier.is_relative_to(RACINE / "api" / "app")
    fautes = []
    for noeud in ast.walk(arbre):
        if isinstance(noeud, ast.Import):
            fautes += [a.name for a in noeud.names if _vise_le_module(a.name)]
        elif isinstance(noeud, ast.ImportFrom):
            if noeud.level == 0:
                if _vise_le_module(noeud.module) or (noeud.module == "app" and any(a.name == "soutien" for a in noeud.names)):
                    fautes.append(f"from {noeud.module} import …")
            elif dans_app and ((noeud.module or "").split(".")[0] == "soutien"
                               or (not noeud.module and any(a.name == "soutien" for a in noeud.names))):
                fautes.append(f"import relatif de soutien (ligne {noeud.lineno})")
        elif isinstance(noeud, ast.Constant) and isinstance(noeud.value, str) and MODULE in noeud.value:
            fautes.append(f"chaîne « {noeud.value[:60]} » (ligne {noeud.lineno})")
    return fautes


def test_le_perimetre_liste_les_chemins_commerciaux():
    chemins = chemins_commerciaux()
    assert {"api/app/soutien/", "api/tests/soutien/", "api/migrations/soutien/", "web/src/soutien/"} <= set(chemins)
    assert all(not c.startswith("/") and ".." not in c for c in chemins)


def test_aucun_fichier_python_commun_n_importe_le_module_commercial():
    fichiers = [f for dossier in ("api", "engine", "scripts") for f in _hors_perimetre(RACINE / dossier, "*.py")]
    assert len(fichiers) > 50, "analyse vide : racine du dépôt mal trouvée"
    fautes = {str(f.relative_to(RACINE)): p for f in fichiers if (p := imports_commerciaux_python(f))}
    assert not fautes, f"Le tronc commun importe le code commercial (ARCH-11) : {fautes}"


def test_aucun_ecran_commun_n_importe_le_module_commercial():
    fichiers = [f for motif in ("*.js", "*.jsx", "*.ts", "*.tsx") for f in _hors_perimetre(RACINE / "web" / "src", motif)]
    assert fichiers, "analyse vide : web/src introuvable"
    fautes = [str(f.relative_to(RACINE)) for f in fichiers if IMPORT_WEB.search(f.read_text(encoding="utf-8"))]
    assert not fautes, f"Écrans communs qui importent le code commercial (ARCH-11) : {fautes}"


def test_le_detecteur_repere_les_formes_d_import(tmp_path):
    """Le contrôle lui-même : chaque forme interdite est bien repérée, une forme permise ne l'est pas."""
    interdits = [
        "import app.soutien", "import app.soutien.offres as o", "from app.soutien import router",
        "from app import soutien", "x = 'app.soutien'",
    ]
    for source in interdits:
        f = tmp_path / "f.py"
        f.write_text(source + "\n", encoding="utf-8")
        assert imports_commerciaux_python(f), source
    f = tmp_path / "ok.py"
    f.write_text("from app import extensions\nimport app.soutiens_scolaires_autre\n", encoding="utf-8")
    assert not imports_commerciaux_python(f)
    for source in ("import { X } from './soutien/Vitrine'", "import('../soutien')", "import '../soutien/style.css'"):
        assert IMPORT_WEB.search(source), source
    assert not IMPORT_WEB.search("import { soutienScolaire } from './textes'")
