<!-- Issue #183 — Cadre RGPD des mineurs : documents de référence (Claude) -->

# Cadre RGPD de Boussole Maîtrise+

> **Statut : BROUILLONS à faire relire.** Aucun de ces textes n'est publié aux utilisateurs. Ils ne valent ni avis
> juridique ni validation d'un spécialiste. Les passages entre crochets `[…]` sont à compléter par le propriétaire
> (identité, adresse, SIRET, contact) : **ne jamais versionner ces données ici si elles sont personnelles**,
> les renseigner dans la version publiée hors dépôt ou dans la configuration.

Décision de cadrage : [RGPD-6](../decisions/rgpd-6.md) (rôles, base légale, durées, référent, mode d'entrée).
Inventaire technique de ce que fait le logiciel : [`docs/RGPD.md`](../RGPD.md).

| Document | Public | Ticket | État |
|---|---|---|---|
| [Charte d'utilisation](../../web/src/charte/charte.md) | élèves, parents, professeurs | #183 | brouillon, publié sur `/charte` |
| [Notice de confidentialité](../../web/src/charte/confidentialite.md) | familles, professeurs, associations | #183, #18 | brouillon, publié sur `/charte` |
| [Registre des traitements](registre-traitements.md) | interne, associations | #18 | brouillon |
| [Demandes des personnes et violations de données](procedure-droits-violations.md) | interne | #18 | brouillon |
| [Perte d'accès et récupération de compte](perte-acces.md) | support, administrateurs | #156 | recette faite sur le code (12/12), à rejouer sur l'instance du pilote |
| [Analyse d'impact (AIPD) courte](aipd.md) | interne, associations | #18, RGPD-6 | brouillon |
| [Trame de convention de sous-traitance](convention-sous-traitance-trame.md) | associations | #18, RGPD-4 | trame, relecture juridique obligatoire |

## Ordre de validation

1. Le propriétaire complète les crochets et tranche les points « À décider » de chaque document.
2. Relecture : un professeur (volet professeurs), un parent (volet parents et résumé élève), un ou deux élèves
   (résumé élève), un conseil compétent pour la notice et la convention.
3. Version, date d'effet et approbation consignées en tête de chaque document.
4. Ensuite seulement : renseigner `PKP_CHARTE_*` et activer l'acceptation (`docs/DEPLOIEMENT.md`). La page
   « Charte et confidentialité » et l'acceptation existent déjà (RGPD-6 bis) ; elles restent inactives sans version.

## Hors de ce dossier

Inscription libre, paiement par carte, CGV et mentions légales commerciales relèvent du projet « Soutien
scolaire » (`docs/COORDINATION.md`). Ce dossier en donne seulement le **cadre RGPD** (registre, notice), sans
rien développer.
