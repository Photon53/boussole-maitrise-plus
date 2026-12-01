# V2-D12 — recette navigateur en CI (#223)

- Rubrique : prises-francais-26-11
- Rang : 80
- Date : 2026-11-26
- Décision confirmée : La recette Playwright **exécute réellement un navigateur**, déclenchée par les modifications susceptibles d'affecter le Français (et pas seulement les fichiers dont le nom contient `francais`), à la demande et avant chaque livraison. Cache des dépendances, annulation des exécutions obsolètes, scénarios non redondants ; ni VM ni runner auto-hébergé
- Conséquence : Configuration et coûts à présenter avant implémentation (`francais/PREPARATION-175.md` § 7)
- Source : #223
