---
name: recette-accessibilite
description: Recette fonctionnelle multi-rôles dans un navigateur local et audit d'accessibilité (axe-core, clavier, 320 px). À charger pour vérifier un écran dans le vrai navigateur ou avant une PR d'interface.
---
<!-- Issue #252 — Économie de contexte et intégration (Claude) -->

# Recette et accessibilité

Toujours contre la **pile locale jetable** ; vers une instance partagée, ces scripts sont interdits (`AGENTS.md` § 2).

| Besoin | Commande | Référence |
|---|---|---|
| Recette Français multi-rôles (Chromium, base SQLite temporaire) | `bash scripts/recette/pile-locale.sh` | `docs/RECETTE_AUTOMATIQUE_FRANCAIS.md`, `docs/francais/RECETTE-DEV.md` |
| Recette des associations, cinq rôles (super administrateur, administrateur d'association, gestionnaire, professeur, élève) et isolation | `RECETTE=recette-associations bash scripts/recette/pile-locale.sh` | #288, `scripts/recette/recette-associations.mjs` (refuse toute adresse non locale) |
| Audit d'accessibilité (axe-core, recomposition 320 px, clavier) | `ACCESSIBILITE=1 bash scripts/recette/pile-locale.sh`, ou `scripts/recette/accessibilite-francais.mjs` sur une pile locale déjà lancée | `docs/francais/refonte-231/ACCESSIBILITE.md` |

- Playwright est épinglé dans les `devDependencies` de `web/` (`npm ci` l'installe) ; Chromium est préinstallé dans les
  sessions cloud : ne pas le réinstaller. Sur GitHub Actions, le job « navigateur » de `recette-francais.yml` lance
  `npx playwright install --with-deps chromium` puis la même commande (#223).
- Une PR d'interface Français : recette locale réussie, ou « non exécuté » avec la raison.
- Une capture n'entre dans le dépôt que si un document la cite.
