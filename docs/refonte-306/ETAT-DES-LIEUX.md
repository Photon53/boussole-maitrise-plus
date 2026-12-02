<!-- Issue #306 — Refonte de l'accueil à la première séance : état des lieux (Claude) -->

# Refonte #306 — état des lieux (livrable 1)

Relevé du 02/12/2026 sur `develop` (`c22172a`), pile locale jetable (base SQLite temporaire, comptes de démonstration
fictifs, élève « Lina », Seconde). Aucune donnée réelle. Captures dans `docs/captures/issue-306/`.

**Skill `ui-ux-pro-max`** : toujours absent de l'environnement (comme pour #149). Méthode de remplacement : parcours
réel dans Chromium, lecture des jetons (`web/src/theme.css`) et des composants, maquette relisible avant tout code.

**Maquettes et prototype** (livrable 2) : page Claude privée du propriétaire, lien dans le commentaire de l'issue.

## 1. Points de friction, par écran

Gravité : **B** bloque ou égare un nouvel élève ; **G** gêne ; **M** mineur.

### Accueil public (`Accueil.jsx`)

| # | Constat | Gravité |
|---|---|---|
| A1 | L'action principale « Commencer à travailler » mène à la connexion : un élève sans code n'a aucune suite. La seule expérience sans compte (« Essayer une question ») est un bouton secondaire. | B |
| A2 | Trois boutons de même niveau dans le bandeau d'accueil (commencer, méthode, question), plus quatre liens d'en-tête. | G |
| A3 | Page de 3 923 px sur ordinateur, neuf sections ; méthode en cinq étapes, chiffres clés et « Comment ça marche » se répètent. La question d'essai arrive à mi-page. | G |
| A4 | Aucun aperçu concret d'une séance : le visuel est une rose des vents décorative. | G |
| A5 | Mobile : nom de la marque sur deux lignes, liens d'en-tête empilés ([capture](../captures/issue-306/avant-01-accueil-mobile.png)). | M |

### Arrivée de l'élève (maths) (`EspaceEleve.jsx`, `Exercice.jsx`)

