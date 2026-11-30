# AGENTS-3

- Rubrique : prises-francais-refonte
- Rang : 30
- Date : 2026-11-28
- Décision : **Node 24.15 minimum, majeure 24, comme `ci.yml`** (arbitrage d'agent, révisable) : `engines` de `web/package.json` à `>=24.15.0 <25` (avertissement `npm`, pas de blocage) ; `preparer-environnement.sh` ignore un Node du PATH plus ancien que 24.15 et l'annonce ; `installer-dev.sh`/`.ps1` contrôlent la version, plus seulement la présence de `npm` ; version rappelée dans la skill `controles-ci`, `AGENTS.md` n'ayant plus de section Environnement depuis AGENTS-2. Options écartées : `engine-strict` (bloquerait les postes sous Node 22 pour la seule installation) ; ré-ajouter une section Environnement dans `AGENTS.md` (contraire à AGENTS-2). `pkp-anglais-beta.yml` (Node 20) laissé hors de cette PR
- Conséquence : Un Node 20 ou 24.0–24.14 est signalé clairement au lieu d'un échec obscur de Vitest
- Source : #224
