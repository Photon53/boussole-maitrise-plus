<!-- Issue #29 — Validations pédagogiques entre environnements (Claude) -->

# Faire passer les validations pédagogiques d'un environnement à l'autre

Une validation saisie dans l'application (page « Validation ») est enregistrée dans la base de **cette** instance.
Elle n'atteint la production qu'en passant par le dépôt : décision ARCH-15, issue #29.

```
instance pilote ──export CSV (lecture seule)──▶ poste du propriétaire ──rapatrier──▶ YAML ──PR relue──▶ develop
                                                                                              │
production ◀──── import du contenu rejoué au déploiement (`app.contenu importer`) ◀───────────┘
```

## 1. Exporter depuis l'instance (propriétaire)

Lecture seule : la commande n'écrit rien dans la base.

```bash
# Instance à jour (image contenant app/validations.py) :
docker compose run --rm --no-deps api python -m app.validations exporter --sortie - > validations-pilote.csv
```

Instance plus ancienne (la commande n'existe pas encore dans son image) : la même requête en SQL donne le même
fichier.

```bash
docker compose exec -T db psql -U pkp -d pkp -c "COPY (
  SELECT code, statut_validation, valide_par, valide_le, type, forme, enonce, solution,
         correction, gabarit, modifiee_admin_le
  FROM question
  WHERE code IS NOT NULL AND statut_validation <> 'a-valider'
  ORDER BY code
) TO STDOUT WITH CSV HEADER" > validations-pilote.csv
```

Ce fichier contient les **noms des validateurs** : il ne se versionne pas (`validations*.csv` et `noms-validateurs*.yaml` sont ignorés par Git)
et se supprime après usage.

## 2. Table de correspondance des validateurs (propriétaire)

Le dépôt est public. Le nom saisi dans l'application est remplacé par le libellé de la table ; un nom absent de la
table bloque ses questions. Fichier hors dépôt, par exemple `noms-validateurs.yaml` :

```yaml
Mme Martin: Prof-maths-01
```

## 3. Rapatrier dans les YAML (branche depuis `develop`)

```bash
cd api
python -m app.validations rapatrier ../validations-pilote.csv --correspondance ../noms-validateurs.yaml          # simulation
python -m app.validations rapatrier ../validations-pilote.csv --correspondance ../noms-validateurs.yaml --ecrire
python -m app.contenu verifier && python -m app.contenu inventaire
```

Le bilan classe chaque question :

| Cas | Effet |
|---|---|
| Reportée | bloc `validation` (statut, libellé, date, `empreinte`) écrit dans le YAML |
| Déjà à jour | rien (commande idempotente) |
| Conflit de contenu | la question a été modifiée sur l'instance : reporter d'abord la modification dans le YAML (PR de contenu) ou la faire relire de nouveau ; rien n'est écrit |
| Conflit de validation | le dépôt porte déjà une autre validation : à trancher à la main |
| Refusée (règle E0.2) | validée sans corrigé ni `auteur` dans le dépôt, ou libellé du relecteur égal à l'auteur ; rien n'est écrit pour elle |
| Code absent, validation incomplète, validateur sans correspondance | rien n'est écrit ; voir le bilan |

Les validations « à corriger » sont reportées comme les validations « validée » : la question reste hors des
parcours élèves dans tous les environnements.

## 4. PR, puis déploiement

PR vers `develop` (relue par le propriétaire). Au déploiement suivant, l'import du contenu applique les validations.
Le journal d'import indique aussi :

- **Protection levée** : sur l'instance d'origine, une question validée dans l'IHM était figée
  (`modifiee_admin_le`) ; base et dépôt étant désormais identiques (nom du validateur excepté), les prochaines
  mises à jour du dépôt s'y appliquent de nouveau. Cette instance garde le vrai nom du validateur tant que le
  statut et la date sont ceux du dépôt ;
- **Protégées** : questions modifiées dans l'administration de cet environnement et différentes du dépôt, laissées
  telles quelles.

## Garde-fous

- `empreinte` : SHA-256 (16 caractères) du type, de l'énoncé, de la solution, de la forme, du gabarit et du corrigé
  (`app.contenu.empreinte`). Modifier l'un d'eux dans un YAML validé fait échouer `verifier` (et la construction
  de l'image) : remettre `validation: {statut: a-valider}` et faire relire.
- Le dépôt ne porte aucune validation sans empreinte (test `test_le_depot_ne_porte_aucune_validation_sans_empreinte`).
- Hors champ : questions créées dans l'IHM (sans code), versions de séances d'anglais et de dossiers de français.
