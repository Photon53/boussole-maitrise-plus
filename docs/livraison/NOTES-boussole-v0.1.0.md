# Boussole Maîtrise+ 0.1.0

> Notes de la release GitHub `boussole-v0.1.0`, à publier **après** le GO du propriétaire et la fusion
> `develop` → `main` (dossier : [`LIVRAISON-3-boussole-v0.1.0.md`](LIVRAISON-3-boussole-v0.1.0.md)).
> Première version étiquetée de Boussole : aucune version antérieure n'a été publiée sous ce nom.

## Nouveautés

### Français
- **Professeurs** : choix de la matière en haut du menu (Maths, Français, Anglais) ; l'espace professeur du
  français s'ouvre depuis l'accueil et depuis les dossiers.
- **Validateurs** : une seule file pour les questions et les dossiers de lecture, avec l'aperçu élève à côté du
  corrigé ; « À corriger » demande un motif.
- **Correction des rédactions** : remises « À corriger » et « Corrigées », texte de l'élève en police de lecture,
  critères à cocher pendant la lecture, commentaire guidé.
- **Élèves** : « Ma progression » présentée en bilan par rubrique.
- **Administration** : création d'une classe de français depuis « Élèves et classes ».
- Accessibilité contrôlée sur les cinq rôles (axe-core : aucune violation), affichage mobile revu.

### Tous les espaces
- Banque d'exercices : 10, 20 ou 30 questions par page et accès direct à une page.

## Exploitation
- **Aucune migration** de base de données, **aucun nouveau réglage**.
- Les fonctions fermées le restent : rédaction en ligne, PDF de français, domaines réservés aux classes pilotes.
- Retour arrière : redéployer la version précédente ; rien à faire sur la base.

## Technique
- Actions GitHub et environnement local alignés sur Node 24.15.
- Tests de scénarios du tableau « Séance en direct » pour une classe de français.

Liste complète : les 27 PR fusionnées dans `develop` depuis la livraison #254, détaillées au § 1 du dossier de
livraison.
