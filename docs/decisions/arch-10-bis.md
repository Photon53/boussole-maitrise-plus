# ARCH-10 bis

- Rubrique : prises-architecture
- Rang : 140
- Date : 2026-11-29
- Décision : **Modèle des associations** (arbitrage d'agent, révisable) : nom technique `structure`, pour accueillir plus tard d'autres structures (centres, lot 1-bis du CDC) ; libellé « Association » à l'écran. Clé texte `structure_code`, comme `domaine_code`. Association de départ `principale`, où la migration range tout l'existant, chaque membre de l'équipe y devenant « professeur ». Un rôle par ligne dans `membre_structure`, pour cumuler professeur et gestionnaire. Option écartée : une colonne d'association sur `enseignant`, incompatible avec l'appartenance à plusieurs associations
- Conséquence : Les comptes créés après la migration seront rattachés par les routes de création (PR 2 de #288), avec reprise des comptes sans association
- Source : #288
