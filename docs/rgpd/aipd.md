<!-- Issue #18 — Analyse d'impact relative à la protection des données (AIPD) courte (Claude) -->

# Analyse d'impact (AIPD) courte — Boussole Maîtrise+

> **BROUILLON v0.1 du 12/12/2026, non validé.** Décision RGPD-6 : une AIPD courte avant le pilote de janvier 2027,
> parce que le traitement concerne des **mineurs** (personnes vulnérables) et **évalue leurs acquis**, deux critères
> de la [liste CNIL](https://www.cnil.fr/sites/default/files/atoms/files/liste-traitements-avec-aipd-requise-v2.pdf).
> Structure reprise de la méthode de la CNIL (outil PIA, gratuit) : on peut recopier ce texte dans l'outil. À
> relire par le propriétaire, puis par un conseil compétent ; à refaire à chaque changement important (inscription
> libre, paiement, rédaction en ligne, nouveau prestataire).

Sources : [`docs/RGPD.md`](../RGPD.md) (ce que fait le logiciel, testé), [registre](registre-traitements.md),
décisions `RGPD-1` à `RGPD-6 bis` (`docs/decisions/`).

## 1. Le traitement

| | |
|---|---|
| Nom | Boussole Maîtrise+ : cours, exercices corrigés, diagnostic des acquis, suivi de progression (maths, français, anglais, collège) |
| Responsable | Boussole (entrepreneur individuel) pour les inscriptions directes ; chaque **association** pour ses membres, Boussole étant alors sous-traitant (RGPD-4, RGPD-6) |
| Personnes | élèves mineurs (11-15 ans), parents, professeurs et intervenants, administrateurs |
| Données | élève : prénom, identifiant `Lina1`, classe ou groupe, code haché, réponses, résultats, diagnostic, temps de travail ; parent : e-mail, nom et prénom facultatifs, mot de passe haché ; professeur : nom, e-mail, mot de passe haché ; acceptation de la charte (version, date) ; journaux techniques (IP) |
| Données exclues | nom de famille, e-mail, date de naissance, photo de l'élève ; aucune donnée de santé ; textes libres fermés (`PKP_REDACTION_ACTIVE=false`) |
| Destinataires | l'élève ; son professeur ; ses parents (bilans, pas les textes) ; les administrateurs de son association ; hébergeur |
| Hébergement | Oracle Cloud (environnement de l'association) et Google Cloud ; **régions à confirmer dans l'Union européenne** |
| Durées | 365 jours d'inactivité ; rédactions jusqu'au 31 août ; sauvegardes 60 jours ; voir la notice |

## 2. Nécessité et proportionnalité

| Principe | Appréciation | Preuve |
|---|---|---|
| Finalité déterminée | apprentissage et suivi pédagogique ; aucun usage publicitaire, aucune revente, aucun entraînement d'IA sur les travaux | charte, RGPD-2 |
| Base légale | contrat d'inscription signé par le parent (ou convention avec l'association) ; intérêt légitime pour la sécurité | RGPD-6 |
| Minimisation | prénom et identifiant seulement ; nom de famille refusé par l'API et l'import | RGPD-1, migration `0039`, tests |
| Exactitude | rectification du prénom par suppression et recréation (historique perdu) : limite connue | `docs/RGPD.md` § 3 |
| Conservation | purge automatique quotidienne ; purge d'une association en deux temps (PR #375, en relecture) | `app/purge.py`, RGPD-5 |
| Information | charte et notice publiques (`/charte`), résumé élève, acceptation des adultes | RGPD-6 bis |
| Droits | export et suppression dans l'application ; procédure d'un mois | `procedure-droits-violations.md` |
| Sous-traitance | convention article 28 avec chaque association ; conditions des hébergeurs à archiver | trame de convention |
| Transferts | aucun prévu hors Union européenne : **à vérifier** pour chaque prestataire | registre |

## 3. Risques

Gravité et vraisemblance de 1 (négligeable) à 4 (maximale), **après** les mesures existantes.

| Risque | Sources | Impact pour l'élève | Mesures en place | Gravité | Vraisemblance |
|---|---|---|---|---|---|
| **Accès illégitime** (un adulte voit les résultats d'un élève qui n'est pas le sien, ou d'une autre association) | erreur d'habilitation, compte partagé, mot de passe volé | moqueries, étiquetage, perte de confiance | cloisonnement testé par une matrice de tous les rôles et routes (`test_isolement_acces.py`), 404 hors périmètre, limitation des essais, double facteur des administrateurs, mots de passe forts, sessions courtes | 2 | 2 |
| **Rattachement parent erroné** (un adulte suit un enfant qui n'est pas le sien) | erreur de saisie de l'e-mail, séparation des parents | exposition des résultats à un tiers | rattachement par le professeur ou l'administrateur seulement, procédure de vérification, retrait possible ; pas d'inscription libre pour le pilote | 2 | 2 |
| **Modification non désirée** (résultats ou codes changés) | compte d'élève deviné | travail faussé | code haché, 5 essais par compte, 60 par adresse, renouvellement par le professeur ou le parent | 1 | 2 |
| **Disparition des données** | panne, erreur d'exploitation, purge mal faite | travail perdu | sauvegardes chiffrées hors serveur ; purge d'association avec quarantaine de 30 jours et levée possible (PR #375) ; **restauration jamais testée sur la vraie machine (#8)** | 2 | **3** |
| **Fuite par les journaux ou exports** | export JSON égaré, journaux serveur | exposition hors plateforme | aucun texte d'élève dans les journaux, exports journalisés et réservés, journaux bornés | 2 | 2 |
| **Profilage ou étiquetage pédagogique** | bilans lus comme des notes officielles | orientation ou jugement hâtif | charte : « indications pédagogiques », pas de classement, parents sans accès aux textes | 2 | 2 |

## 4. Plan d'action avant le pilote

| # | Action | Responsable | Échéance | Lien |
|---|---|---|---|---|
| 1 | Tester une restauration complète de sauvegarde sur la vraie machine et réappliquer les suppressions | propriétaire, exploitation | avant le pilote | #8 |
| 2 | Confirmer les régions d'hébergement (UE) et archiver les conditions de sous-traitance des hébergeurs | propriétaire | avant le pilote | registre |
| 3 | Renseigner `PKP_CHARTE_*` et activer l'acceptation de la charte | propriétaire | avant le pilote | `docs/DEPLOIEMENT.md` |
| 4 | Signer la convention de sous-traitance avec l'association du pilote | propriétaire, conseil | avant le pilote | trame |
| 5 | Recette des accès et de la perte d'accès avec des comptes fictifs | agent, propriétaire | avant le pilote | #156 |
| 6 | Nommer le référent données et créer l'adresse de contact | propriétaire | avant le pilote | RGPD-6 |
| 7 | Revoir cette AIPD avant l'inscription libre, le paiement ou la rédaction en ligne | propriétaire | à chaque ouverture | RGPD-2, projet Soutien scolaire |

## 5. Avis et validation

- [ ] Avis du référent données personnelles : …
- [ ] Avis d'un conseil compétent (facultatif mais recommandé) : …
- [ ] Avis des personnes concernées (un parent, un professeur) : …
- [ ] Décision du responsable : risques résiduels **acceptables** / à réduire avant le pilote ; date ; version.

**Conclusion proposée** : risques résiduels acceptables pour un **pilote restreint**, à condition de réaliser les
actions 1 à 6. Le risque « disparition des données » reste le plus élevé tant que la restauration n'est pas testée.
