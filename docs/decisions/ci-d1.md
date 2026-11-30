# CI-D1

- Rubrique : prises-francais-refonte
- Rang : 130
- Date : 2026-11-28
- Décision : **Recette navigateur en CI** (arbitrage d'agent, révisable) : job « navigateur » ajouté à `recette-francais.yml` (le job API reste), Node 24.15 comme `ci.yml` ; déclenché sur les PR touchant `api/`, `engine/`, `web/src/`, `web/package*.json`, `contenu/francais/`, `scripts/recette/` et à la demande ; `playwright` épinglé (1.63.0) dans les `devDependencies` de `web/`, Chromium installé par `npx playwright install --with-deps chromium` sans cache ; audit axe informatif ; contrôle **non requis** (protection de branche : décision du propriétaire). Options écartées : workflow dédié, `npx playwright@<version>` dans le workflow seul, cache des navigateurs, lancement sur chaque PR
- Conséquence : Coût : dépôt public, minutes gratuites
- Source : #223
