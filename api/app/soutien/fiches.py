# Issue #340 — Fiche professeur au format commun (Claude)
"""Fiche au format commun, générée depuis le profil guidé d'un professeur, validée avant toute diffusion.

La fiche ne reprend que des champs choisis (liste blanche `CHAMPS`) : aucune coordonnée (nom complet, e-mail,
téléphone, ville), aucun CV, aucune note interne, aucun tarif. Le professeur y est désigné par son prénom et
l'initiale de son nom. Statuts : `brouillon` (générée ou modifiée), `validee`, `a-corriger` ; toute modification
d'une fiche la remet en brouillon : une fiche diffusée est toujours celle qui a été validée.
"""

STATUTS = ("brouillon", "validee", "a-corriger")
CHAMPS = (
    "nom_affiche", "presentation", "matieres", "niveaux", "formats", "modalites", "zone_deplacement", "diplomes",
    "experiences", "approche", "disponibilites",
)
MATIERES = {"maths": "Mathématiques", "francais": "Français", "anglais": "Anglais"}
FORMATS = {"individuel": "Cours individuels", "groupe": "Groupes de 4 à 5 élèves"}
MODALITES = {"presentiel": "En présentiel", "distance": "À distance"}


def nom_affiche(prenom: str, nom: str) -> str:
    return f"{prenom} {nom.strip()[:1].upper()}." if nom.strip() else prenom


def generer(prenom: str, nom: str, profil: dict) -> dict:
    """Fiche brouillon depuis le profil déposé : copie des seuls champs publiables."""
    fiche = {c: profil.get(c) for c in CHAMPS if c != "nom_affiche"}
    if "presentiel" not in (profil.get("modalites") or []):
        fiche["zone_deplacement"] = None
    return {"nom_affiche": nom_affiche(prenom, nom), **fiche}


def texte(fiche: dict) -> str:
    """Fiche lisible à transmettre à une famille (texte brut, mêmes rubriques pour tous les professeurs)."""

    def liste(valeurs, libelles=None) -> str:
        return ", ".join((libelles or {}).get(v, v) for v in valeurs or []) or "—"

    modalites = liste(fiche.get("modalites"), MODALITES)
    if fiche.get("zone_deplacement"):
        modalites += f" (zone : {fiche['zone_deplacement']})"
    lignes = [
        f"Professeur : {fiche.get('nom_affiche') or '—'}",
        f"Matières : {liste(fiche.get('matieres'), MATIERES)}",
        f"Niveaux : {liste(fiche.get('niveaux'))}",
        f"Formats : {liste(fiche.get('formats'), FORMATS)}",
        f"Modalités : {modalites}",
        "",
        "Présentation", fiche.get("presentation") or "—", "",
        "Diplômes", fiche.get("diplomes") or "—", "",
        "Expériences", fiche.get("experiences") or "—", "",
        "Approche pédagogique", fiche.get("approche") or "—", "",
        "Disponibilités", fiche.get("disponibilites") or "—",
    ]
    return "\n".join(lignes) + "\n"
