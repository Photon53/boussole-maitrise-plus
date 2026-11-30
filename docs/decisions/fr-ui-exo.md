# FR-UI-EXO

- Rubrique : prises-francais-refonte
- Rang : 100
- Date : 2026-11-27
- Décision : **Arbitrage d'agent, révisable** : la présentation française de l'exercice (phrase étudiée, clavier d'accents, correction expliquée) est une **option d'affichage** du composant d'exercice commun (`francais`), pas un second composant ; la phrase étudiée est le premier passage entre guillemets « … » de l'énoncé, sans changer le format du contenu
- Conséquence : Options écartées : composant d'exercice séparé pour le français (double maintenance du tirage et de la séance) ; nouveau champ « phrase » dans le YAML (migration du contenu de #177)
- Source : #231
