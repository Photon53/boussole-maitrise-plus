<!-- Issue #306 — Recette de la PR 2 : séance et reprise de l'élève en maths (Claude) -->

# Refonte #306 — recette de la PR 2 (séance et reprise)

Recette du 02/12/2026 sur une pile locale jetable (base SQLite temporaire, compte de démonstration fictif « Lina »,
Seconde). Décisions appliquées : UX-D2 et UX-D3 dans [`../DECISIONS.md`](../DECISIONS.md).

## Ce qui change

| Avant | Après |
|---|---|
| Un clic sur une proposition de QCM envoie la réponse | Choisir, puis « Valider ma réponse » ; l'élève peut changer d'avis. Une sélection seule (souris, Entrée ou Espace) n'envoie rien ; une double activation n'envoie qu'une réponse (garde côté écran) |
| Après la réponse, toutes les propositions grisées | « Ta réponse » et « Bonne réponse » marquées par une icône et un libellé ; les autres estompées ; « Réponse attendue » n'est plus répété au QCM |
| Chapitre et notion absents pendant la question | Chapitre et notion affichés au-dessus de la question (lus dans la progression déjà fournie) |
| Après une erreur sur une question variable : « Refaire avec d'autres nombres » en action principale | « Question suivante » toujours principale et focalisée ; « Essayer une question similaire » en second, seulement pour une question variable (même exercice, autres nombres) |
| Verdict en couleur seule | Verdict avec pastille ✓ ou ✗ ; texte d'erreur en `--ko-texte` (6,5:1) |
| Reprise : nombre de réponses seulement | Accueil de séance en maths : « Dans cette séance » (avec séance en cours) ou « Ta dernière séance » (sans), réponses et réussites par notion avec la maîtrise, puis « À revoir » (notions déjà travaillées sous 50 %, la plus faible d'abord) avec « Relire le cours » |
| Nombre de questions des chapitres coupé au milieu d'un mot sur mobile | Plus de coupure |

**Aucune nouvelle collecte** : le résumé lit `/eleves/moi/historique` et `/eleves/moi/progression`, déjà servis à
l'élève (onglets « Mon historique » et « Ma progression »). Aucune route, aucun champ, aucune migration. Le
français garde sa présentation (#231) : pas de résumé des maths, et sa correction expliquée liste déjà « Ta
réponse » et « Bonne réponse ».

Captures : question [avant](../captures/issue-306/avant-04-question-mobile.png),
[après, proposition choisie](../captures/issue-306/apres-question-choisie-mobile.png) ;
retour [avant](../captures/issue-306/avant-05-retour-mobile.png),
[après, mobile](../captures/issue-306/apres-retour-mobile.png),
[après, ordinateur](../captures/issue-306/apres-retour-ordinateur.png) ;
reprise [avant](../captures/issue-306/avant-06-reprise-mobile.png),
[après, ordinateur](../captures/issue-306/apres-reprise-ordinateur.png),
[après, mobile](../captures/issue-306/apres-reprise-mobile.png) ;
[sans séance en cours](../captures/issue-306/apres-sans-seance-mobile.png).

## Contrôles

| Contrôle | Ordinateur | Mobile 390 px | 320 px |
|---|---|---|---|
| axe-core 4.14, WCAG 2.1 A et AA : question, retour, reprise, sans séance | 0 violation | 0 violation | 0 violation |
| Défilement horizontal (retour, reprise, sans séance) | aucun | aucun | aucun |
| « Valider ma réponse » désactivé sans choix ; Entrée sur une proposition la choisit sans envoyer | réussi | réussi | réussi |
| Double clic sur « Valider ma réponse » : une seule réponse enregistrée (compteur de séance) | réussi | réussi | réussi |
| Focus sur « Question suivante » après la réponse | réussi | réussi | réussi |
| Reprise avec séance en cours, puis sans séance après « Terminer la séance » | réussi | réussi | réussi |

Tests automatiques ajoutés : QCM choisir puis valider (souris, clavier, double activation), marques après la réponse,
question similaire en second choix, résumé du travail (séance en cours, dernière séance, premier passage, français).

## Limites

- Pas de rail « Cours → Exercice → Retour → Suite » ni de total de questions : une séance n'a pas de longueur fixe
  côté API ; l'afficher demanderait une règle nouvelle. Reporté, à proposer si la recette élève le demande.
- La navigation à cinq entrées (UX-D3) vient avec la PR 3.
- Pas de lecteur d'écran réel : noms et états vérifiés par les tests et axe.
