# DEV-D5

- Rubrique : prises-securite-rgpd
- Rang : 90
- Date : 2026-11-13
- Décision : **Exception D5 (DEV)** : `boussole-dev-tf-plan` peut lister les objets du bucket de déploiement et leurs métadonnées, mais ne doit jamais lire leur contenu
- Conséquence : Contrôle `scripts/controle-acces-sauvegardes.sh` affiche « exception D5 acceptée » ; aucun identifiant personnel dans les noms ni métadonnées des sauvegardes ; réduction des droits suivie dans #74
- Source : #65 (commentaires du 13/11)
