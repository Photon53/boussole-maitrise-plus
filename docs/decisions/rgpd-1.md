# RGPD-1

- Rubrique : prises-securite-rgpd
- Rang : 20
- Date : 2026-11-13
- Décision : **Enfant** : identifié par son **prénom suivi d'un numéro, sans séparateur** (`Lina1`, `Lina2`…), unique sur toute la plateforme, comparé sans casse ni accents (`Léa1` = `lea1`), numéro **jamais réattribué** ; **aucun nom de famille**. Base de l'identifiant : le prénom **sans accents**, lettres d'origine conservées (`à` → `a`, `é` → `e`), identifiant de **40 caractères au plus** (prénom raccourci). Les **identifiants déjà émis sont conservés** ; le nouveau format ne s'applique qu'aux nouveaux comptes. **Parent** : nom et prénom conservés. **Précisions du 2026-11-15 (#87)** : un classeur d'import dont la colonne « Nom » est remplie est **refusé** (rien n'est importé) ; deux homonymes d'une même classe ou d'un même groupe se distinguent par l'**identifiant affiché à la place du prénom** (« Lina2 »), ce qui garde la connexion prénom + code classe (SEC-D1) ; les numéros sont tenus par un **compteur par prénom normalisé**, sans lien vers aucun compte
- Conséquence : **Appliquée** (#87) : migration `0039` (colonne `enfant.nom` supprimée, noms affichés et journal nettoyés, table `compteur_identifiant`, index uniques sur `lower(identifiant)`), `enfants.identifiant_libre` (compteur atomique, essais bornés), prénom sans lettre refusé ; limitation des tentatives revérifiée : `docs/audit/rgpd-1-limitation-connexion.md` (limite des échecs par adresse : SEC-D5, appliquée)
- Source : #83 (décision du propriétaire), #87
