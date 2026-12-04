<!-- Issue #306 — Recette de la PR 1 : accueil et essai sans compte (Claude) -->

# Refonte #306 — recette de la PR 1 (accueil et essai)

Recette du 02/12/2026 : build de production servi en local (`vite preview`), Chromium, aucune donnée réelle.
Décisions appliquées : UX-D1, UX-D2 (essai), UX-D4 (jeton `--ko-texte`) dans [`../DECISIONS.md`](../DECISIONS.md).

## Ce qui change

| Avant | Après |
|---|---|
| Action principale « Commencer à travailler » vers la connexion, sans suite pour un élève sans code | « Essayer un exercice » : amène à l'essai, sans compte, sans envoi ni enregistrement |
| Deux autres boutons au même niveau (méthode, question) | Un seul raccourci secondaire : « J'ai mon code élève » |
| Rose des vents décorative | Aperçu fictif d'une séance, sur une autre question que l'essai pour ne pas en donner la réponse |
| Essai au milieu de la page | Essai juste sous l'accueil ; profils, méthode, chiffres, parcours et FAQ suivent, sans changement de contenu |
| Après validation : seule la bonne réponse colorée | « Ta réponse » et « Bonne réponse » marquées par une icône et un libellé ; suite proposée : « J'ai mon code élève » |
| Propositions de l'essai sans nom accessible (KaTeX seul ; axe « label », déjà présent avant) | Nom lisible par proposition, complété après validation (« ta réponse », « bonne réponse ») |

Captures : [avant, ordinateur](../captures/issue-306/avant-01-accueil-ordinateur.png),
[après, ordinateur](../captures/issue-306/apres-accueil-ordinateur.png),
[avant, mobile](../captures/issue-306/avant-01-accueil-mobile.png),
[après, mobile](../captures/issue-306/apres-accueil-mobile.png),
[après, tablette, PKP](../captures/issue-306/apres-accueil-tablette-pkp.png),
[retour de l'essai](../captures/issue-306/apres-essai-retour-ordinateur.png).

## Contrôles

| Contrôle | Boussole | PKP (`VITE_MARQUE=pkp`) |
|---|---|---|
| axe-core 4.14, WCAG 2.1 A et AA : ordinateur, tablette 820 px, mobile 390 px, 320 px, mouvement réduit | 0 violation (avant : 1, « label », 4 nœuds) | 0 violation |
| Défilement horizontal à 320 px et à un zoom de 200 % (fenêtre de 683 px) | aucun | aucun |
| Clavier : « Essayer un exercice » au 6ᵉ arrêt, juste après l'en-tête ; focus visible (contour orange 3 px) ; Entrée amène à l'essai | réussi | réussi |
| Essai : les flèches changent la sélection sans rien soumettre ; une double activation de « Vérifier ma réponse » ne donne qu'un retour ; aucun appel au serveur | réussi | — |
| `npm test` | 313 réussis | — |
| `npm run build` | réussi | réussi |

Contraste du nouveau jeton sur le fond réellement utilisé (`--ko-doux`) : `#a61e1e` sur `#fdecec` 6,5:1 ; en mode
sombre `#ff8787` sur `#3a1d1f` 6,6:1.

## Poids et temps d'affichage de l'accueil

Mêmes conditions qu'à l'état des lieux (`scripts/recette/mesure-accueil.mjs`, médiane de 5 passages).

| Taille | Avant | Après |
|---|---|---|
| Ordinateur | 316 Ko, 13 requêtes, FCP et LCP 104 ms | 317 Ko, 13 requêtes, FCP et LCP 92 ms |
| Mobile | 316 Ko, 13 requêtes, FCP et LCP 100 ms | 317 Ko, 13 requêtes, FCP et LCP 80 ms |

Écart : +1 Ko (aperçu en HTML et CSS, sans image ni police ajoutée). Aucune régression.

## Limites

- Pas de lecteur d'écran réel : noms accessibles vérifiés par les tests et axe seulement.
- Le texte de correction de l'essai cite toujours le piège « x² + 9 », quelle que soit la réponse choisie (contenu
  inchangé, hors périmètre).
- La découverte d'un cours entier reste suspendue à #158.
