# Troisième livraison `develop` → `main` — version candidate `boussole-v0.1.0` (#116, #229)

> État **en préparation**. Ce document ne vaut ni GO de production, ni autorisation de créer le tag ou la
> release, ni autorisation de déployer (`docs/VERSIONNING.md` § 3, `AGENTS.md` § 8.1). Les lignes marquées
> **Propriétaire** restent à décider.

## 0. Instantané (29/11/2026)

| Élément | Valeur |
|---|---|
| Produit | Boussole Maîtrise+ (`boussole-v*`) ; aucun contenu PKP associatif concerné |
| Version candidate | **`boussole-v0.1.0`** (arbitrage d'agent, révisable : `ARCH-9`, § 6) |
| `origin/main` | `8534d40b46d3568d520ceeebb6d52dc297b6071b` (fusion de la PR #254, en production) |
| `origin/develop` (candidat) | `147895dd1f472c4013352170ecef11ccce31e64c` (fusion de la PR #286) |
| Base commune | `177834cbc26df4e78acea7b4d3b73770158501a6` |
| Divergence `main...develop` | 11 commits propres à `main` (fusions et un correctif Dependabot), 64 propres à `develop` (27 PR en premier parent) |
| Seul écart de contenu propre à `main` | `docs/audit/preuves/A-03-requirements-app.txt` : `opentelemetry-api` 1.45.1 → 1.45.2 (PR #196). Documentation seule, hors image ; il est conservé par la fusion |
| Tags et releases existants | **aucun** (inventaire du 29/11 : `git tag` vide, aucune release GitHub) |
| Publication DEV du candidat | [exécution n° 122](https://github.com/Photon53/boussole-maitrise-plus/actions/runs/46195574909) : **réussie** sur `147895d` |

Recalcul avant la fusion :

```bash
git fetch origin main develop --tags
git rev-list --left-right --count origin/main...origin/develop
git log --first-parent --format='%h %s' origin/main..origin/develop
git diff --stat origin/develop...origin/main   # attendu : le seul fichier A-03 ci-dessus
```

## 1. Ce que contient la version

### Français (#231, refonte par rôle)

| PR | Contenu |
|---|---|
| #255 | File de validation en deux volets pour le validateur (aperçu élève, corrigé séparé, motif obligatoire pour « À corriger ») |
| #258 | Correction des rédactions par la professeure (fermeture présentée comme un état, critères à cocher, commentaire guidé) |
| #259 | « Ma progression » de l'élève en bilan par rubrique |
| #264 | Passe finale responsive et accessibilité, recette des cinq rôles |
| #267 | Validation des dossiers de lecture dans la même file que les questions |
| #278 | Audit d'accessibilité de la validation des dossiers |
| #279 | Création d'une classe de français depuis « Élèves et classes » |
| #280 | Espace professeur par matière (choix Maths / Français / Anglais), plus d'impasse depuis les dossiers |
| #281 | La carte « Français » de l'accueil professeur ouvre l'espace professeur |

### Commun

| PR | Contenu |
|---|---|
| #283 (#39) | Banque d'exercices : 10, 20 ou 30 questions par page, « Aller à la page » ; paramètre `taille` (1 à 50) des routes `GET /admin/questions` et `GET /enseignants/validation/questions`, compatible (50 par défaut) |
| #285 (#36) | Tests de scénarios du tableau « Séance en direct » avec une classe de français (aucun code applicatif) |

### Outillage, CI et documentation (hors image)

#257, #263, #271 (consignes d'agents et autorisations), #261, #262 (retrait de `pkp-anglais-beta.yml`), #266, #268,
#270, #272 (actions GitHub sous Node 24, banc des sauvegardes en CI), #284 (Node 24.15 en local), #286 (synthèse du
cahier des charges), et cinq mises à jour Dependabot de dépendances de développement (#273 à #277).

## 2. Ce qui change à l'exploitation

| Point | Valeur |
|---|---|
| Migrations Alembic | **aucune** (pas de nouveau fichier dans `api/migrations/versions/`) ; la base de production reste en `0044` ou au niveau actuel |
| Réglages (`api/app/config.py`, `.env`) | **aucun** nouveau réglage ni changement de valeur par défaut |
| API | 3 fichiers : `admin_contenu.py`, `validation_maths.py`, `schemas_admin.py` (paramètre `taille`, réponse enrichie de `page` et `taille`) |
| Front | 48 fichiers sous `web/src` (Français, navigation enseignant, pagination, feuilles de style découpées) |
| Dockerfiles, Compose, `deploy/` | inchangés, sauf le banc simulé `deploy/sauvegarde/tests/test-sauvegarde-prod.sh` (jamais dans une image) |
| Fonctions fermées | inchangées : rédaction en ligne (`PKP_REDACTION_ACTIVE`), PDF Français (`PKP_PDF_FRANCAIS_OUVERT`), domaines fermés et classes pilotes restent tels quels |
| Données personnelles | aucune donnée nouvelle (RGPD-1 et RGPD-2 inchangés) |

Ce qu'une fusion dans `main` déclenche : **uniquement** `ci.yml` (contrôles). Aucun workflow ne déploie la
production : le déploiement reste une action du propriétaire.

## 3. Contrôles

| Contrôle | Résultat |
|---|---|
| Publication DEV n° 122 sur `147895d` (tests, construction et envoi des images, mise à jour du pointeur DEV) | réussie |
| CI des PR fusionnées (#280, #283, #284, #285) | vertes avant fusion |
| Contrôles locaux sur `147895d` (§ 3.2 et § 3.3 de `AGENTS.md`) | voir § 3.1 |
| Recette navigateur multi-rôles | locale (20/20) sur les PR de #231 ; recette sur DEV : **Propriétaire** |

### 3.1 Contrôles locaux sur `147895d`

| Commande | Résultat |
|---|---|
| `(cd api && python -m app.contenu verifier)` | valide |
| `(cd engine && pytest -q)` | 206 passed |
| `(cd api && pytest -q -n auto -W ignore::DeprecationWarning)` | 1609 passed |
| `(cd web && npm audit --omit=dev --audit-level=high)` (Node 24) | 0 vulnérabilité |
| `(cd web && npm test)` (Node 24) | 298 passed |
| `(cd web && npm run build)` (Node 24) | réussi |

## 4. Risques

| Risque | Niveau | Parade |
|---|---|---|
| Professeur de plusieurs matières : nouveau sélecteur de matière dans le menu (#280) | faible | un professeur d'une seule matière ne voit aucun changement ; essayer un compte maths + français sur DEV |
| Espace professeur du français invisible pour un compte sans habilitation « professeur — Français collège » | faible (comportement voulu) | attribuer l'habilitation dans Administration › Équipe ; se reconnecter |
| Pagination : la taille par défaut de l'écran passe de 50 à 20 | faible | l'API garde 50 par défaut ; la file de validation n'est pas touchée |
| Tableau « Séance en direct » : la route vérifie la propriété de la classe, pas l'habilitation dans sa discipline | existant, non aggravé | décision **Propriétaire** signalée dans #36 |

## 5. Retour arrière

**Avant le déploiement** (**Propriétaire**) : sauvegarde chiffrée de la base de production avec
`deploy/sauvegarde-prod.sh` (script d'exploitation, interdit aux agents), et vérification qu'elle se relit.

Aucune migration : le retour arrière consiste à redéployer l'artefact précédent (images construites depuis
`8534d40`, en production avant cette livraison), sans action sur la base. Côté Git, `git revert -m 1 <commit de
fusion>` sur une branche dédiée, par PR.

## 6. Numérotation (`ARCH-9`, arbitrage d'agent, révisable)

Aucun tag n'existe encore. La première version officielle de Boussole prend **`boussole-v0.1.0`**, alignée sur
les versions déjà déclarées par `web/package.json`, `api/pyproject.toml` et `engine/pyproject.toml` (`0.1.0`),
sans supposer de version historique publiée (`docs/VERSIONNING.md` § 1). `1.0.0` reste réservé à l'ouverture
du pilote, sur décision du propriétaire. Option écartée : `boussole-v0.3.0`, compté d'après les livraisons
précédentes, qui supposerait des versions jamais étiquetées.

## 7. Circuit restant (`docs/VERSIONNING.md` § 3)

| Étape | Responsable | État |
|---|---|---|
| 1. PR dédiée (ce dossier, puis PR `develop` → `main`) | agent | préparée |
| 2. Contrôles automatiques | CI | § 3 |
| 2 bis. Recette sur DEV (parcours Français multi-rôles, compte maths + français) | **Propriétaire** | à faire |
| 3. Dossier de livraison | agent | ce document ; digest des images à relever dans l'exécution DEV n° 122 |
| 4. **GO humain explicite** | **Propriétaire** | à donner dans #116 |
| 5. Fusion `develop` → `main`, puis tag `boussole-v0.1.0` sur le commit de fusion et release (notes : [`NOTES-boussole-v0.1.0.md`](NOTES-boussole-v0.1.0.md)) | **Propriétaire** | après GO |
| 6. Sauvegarde de la base (§ 5), déploiement de l'artefact validé, contrôles de santé et parcours | **Propriétaire** | après tag |
| 7. Registre de déploiement (`docs/VERSIONNING.md` § 5) | **Propriétaire** | après déploiement |

Le commit de fusion dans `main` diffère du candidat `147895d` par le seul fichier de documentation A-03, absent
des images (`.dockerignore` exclut `docs/`) : les images DEV construites depuis `147895d` restent l'artefact à
déployer.

---

<sub>Dossier préparé par **Claude** (Claude Code), 29/11/2026, Refs #116, #229.</sub>

Contrôles annoncés par `docs/VERSIONNING.md` § 6 (format et unicité du tag, GO obligatoire, digest déployé =
digest testé) : **aucun n'est encore imposé par la CI**. Ils restent des vérifications manuelles du propriétaire.
