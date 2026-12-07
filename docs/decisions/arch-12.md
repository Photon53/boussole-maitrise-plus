# ARCH-12

- Rubrique : prises-architecture
- Date : 2026-12-07
- Décision : Les demandes de Boussole Soutien Scolaire sont des demandes d'« Accueil et demandes » d'origine générique `extension`, leurs données propres dans `details` (module, parcours, fiche, propositions) ; pas de table propre tant qu'un besoin ne l'impose pas (arbitrage d'agent, révisable, #340)
- Conséquence : Purge, export, effacement et journal communs s'appliquent ; seul changement du tronc commun : l'origine `extension` (migration 0053)
- Source : #340
