# UX-D6

- Rubrique : prises-refonte-306
- Rang : 60
- Date : 2026-12-03
- Décision confirmée : **Arbitrage d'agent, révisable** : en maths, « Accueil » (reprise, travail récent, « Commencer à travailler », lien « Choisir mes chapitres ») et « S'entraîner » (choix des chapitres) sont deux vues de la même séance, toujours montée ; « Plus » regroupe Diagnostic (s'il est ouvert), Fiches et PDF, Mon historique, Remarques ; « Quitter la séance » la laisse en cours (reprise depuis l'accueil), « Terminer la séance » la clôt comme avant. Navigation en `<nav>` avec `aria-current`, plus en onglets ARIA. Espaces adultes (navigation latérale existante) et anglais élève inchangés, renvoyés à la phase des tableaux de bord
- Conséquence : `web/src/eleve/NavigationEleve.jsx`, `web/src/styles/eleve-navigation.css` ; aucune route ni donnée
- Source : #306
