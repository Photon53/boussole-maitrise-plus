<!-- Issue #352 — Coordination des projets Développement et Soutien scolaire (Claude) -->
# Coordination entre projets sur ce dépôt

Deux projets modifient ce dépôt en parallèle (décision du propriétaire du 08/12/2026, ARCH-14). Ce fichier dit
**qui possède quoi** et **comment se coordonner**. Il ne suit pas l'avancement : celui-ci reste dans les issues et
les PR (`AGENTS.md` § 4). Les interdits et invariants de `AGENTS.md` valent pour les deux projets.

## Les deux projets

| Projet | Périmètre | Code |
|---|---|---|
| **Développement** (cœur pédagogique) | contenus, cours, exercices, diagnostic, progression, comptes, rôles, classes, groupes, administration commune, exploitation commune | tout le dépôt **hors** chemins commerciaux |
| **Soutien scolaire** (Boussole Soutien Scolaire, commercial) | recrutement des professeurs, demandes des familles, les 4 offres, abonnements, paiements | **seulement** les chemins commerciaux de [`api/app/soutien/PERIMETRE.md`](../api/app/soutien/PERIMETRE.md) |

Chemins commerciaux (liste qui fait foi : `PERIMETRE.md`, lue par `api/tests/soutien/test_soutien_isolation.py`) :
`api/app/soutien/`, `api/tests/soutien/`, `api/migrations/soutien/`, `web/src/soutien/`,
`deploy/docker-compose.soutien.yml`. Ils ne partent jamais vers PKP Éducation (ARCH-11).

Deux éléments de ces chemins restent aux mains de Développement, parce qu'ils fixent la frontière elle-même :
la liste des chemins et les règles de `PERIMETRE.md`, et le garde-fou
`api/tests/soutien/test_soutien_isolation.py`. Les élargir ou les assouplir change le périmètre commercial :
décision du propriétaire (`AGENTS.md` § 1). Soutien scolaire tient à jour le reste de `PERIMETRE.md`
(données, réglages, activation).

## Zones partagées : propriétaire unique, Développement

Développement est le **seul** à modifier ces zones. Soutien scolaire les consomme sans les réécrire. Liste non
exhaustive : tout fichier hors chemins commerciaux appartient à Développement (par exemple `api/app/journal.py`,
`api/app/limitation.py`, `web/src/api.js`, `web/src/navigation.js`).

| Zone | Fichiers |
|---|---|
| Rôles, droits, habilitations | `api/app/permissions.py`, `api/app/auth.py`, `api/app/security.py`, `api/app/admin.py`, `api/app/routes/admin*.py` |
| Schéma de base commun | `api/app/db/models.py`, `api/migrations/versions/` (chaîne Alembic commune), `api/migrations/env.py`, `api/alembic.ini` |
| Branchement des modules | `api/app/config.py`, `api/app/main.py`, `api/app/extensions.py`, `web/src/App.jsx`, `web/src/extensions.js` |
| « Accueil et demandes », purge, données personnelles | `api/app/accueil.py`, `api/app/routes/accueil.py`, `api/app/purge.py`, `web/src/admin/AccueilDemandes.jsx`, `docs/RGPD.md` |
| Exploitation commune | `deploy/` (sauf `docker-compose.soutien.yml`), `scripts/`, `infrastructure/`, `.github/` |
| Règles et décisions | `AGENTS.md`, `.claude/skills/`, `docs/DECISIONS.md`, ce fichier |

Seule exception : le module commercial ajoute ses propres décisions dans `docs/decisions/` (un fichier par
décision) et régénère les tableaux de `docs/DECISIONS.md` (`python3 scripts/decisions.py index`), sans en éditer
la prose.

## Demander un changement d'une zone partagée

Soutien scolaire ne modifie pas lui-même une zone partagée, même pour une ligne. Il ouvre une issue :

1. Titre préfixé `[Soutien scolaire][Demande au tronc commun]`.
2. Besoin, ce qui en dépend, et proposition **générique** : un fichier commun ne contient rien de commercial
   (pas de prix, d'offre, ni le nom du module ; `PERIMETRE.md`, « Règles »).
3. Développement traite la demande dans sa propre PR vers `develop` ; Soutien scolaire s'appuie dessus après sa
   fusion.

Une nouvelle table commerciale va dans la branche Alembic `api/migrations/soutien/` (étiquette `soutien`), qui
appartient à Soutien scolaire. La **création** de cette branche touche `api/alembic.ini` (`version_locations`) et
peut-être `api/migrations/env.py` : elle passe donc par une demande au tronc commun, avec la première table. La
règle « une seule tête » (skill `integration-git`) vaudra alors par branche : une tête commune et une tête
`soutien`. Toute modification d'une table commune, d'un rôle ou d'un droit relève de la procédure ci-dessus.

## Branches et PR

- Les deux projets branchent depuis `develop` à jour et ouvrent leurs PR vers `develop`, jamais `main`
  (`AGENTS.md` § 4, skill `integration-git`).
- Une PR = un projet = un périmètre : une PR de Soutien scolaire ne touche que des chemins commerciaux (plus, au
  besoin, un fichier dans `docs/decisions/` et `docs/DECISIONS.md` régénéré).
- PR petites et fréquentes ; intégration une à une, synchronisation après chaque fusion qui touche les mêmes
  fichiers (`scripts/synchroniser-branche.sh`).
- Les issues de Soutien scolaire portent le préfixe `[Soutien scolaire]` dans leur titre.

## Qui travaille sur quoi

Dans GitHub, pas dans ce fichier :

- Soutien scolaire : issues ouvertes dont le titre contient `[Soutien scolaire]`
  (recherche `is:issue is:open "Soutien scolaire" in:title`) et PR dont la branche touche les chemins commerciaux.
- Développement : toutes les autres issues et PR.
- Avant de toucher un fichier, regarder les PR ouvertes qui le modifient (skill `integration-git`, « Démarrer »).
