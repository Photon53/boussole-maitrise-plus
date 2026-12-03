# UX-D5

- Rubrique : prises-refonte-306
- Rang : 50
- Date : 2026-12-02
- Décision confirmée : **Arbitrage d'agent, révisable** : le résumé de reprise (maths) lit l'historique (page 1, 30 réponses) et la progression déjà servis à l'élève ; « À revoir » = notions déjà travaillées, non maîtrisées, sous 50 % de maîtrise, trois au plus, la plus faible d'abord. Ni rail d'étapes ni total de questions : une séance n'a pas de longueur fixe côté API. Options écartées : route de résumé dédiée (nouvelle API sans besoin) ; « à revoir » incluant les notions jamais travaillées (confondrait nouveauté et difficulté)
- Conséquence : `web/src/eleve/TravailRecent.jsx`, aucune route ni donnée nouvelle
- Source : #306