| # | Constat | Gravité |
|---|---|---|
| E1 | Six onglets au même niveau (S'entraîner, Cours, Fiches et PDF, Mon historique, Ma progression, Remarques) ; sur mobile ils occupent trois lignes avant le contenu et restent affichés pendant la séance ([capture](../captures/issue-306/avant-03-arrivee-eleve-mobile.png)). | G |
| E2 | Pas d'écran d'accueil élève en maths (le français en a un depuis #231) : l'élève arrive sur une liste de quinze chapitres tous cochés, sans conseil ni rappel de ce qu'il a travaillé ([capture](../captures/issue-306/avant-03-arrivee-eleve-ordinateur.png)). | G |
| E3 | Le choix du chapitre montre le nombre de questions, pas la maîtrise : rien n'aide à choisir. | G |
| E4 | « Ce n'est pas moi » (déconnexion) est le seul lien en haut à droite ; le libellé est ambigu. | M |

### Exercice

| # | Constat | Gravité |
|---|---|---|
| X1 | Un clic sur une proposition de QCM envoie la réponse, sans confirmation : un clic accidentel compte comme une erreur. | G |
| X2 | Ni le chapitre ni la notion ne sont affichés pendant la question ; « Réponses : 0 · Réussies : 0 » n'indique pas l'avancement de la séance ; les points de progression n'ont pas de légende ([capture](../captures/issue-306/avant-04-question-mobile.png)). | G |
| X3 | Badge « En relecture » affiché à l'élève sans explication. Le garder ou le reformuler relève de la validation pédagogique : **signalé, non tranché**. | M |

### Retour sur la réponse

| # | Constat | Gravité |
|---|---|---|
| R1 | Après la réponse, toutes les propositions sont grisées : l'élève ne voit plus ce qu'il a répondu ni laquelle était juste ([capture](../captures/issue-306/avant-05-retour-mobile.png)). | B |
| R2 | Cinq actions de poids proche (deux aides, « Question suivante », « Revoir le cours », « Terminer la séance »). | G |

### Reprise de séance

| # | Constat | Gravité |
|---|---|---|
| P1 | « Ta séance t'attend » donne le nombre de réponses, pas le chapitre, la notion ni le résultat ; rien sur ce qui a été travaillé ni sur ce qui reste à revoir ([capture](../captures/issue-306/avant-06-reprise-mobile.png)). | G |

### Cours, états transverses

| # | Constat | Gravité |
|---|---|---|
| K1 | Liste des cours : plus de cinquante liens sur 2 800 px, sans état (lu, maîtrise) ni repli par chapitre. | G |
| S1 | 89 « Chargement… » en texte seul dans `web/src`, sans squelette. Le composant `Vide` sert dans quatorze écrans adultes ou de français, pas dans l'espace élève des maths. | M |
| S2 | `prefers-reduced-motion` n'est traité qu'à un endroit (`styles/instrument.css`). Peu d'animations aujourd'hui : à généraliser avec les transitions de la refonte. | M |

Points solides à conserver : reprise de séance (#148), focus après réponse, correction pas à pas avec méthode et
renvoi au cours, barre de maîtrise, aides « Je n'ai pas compris », mentions de confidentialité.

## 2. Composants réutilisables

| Composant existant | Fichier | Rôle dans la refonte |
|---|---|---|
| Jetons (nuit, nord, action, sens, polices) | `theme.css` | conservés ; un ajout proposé : `--ko-texte` #a61e1e (6,5:1 contre 4,8:1 pour #c92a2a sur fond rouge doux) |
| `CadreApplication`, `EntetePage`, `Logo` | `ui/Cadre.jsx` | en-tête commun : navigation élève sur ordinateur |
| `Onglets` | `composants.jsx` | remplacé côté élève par une navigation à cinq entrées (barre en bas sur mobile) ; conservé ailleurs |
| `RailEtapes`, `NavigationEtapes` | `ui/Etapes.jsx` | modèle du rail de séance Cours → Exercice → Retour → Suite |
| `BarreMaitrise` | `ui/Pedagogie.jsx` | inchangée, ajout de l'écart avant/après |
| `Correction`, `Methodes`, `ErreursFrequentes` | `ui/Pedagogie.jsx` | contenu du retour, nouvel ordre d'affichage |
| `Vide`, `Erreur` | `ui/Cadre.jsx`, `composants.jsx` | états vides et erreurs, à étendre à l'espace élève |
| `ExempleQuestion` | `ExempleQuestion.jsx` | base de la découverte sans compte (rien n'est envoyé) en attendant #158 |
| `ConseilsTravail`, `AideExercice` | `eleve/` | conservés |
| `Icone`, `RoseDesVents` | `ui/Icone.jsx` | conservés |

À créer : squelette de chargement, carte de chapitre avec maîtrise, proposition de QCM à six états, bandeau de
verdict, barre d'onglets mobile. Détail sur la planche des composants de la maquette.

## 3. Mesures de référence (avant)

Accueil servi par le build de production en local (`vite preview`), Chromium, sans limitation réseau, médiane de cinq
passages, script `scripts/recette/mesure-accueil.mjs`. L'API n'est pas servie : les chiffres clés ne se chargent pas,
de façon identique avant et après.

| Taille | Transféré | Requêtes | Scripts | Polices | FCP | LCP |
|---|---|---|---|---|---|---|
| Ordinateur 1366 × 900 | 316 Ko | 13 | 3 | 4 | 104 ms | 104 ms |
| Mobile 390 × 844 | 316 Ko | 13 | 3 | 4 | 100 ms | 100 ms |

Lots JavaScript non compressés : `index` 250 Ko, `maths` (KaTeX) 342 Ko chargé à la demande. Les temps locaux servent
à la comparaison, pas à décrire l'expérience réelle d'un élève ; un passage avec limitation réseau pourra s'ajouter à
la recette.
