# ARCH-15

- Rubrique : prises-architecture
- Date : 2026-12-12
- Décision : Les validations pédagogiques passent d'un environnement à l'autre **par le dépôt** : export CSV en lecture seule de l'instance (`python -m app.validations exporter`), report dans les YAML par `rapatrier` seulement si l'empreinte du contenu relu (type, énoncé, solution, forme, gabarit, corrigé) est identique au dépôt, PR relue, puis import rejoué au déploiement. Le bloc `validation` porte cette `empreinte` : un contenu modifié après relecture est refusé par la vérification. Le nom du validateur est remplacé par un libellé tiré d'une table de correspondance tenue par le propriétaire (dépôt public). Une question protégée par `modifiee_admin_le` redevient alimentée par le dépôt quand base et dépôt sont identiques, nom du validateur excepté (arbitrage d'agent, révisable, #29)
- Conséquence : Aucune base n'écrit dans une autre ; la production ne reçoit une validation qu'après PR et déploiement ; procédure dans `docs/VALIDATIONS-ENTRE-ENVIRONNEMENTS.md`. Libellé publié des validateurs : à confirmer par le propriétaire (RGPD). Hors champ : questions sans code (créées dans l'IHM), versions de séances d'anglais et de dossiers de français
- Source : #29
