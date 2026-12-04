# FR-UI-VAL

- Rubrique : prises-francais-refonte
- Rang : 120
- Date : 2026-11-27
- Décision : **Arbitrage d'agent, révisable** : file de validation du français (maquette 11) pour les questions ; le **motif** de « À corriger » est **exigé par l'écran** et **noté au journal** (`journal_admin.apres.motif`, aucune migration), puis relu pour l'auteur (`motif_correction`). L'API l'accepte sans l'exiger, pour ne pas changer la règle de validation existante ni casser la banque d'exercices de l'administration
- Conséquence : Options écartées : motif obligatoire côté API (changement d'une règle de validation : décision humaine, AGENTS.md § 8.1) ; colonne « motif » sur la question (migration sans besoin) ; même file pour les maths (FR-UI-D5)
- Source : #231
