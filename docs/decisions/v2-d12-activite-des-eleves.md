# V2-D12 — activité des élèves

- Rubrique : prises-francais-presentation
- Rang : 30
- Date : 2026-11-23
- Décision confirmée : **Parcours du français au niveau de l'anglais** : (1) chaque dossier peut porter un **quiz corrigé par la plateforme** (QCM, corrigé après réponse, ARCH-4), avec meilleur score, score du premier essai et nombre d'essais ; (2) les questions rédigées restent au **retour du professeur**, mais l'élève peut y **répondre en ligne** ; (3) auto-évaluation « Je sais » à quatre niveaux ; (4) progression de la classe par dossier ; (5) mode de correction de la classe ou du dossier (#110, branché pour le français) ; (6) l'administrateur **modifie un dossier dans l'application** (brouillon, soumission, validation par un autre)
- Conséquence : Contrat `boussole-francais-dossier/1` étendu (`quiz`, `je_sais`), garde-fou #98 « aucune correction automatique » limité aux questions rédigées ; migration `0049` ; `/francais/eleve/dossiers/{code}/quiz|corriger|auto-evaluation|reponses`, `/francais/classes/*`, `/francais/reponses/{id}/retour`, `/francais/dossiers/{code}/source|brouillon|soumettre`. Réponses rédigées sous RGPD-2 (fermées tant que `PKP_REDACTION_ACTIVE` est faux)
- Source : #217 (décision du propriétaire du 23/11 : « quiz + réponses rédigées », G2 à G5)
