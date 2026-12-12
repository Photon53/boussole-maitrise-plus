<!-- Issue #18 — Registre des activités de traitement (Claude) -->

# Registre des activités de traitement

> **BROUILLON v0.1 du 12/12/2026.** Tenu par le responsable (Boussole, entrepreneur individuel) pour ses propres
> traitements, et comme sous-traitant pour les associations (article 30.2 : liste des associations et catégories
> de traitements). Une fiche par traitement ; à mettre à jour à chaque nouvelle donnée ou fonction.

| # | Traitement | Finalité | Personnes | Données | Base légale | Destinataires | Durée | Source technique |
|---|---|---|---|---|---|---|---|---|
| T1 | Parcours pédagogique | cours, exercices, diagnostic, corrections, progression | élèves (mineurs) | prénom, identifiant, classe/groupe, code haché, réponses, résultats, temps | contrat | élève, professeur, parent (bilans), admin | 365 j d'inactivité | `models.Eleve`, `Enfant`, `ObservationDiagnostic`, `app/purge.py` |
| T2 | Rédactions (fermé) | correction humaine | élèves | textes, commentaires | contrat | élève, professeur de la classe | 31 août / +30 j | `models.Redaction`, RGPD-2 |
| T3 | Comptes adultes | accès et suivi | parents, professeurs, admins | nom, prénom, e-mail, mot de passe haché, TOTP (admins) | contrat | admin | parent : tant qu'il suit un enfant ; professeur : durée de la collaboration [à fixer] | `models.Parent`, `Enseignant` |
| T4 | Acceptation de la charte (à développer) | preuve de l'information et de l'acceptation | adultes | compte, version, date | intérêt légitime | admin | durée du compte | à créer |
| T5 | Sécurité | journal d'administration, limitation des essais, journaux serveur | tous | identifiant de compte, action, IP | intérêt légitime | admin, hébergeur | journal : [à fixer] ; serveur : 3 × 10 Mo | `app/journal.py`, `app/limitation.py` |
| T6 | Remarques | amélioration du service | utilisateurs | texte, identité si non anonyme | intérêt légitime | admin | durée élève depuis le dernier traitement | § 7 de `docs/RGPD.md` |
| T7 | Accueil et demandes (fermé) | répondre aux demandes, candidatures, partenariats | adultes non inscrits | coordonnées, message, CV | mesures précontractuelles / intérêt légitime | admin | familles et questions 12 mois, candidatures 2 ans (supprimées si refus), partenariats 3 ans (RGPD-3) | `app/accueil.py` |
| T8 | Inscription libre et paiement (projet Soutien scolaire, à venir) | inscription, facturation | parents | identité, e-mail, facturation ; carte chez le prestataire | contrat, obligation légale | admin, prestataire de paiement | factures 10 ans | hors tronc commun |
| T9 | Sauvegardes | restauration | tous | copie chiffrée de la base | intérêt légitime | hébergeur (stockage) | 60 j | `docs/exploitation/technique.md` T-04 |

## Sous-traitants de Boussole

| Prestataire | Rôle | Localisation | Contrat |
|---|---|---|---|
| Oracle Cloud | hébergement environnement association | [région à vérifier] | conditions de l'hébergeur (DPA) à archiver |
| Google Cloud | hébergement environnement GCP | [région à vérifier] | DPA à archiver |
| [paiement], [e-mails] | si ouverts | UE exigée | à signer avant ouverture |

## Analyse d'impact (AIPD)

Mineurs (personnes vulnérables) et évaluation de leurs acquis : deux critères de la liste CNIL. Une AIPD est donc
**à réaliser** avant le pilote, avec l'outil PIA de la CNIL (gratuit). Proposée : version courte fondée sur ce
registre et `docs/RGPD.md`.
