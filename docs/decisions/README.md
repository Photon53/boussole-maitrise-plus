<!-- Issue #297 — Une décision par fichier (Claude) -->

# Décisions, une par fichier

Chaque ligne des tableaux de [`docs/DECISIONS.md`](../DECISIONS.md) vient d'un fichier de ce dossier. Deux agents
qui consignent chacun une décision créent deux fichiers distincts : plus de conflit sur le registre. Les tableaux
du registre sont **générés** ; ne pas les éditer à la main.

## Ajouter une décision

1. Créer `docs/decisions/<identifiant>.md` (identifiant en minuscules, tirets à la place des espaces) :

   ```markdown
   # ARCH-12

   - Rubrique : prises-architecture
   - Date : 2026-12-01
   - Décision : … (arbitrage d'agent, révisable, #N)
   - Conséquence : …
   - Source : #N
   ```

2. `python3 scripts/decisions.py index` : régénère les tableaux de `docs/DECISIONS.md` ; committer les deux.

Les champs sont les colonnes de la rubrique, données par son marqueur dans `docs/DECISIONS.md`
(`<!-- decisions <rubrique> : Id | … -->`) : par exemple `attente` a « Décision à prendre », « Recommandation
documentée », « Qui », « Bloque » ; `ecartees` a « Option écartée », « Raison », « Source ». Un champ vide s'écrit
`- Conséquence :`. « Rang » (entier, facultatif) ordonne les lignes ; sans rang, la décision vient en fin de
tableau, par identifiant.

Un identifiant déjà pris donne le même nom de fichier : le conflit Git le révèle à la synchronisation, au lieu
de deux décisions homonymes dans le registre. `python3 scripts/decisions.py verifier` signale un homonyme dans
une même rubrique (cas rencontré à la migration : deux ARCH-9, la seconde renumérotée ARCH-10).

## Contrôles

- `python3 scripts/decisions.py verifier` : code 1 si un fichier est invalide ou si le registre est périmé ;
  lancé par `scripts/verifier-diff.sh` (job CI « Invariants du diff ») dès qu'une décision change.
- `scripts/synchroniser-branche.sh` régénère le registre après chaque fusion de `develop`, et en cas de conflit
  sur ses tableaux.
