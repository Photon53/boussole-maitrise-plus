<!-- Issue #306 — Recette de la PR 3 : navigation commune de l'espace élève (Claude) -->

# Refonte #306 — recette de la PR 3 (navigation de l'élève)

Recette du 03/12/2026 sur une pile locale jetable (base SQLite temporaire, compte de démonstration fictif « Lina »,
Seconde). Décisions appliquées : UX-D3 et UX-D6 dans [`../DECISIONS.md`](../DECISIONS.md).

## Ce qui change

| Avant | Après |
|---|---|
| Maths : six à sept onglets au même niveau (Diagnostic, S'entraîner, Cours, Fiches et PDF, Mon historique, Ma progression, Remarques), trois lignes sur mobile | Cinq entrées, comme en français : Accueil, Cours, S'entraîner, Ma progression, Plus |
| Arrivée de l'élève en maths sur la liste des chapitres | Arrivée sur « Accueil » : reprise ou démarrage direct, travail récent, notions à revoir ; « Choisir mes chapitres » mène à « S'entraîner » |
| Onglets en haut, quelle que soit la taille d'écran | Ordinateur et tablette : onglets avec icône ; mobile (≤ 640 px) : barre fixée en bas, cibles de 52 px, pied de page dégagé |
| Onglets toujours affichés pendant une question | Navigation retirée pendant une question ; « ← Quitter la séance » laisse la séance en cours et revient à l'accueil (« Terminer la séance » la clôt toujours) |
| Onglets ARIA sans panneaux | `<nav aria-label="Espace élève">`, entrée courante en `aria-current="page"` |

Le français garde ses cinq entrées (#231) et prend la même présentation (icônes, barre basse, retrait pendant une
question). Aucune route, donnée ni migration.

Captures : [ordinateur](../captures/issue-306/apres-nav-accueil-ordinateur.png),
[mobile](../captures/issue-306/apres-nav-accueil-mobile.png),
[« Plus » sur mobile](../captures/issue-306/apres-nav-plus-mobile.png),
[pendant une question](../captures/issue-306/apres-nav-seance-mobile.png) ;
avant : [mobile](../captures/issue-306/avant-03-arrivee-eleve-mobile.png).

## Contrôles

| Contrôle | Ordinateur | Tablette 820 px | Mobile 390 px | 320 px |
|---|---|---|---|---|
| axe-core 4.14, WCAG 2.1 A et AA : accueil, « Plus », question | 0 violation | 0 | 0 | 0 |
| Défilement horizontal | aucun | aucun | aucun | aucun |
| Position et cibles | onglets, 44 px | onglets, 44 px | barre basse, 52 px | barre basse, 52 px |
| Pied de page visible au-dessus de la barre | — | — | oui | oui |
| Navigation retirée pendant une question ; « Quitter la séance » → Accueil, séance reprenable | réussi | réussi | réussi | réussi |
| Clavier : Entrée sur « Cours » ouvre les cours ; focus visible | réussi | réussi | réussi | réussi |

Tests automatiques : `navigation-eleve.test.jsx` (accueil et choix des chapitres, retrait pendant une question et
« Quitter la séance », menu « Plus » et diagnostic) ; tests existants mis à jour pour la nouvelle navigation.

## Limites

- Navigation des espaces adultes et de l'espace élève d'anglais inchangée : phase des tableaux de bord (#306,
  « Espaces connectés »).
- Sur 320 px, « Ma progression » tient sur deux lignes dans la barre basse.
- Pas de recette avec un compte élève de français réel : la démonstration n'en crée pas ; couvert par les tests.
