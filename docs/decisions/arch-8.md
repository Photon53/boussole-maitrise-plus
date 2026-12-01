# ARCH-8

- Rubrique : prises-architecture
- Rang : 100
- Date : 2026-11-28
- Décision : **Un seul tableau « Séance en direct » pour les maths et le français** (arbitrage d'agent, révisable ; question ouverte n° 4 du 18/11) : le professeur qui a des classes des deux disciplines garde un écran unique dans l'espace des classes ; sans filtre, il voit toutes ses classes, et le filtre **Classe** isole une discipline. Pas de filtre « matière » ajouté : la classe suffit. L'anglais, dont le moteur est distinct (`groupe_anglais`, `reponse_anglais`), aura son propre tableau dans l'espace anglais. Options écartées : un tableau par discipline (deux écrans à surveiller en séance) ; un filtre « matière » en plus du filtre « Classe »
- Conséquence : Aucun changement de code : scénarios d'une classe de français prouvés par `api/tests/test_suivi_seance_francais.py`
- Source : #36
