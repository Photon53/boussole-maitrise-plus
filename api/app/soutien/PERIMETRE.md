<!-- Issue #338 — Périmètre du code commercial de Boussole Soutien Scolaire (Claude) -->
# Périmètre commercial : chemins exclus de PKP Éducation

Boussole Soutien Scolaire est l'activité commerciale de Boussole Maîtrise+ (décision ARCH-11). Son code vit dans ce
dépôt mais **ne doit jamais être transféré vers PKP Éducation** (invariant « PKP Éducation », `AGENTS.md` § 3).

## Chemins exclus de tout transfert vers PKP Éducation

Un chemin par ligne entre les marqueurs ; le test `api/tests/soutien/test_soutien_isolation.py` lit cette liste.

<!-- chemins-commerciaux:debut -->
api/app/soutien/
api/tests/soutien/
api/migrations/soutien/
web/src/soutien/
deploy/docker-compose.soutien.yml
<!-- chemins-commerciaux:fin -->

## Règles

- Le tronc commun n'importe jamais ces chemins et ne nomme pas le module : il le branche par configuration
  (`PKP_EXTENSIONS=["app.soutien"]`, `app/extensions.py`). Le test d'isolation échoue sinon.
- Tables commerciales : branche Alembic séparée `api/migrations/soutien/` (étiquette `soutien`), créée avec la
  première table ; la chaîne de migrations commune reste transférable sans elle.
- Ouverture : `BOUSSOLE_SOUTIEN_ACTIF`, faux par défaut. En production, la variable et `PKP_EXTENSIONS` ne sont
  transmises par `deploy/docker-compose.yml` qu'après décision du propriétaire.
- Aucun prix, formule, durée ni identifiant de paiement codé en dur ; aucune activation de paiement réel sans
  autorisation explicite du propriétaire.
