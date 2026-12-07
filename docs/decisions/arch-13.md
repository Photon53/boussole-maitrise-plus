# ARCH-13

- Rubrique : prises-architecture
- Date : 2026-12-07
- Décision : Le site charge ses espaces facultatifs par manifeste (`web/src/<dossier>/extension.js`, `web/src/extensions.js`, `import.meta.glob`) : le tronc commun du front ne nomme ni n'importe aucun espace facultatif ; un manifeste peut se limiter à une marque (arbitrage d'agent, révisable, #347)
- Conséquence : Pendant front d'ARCH-11 : un dossier retiré d'un transfert ne laisse aucune trace ; Boussole Soutien Scolaire n'apparaît que dans la marque Boussole
- Source : #347
