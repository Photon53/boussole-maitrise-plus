<!-- Issue #183 — Notice de confidentialité de Boussole Maîtrise+ (Claude) -->

# Notice de confidentialité

> **BROUILLON v0.1 du 12/12/2026, non approuvé, à faire relire par un conseil compétent.** Les crochets sont à
> compléter hors dépôt. Ne rien promettre que le logiciel ne fait pas : chaque mesure citée renvoie à
> [`docs/RGPD.md`](../RGPD.md).

## Qui est responsable de vos données ?

| Vous êtes inscrit… | Responsable du traitement | Rôle de Boussole |
|---|---|---|
| **directement** auprès de Boussole (famille, professeur) | Boussole, [nom commercial], entrepreneur individuel, [adresse], SIRET [n°] | responsable |
| **par une association** partenaire | l'association, [nom, adresse] | sous-traitant : traite les données pour l'association et selon ses instructions (convention) |

Les règles d'accès au site (charte) sont les mêmes pour tous et fixées par Boussole (décision RGPD-4).
Contact pour toute question ou demande : [adresse électronique dédiée]. Référent données personnelles :
[nom ou fonction]. Aucun délégué à la protection des données (DPO) n'est désigné à ce jour [à confirmer].

## Pourquoi, et sur quelle base ?

| Finalité | Base légale |
|---|---|
| Fournir les cours, exercices, diagnostic, corrections et suivi de progression | exécution du contrat d'inscription conclu par le parent (ou de la convention avec l'association) |
| Permettre au parent et au professeur de suivre l'élève | exécution du contrat |
| Sécuriser le service (connexion, limitation des essais, journal d'administration) | intérêt légitime |
| Facturer une inscription payante (si ouverte) | obligation légale (comptabilité) |
| Traiter les remarques et les demandes d'information | intérêt légitime |

Nous ne demandons pas de consentement pour ces usages. Aucun usage publicitaire, aucune revente, aucun
entraînement d'IA avec les travaux des élèves.

## Quelles données ?

- **Élève** : prénom, identifiant pédagogique (`Lina1`), classe ou groupe, code de connexion stocké sous forme
  chiffrée irréversible, réponses, résultats, diagnostic, temps de travail. **Ni nom de famille, ni e-mail, ni
  date de naissance, ni photo.**
- **Parent** : nom et prénom (facultatifs), e-mail, mot de passe chiffré, enfants suivis, date de dernière
  connexion. Si l'inscription payante est ouverte : données de facturation ; **les numéros de carte sont saisis
  chez le prestataire de paiement et ne sont jamais reçus ni conservés par Boussole**.
- **Professeur** : nom, e-mail, mot de passe chiffré, classes.
- **Tous** : adresse IP dans les journaux techniques (pas de contenu des travaux dans ces journaux).

Aucun traceur publicitaire ni outil de mesure d'audience ; aucun script tiers.

## Qui voit quoi ?

L'élève voit son travail ; son professeur, celui de ses classes ; le parent, les bilans de ses enfants
rattachés (pas les rédactions) ; l'administrateur, ce qu'exige la gestion des comptes, chaque action sensible
étant journalisée. Prestataires : hébergeur [Oracle Cloud / Google Cloud, région à compléter : UE exigée],
[prestataire de paiement et d'e-mails si ouverts]. Aucun transfert hors de l'Union européenne [à vérifier pour
chaque prestataire].

## Combien de temps ?

| Données | Durée |
|---|---|
| Compte et travaux de l'élève | supprimés **365 jours** après la dernière activité, ou à la demande |
| Rédactions et commentaires | jusqu'au **31 août** de l'année scolaire, 30 jours après le départ de la classe |
| Compte parent | supprimé dès qu'il ne suit plus aucun enfant |
| Acceptation de la charte | tant que le compte existe |
| Remarques | même durée que les données des élèves, depuis le dernier traitement |
| Demandes reçues avant inscription (familles, questions) | 12 mois après le dernier échange |
| Candidatures de professeurs, CV compris | 2 ans au plus ; supprimées dès un refus |
| Partenariats | 3 ans après le dernier échange |
| Factures (si paiement) | 10 ans (obligation comptable) |
| Journaux serveur | rotation par taille (quelques jours à quelques semaines) |
| Sauvegardes chiffrées | **60 jours**, puis effacées ; une suppression est réappliquée après toute restauration |

## Vos droits

Accès, rectification, effacement, limitation, opposition, portabilité. Pour un élève mineur, la demande est faite
par un responsable légal ou par l'élève avec lui. Réponse **sous un mois**. Export et suppression sont déjà
possibles depuis l'application (bouton « Exporter », « Supprimer »). Si vous êtes inscrit par une association,
adressez-vous à elle ; Boussole l'aide à répondre. Vous pouvez saisir la CNIL (cnil.fr).

## Sécurité

Connexion chiffrée (HTTPS), mots de passe et codes chiffrés, nombre d'essais limité, double facteur pour les
administrateurs, sauvegardes chiffrées [à cocher après la première restauration de contrôle, #8], cloisonnement strict entre classes, familles et associations.
En cas de violation de données présentant un risque, nous prévenons la CNIL sous 72 heures et, si le risque est
élevé, les personnes concernées.

**À décider / compléter** : identité et contact ; région d'hébergement exacte de chaque environnement ;
prestataires de paiement et d'e-mails (projet Soutien scolaire) ; date d'effet.