- Un fichier commun qui doit évoluer pour ce module (origine d'une demande, champ de profil) reste générique : il
  ne contient rien de commercial.

## Données (#340, ARCH-12)

Les demandes du module sont des demandes d'« Accueil et demandes » d'origine `extension`, avec
`details["module"] == "soutien"` : file « famille » (demande d'une famille) et file « candidature » (profil guidé
d'un professeur, fiche commune). Leurs données propres sont dans `details` : elles suivent la purge, l'export et
l'effacement de la demande, CV compris. Aucune table propre pour l'instant.

## Réglages

| Variable | Défaut | Rôle |
|---|---|---|
| `PKP_EXTENSIONS` | `[]` | `["app.soutien"]` branche le module |
| `BOUSSOLE_SOUTIEN_ACTIF` | faux | ouvre les formulaires publics |
| `BOUSSOLE_SOUTIEN_OFFRES_OUVERTES` | `[]` | offres ouvertes une à une ; une offre fermée reste demandable comme simple intérêt |
| `BOUSSOLE_SOUTIEN_NIVEAU_PRIMAIRE` | faux | décision ouverte du propriétaire |
| `BOUSSOLE_SOUTIEN_RESPONSABLE_TRAITEMENT` | vide | responsable du traitement affiché avant collecte (#347) ; **vide : formulaires fermés** |
| `BOUSSOLE_SOUTIEN_CONTACT_DONNEES` | vide | e-mail pour les demandes sur les données ; **vide : formulaires fermés** |
| `PKP_ACCUEIL_CONSERVATION_JOURS` | `{}` | durée par file, commune ; **sans durée, la file ne collecte rien** |
| `BOUSSOLE_SOUTIEN_FORMULES` | `[]` | formules payantes (#341), JSON ; seul `code` est obligatoire, le reste « à définir » |
| `BOUSSOLE_SOUTIEN_PAIEMENTS_REELS_AUTORISES` | faux | autorisation explicite du propriétaire d'encaisser |
| `BOUSSOLE_SOUTIEN_PREREQUIS_COMMERCIAUX_VALIDES` | faux | tarifs, statut juridique, CGV et mentions légales réglés |

Formule : `{"code", "offre" (abonnement-professeur | cours-boussole | abonnement-famille), "libelle", "prix",
"periodicite", "duree_acces_jours", "fournisseur" (stripe-payment-link | lien), "mode" (test | reel), "lien"}`.
Exemple de test, sans valeur commerciale :
`BOUSSOLE_SOUTIEN_FORMULES='[{"code": "cours-test", "offre": "cours-boussole", "lien": "https://buy.stripe.com/test_…"}]'`.
Une formule en mode réel empêche le démarrage sans les deux réglages ci-dessus ; son lien n'est transmis que si
l'offre est ouverte et le prix fixé. Changer de fournisseur : `"fournisseur": "lien"` et l'adresse https du nouveau.

Règlements : suivi manuel dans `details["reglements"]` de la demande (lien envoyé → payé avec la référence du
fournisseur → remboursé, ou annulé), journalisé. Ils suivent la durée de la file ; les pièces comptables restent chez
le fournisseur de paiement et dans la comptabilité (durées légales propres).

## Durées de conservation (validées par le propriétaire le 07/12/2026)

Comptées depuis le dernier traitement de la demande (`maj_le`), purge automatique existante. Une durée vaut pour
toute la file, demandes générales comprises.

| File | Durée validée | Repère |
|---|---|---|
| `candidature` (profils, fiches, CV) | 730 jours (2 ans) | CNIL, candidat non retenu : 2 ans après le dernier contact |
| `famille` (demandes, propositions, accord de prospection, règlements) | 730 jours (2 ans) | en deçà du repère CNIL prospect (3 ans) |

Réglage de l'instance, posé lors de la mise en service (décision de production du propriétaire) :
`PKP_ACCUEIL_CONSERVATION_JOURS='{"famille": 730, "candidature": 730}'`. Tant qu'il n'est pas posé, aucune file ne
collecte. Un professeur recruté ou une famille cliente relèvent ensuite des durées de leur compte, pas de ces files.

## Activation sur l'instance de production (#345)

`deploy/docker-compose.soutien.yml` complète `deploy/docker-compose.yml` (inchangé) : réglages du module, durées de
conservation obligatoires, volume persistant `candidatures` des CV partagé par l'API et la purge. À faire par le
propriétaire, sur le serveur, dans `deploy/` :

1. Sauvegarde habituelle (`sudo boussole-sauvegarde --sauvegarder --motif manuelle`).
2. Ajouter au `.env` :
   ```
   COMPOSE_FILE=docker-compose.yml:docker-compose.soutien.yml
   PKP_ACCUEIL_CONSERVATION_JOURS='{"famille": 730, "candidature": 730}'
   BOUSSOLE_SOUTIEN_ACTIF=true
   BOUSSOLE_SOUTIEN_RESPONSABLE_TRAITEMENT=<nom du responsable du traitement>
   BOUSSOLE_SOUTIEN_CONTACT_DONNEES=<e-mail de contact pour les données>
   ```
   Ces deux valeurs sont fixées et validées par l'administrateur (décision du propriétaire du 08/12/2026) : le nom
   ou la dénomination de Boussole et une adresse e-mail réellement relevée, affichés tels quels sur « Vos données » et
   avant chaque envoi. Tant qu'elles manquent, les formulaires restent fermés.
3. Mettre à jour le code (`develop` contenant #345) puis `sudo docker compose up -d --build`.
4. Contrôle : `curl -s https://<domaine>/api/soutien/etat` répond `"formulaires": {"famille": true, "professeur": true}`
   et `"information"` avec le responsable et le contact ; page publique : `https://<domaine>/soutien`.

Retour arrière : `BOUSSOLE_SOUTIEN_ACTIF=false` puis `sudo docker compose up -d` (formulaires fermés, données
conservées et purgées à échéance) ; ou retirer la ligne `COMPOSE_FILE` (module débranché ; le volume `candidatures`
reste, à effacer à la main si plus aucune demande n'existe). Offres, formules et paiements réels restent fermés tant
que leurs réglages ne sont pas posés. Les CV ne sont **pas** dans la sauvegarde nocturne : décision du propriétaire du 08/12/2026 (un CV perdu
après une restauration se redemande ; aucune suppression n'est à rejouer).
Le déploiement DEV (`boussole-dev-sync`, `docker-compose.dev.yml`) n'est pas couvert.

## Activation sur l'instance DEV (#350)

DEV (`boussole-dev`) est déployée par `boussole-dev-sync` avec `/etc/boussole-dev-sync/docker-compose.dev.yml` ; la
procédure de production ci-dessus ne s'y applique pas. Le Compose DEV lit, s'il existe, le fichier facultatif
`/etc/boussole-dev-sync/extensions.env` (API et purge) ; les CV vont dans le volume existant `fichiers`. La synchro
ne redéploie qu'une **nouvelle** version publiée : poser la configuration avant la fusion de #350, qui en publie une.

1. `docker compose version` : 2.24 ou plus (fichier facultatif `required: false`).
2. Installer le Compose DEV de #350 :
   `cd ~/boussole-maitrise-plus && git fetch origin exploit/issue-350-dev-extensions && git show FETCH_HEAD:deploy/docker-compose.dev.yml | sudo tee /etc/boussole-dev-sync/docker-compose.dev.yml >/dev/null`
3. Créer `/etc/boussole-dev-sync/extensions.env` (`sudo nano`, puis `sudo chmod 600`), sans guillemets :
   ```
   PKP_EXTENSIONS=["app.soutien"]
   PKP_ACCUEIL_CONSERVATION_JOURS={"famille": 730, "candidature": 730}
   BOUSSOLE_SOUTIEN_ACTIF=true
   BOUSSOLE_SOUTIEN_RESPONSABLE_TRAITEMENT=<nom du responsable du traitement>
   BOUSSOLE_SOUTIEN_CONTACT_DONNEES=<e-mail de contact pour les données>
   ```
4. Fusionner #350 ; la version publiée est appliquée par le timer (5 min) ou par `sudo boussole-dev-sync --appliquer`.
5. Contrôle : `curl -s http://127.0.0.1:8080/api/soutien/etat` ; page `/soutien` par le tunnel IAP.

Retour arrière : `BOUSSOLE_SOUTIEN_ACTIF=false` (ou supprimer `extensions.env`), effectif au déploiement suivant.
