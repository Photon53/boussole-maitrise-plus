#!/usr/bin/env bash
# Banc de test de deploy/vm/boussole-dev-sync (ticket #65, PR 3b), sans VM, sans Docker, sans accès GCP.
# Faux docker (faux_docker.py) et faux services HTTP (faux_services.py : GCS, métadonnées, application).
# Usage : bash deploy/vm/tests/test-boussole-dev-sync.sh   (BANC_PARALLELE=<n> : blocs simultanés, 1 = séquentiel)
# Blocs parallèles (#309) : chaque bloc « if bloc_suivant; then … fi » part d'un environnement neuf (initialiser) et
# s'exécute dans son propre processus (BANC_BLOC=<n>) ; un bloc ne doit dépendre que des définitions de l'en-tête.
# shellcheck disable=SC2154  # SHA_*, API_*, WEB_* sont créées par publier() (eval)
set -Euo pipefail

ICI="$(cd "$(dirname "$0")" && pwd)"
SYNC="$ICI/../boussole-dev-sync"
COMPOSE_SOURCE="$ICI/../../docker-compose.dev.yml"
T="$(mktemp -d)"
SERVEUR=""
trap '[[ -n "$SERVEUR" ]] && kill "$SERVEUR" 2>/dev/null; rm -rf "$T"' EXIT
REGISTRY="europe-west9-docker.pkg.dev/mer-boussole-dev/boussole-dev"
reussis=0; echecs=0; CODE=0

sha_de()    { printf '%s' "$1" | sha1sum | cut -c1-40; }
digest_de() { printf '%s' "$1" | sha256sum | cut -c1-64; }
etat_py()   { python3 - "$E/docker.json" "$@" <<'PY'
import json, sys
f = sys.argv[1]; e = json.load(open(f))
for instr in sys.argv[2:]:
    exec(instr)
json.dump(e, open(f, "w"), indent=1)
PY
}
lire_py()   { python3 -c 'import json,sys; e=json.load(open(sys.argv[1])); print(eval(sys.argv[2]))' "$E/docker.json" "$1"; }
jv()        { python3 -c 'import json,sys
try: print(json.load(open(sys.argv[1]))[sys.argv[2]])
except Exception: print("")' "$1" "$2"; }

initialiser() {   # environnement neuf : déploiement manuel en service (révision 0031), bucket vide
  [[ -n "$SERVEUR" ]] && kill "$SERVEUR" 2>/dev/null; SERVEUR=""
  [[ -f "$T/env/requetes.log" ]] && cat "$T/env/requetes.log" >> "$T/toutes-requetes.log"   # gardées pour le contrôle final
  E="$T/env"; rm -rf "$E"; mkdir -p "$E"/{etat,gcs,depot,deploy,compose}
  printf 'BUCKET=mer-boussole-dev-deploiement\nREGISTRY=%s\n' "$REGISTRY" > "$E/config"
  printf 'PKP_DOMAINE=:80\nPKP_SECRET_KEY=secret-de-test-ne-doit-pas-fuiter\nPKP_DB_MOT_DE_PASSE=mdp-de-test\n' > "$E/deploy/.env"
  cp "$COMPOSE_SOURCE" "$E/compose/docker-compose.dev.yml"
  echo "# compose manuel (simulé)" > "$E/deploy/docker-compose.dev-iap.yml"
  # Historique du dépôt de la VM : A en place à la construction des images (10/11 20:52), puis B (mise à jour
  # du code le 12/11, sans reconstruction). La provenance adoptée doit être A, pas le HEAD actuel B.
  git -C "$E/depot" init -q
  GIT_COMMITTER_DATE="2026-11-10T18:00:00Z" GIT_AUTHOR_DATE="2026-11-10T18:00:00Z" \
    git -C "$E/depot" -c user.email=t@example.invalid -c user.name=t commit -q --allow-empty -m "A : construit"
  COMMIT_A="$(git -C "$E/depot" rev-parse HEAD)"
  GIT_COMMITTER_DATE="2026-11-12T10:00:00Z" GIT_AUTHOR_DATE="2026-11-12T10:00:00Z" \
    git -C "$E/depot" -c user.email=t@example.invalid -c user.name=t commit -q --allow-empty -m "B : mis à jour"
  COMMIT_B="$(git -C "$E/depot" rev-parse HEAD)"
  cat > "$E/docker.json" <<EOF
{"images": {
  "img-manuel-api": {"tags": ["pkp-api:latest"], "digests": [], "cree": "2026-11-10T20:52:11.123456789Z", "meta": {"head": "0031", "revisions": ["0030", "0031"]}},
  "img-manuel-web": {"tags": ["boussole-web"], "digests": [], "meta": {}},
  "img-postgres": {"tags": ["postgres:16-alpine"], "digests": [], "meta": {}}},
 "registre": {},
 "conteneurs": {
  "db":    {"id": "m-db", "image": "img-postgres", "running": true, "compose": "$E/deploy/docker-compose.dev-iap.yml", "config_image": "postgres:16-alpine"},
  "api":   {"id": "m-api", "image": "img-manuel-api", "running": true, "compose": "$E/deploy/docker-compose.dev-iap.yml", "config_image": "pkp-api:latest"},
  "purge": {"id": "m-purge", "image": "img-manuel-api", "running": true, "compose": "$E/deploy/docker-compose.dev-iap.yml", "config_image": "pkp-api:latest"},
  "web":   {"id": "m-web", "image": "img-manuel-web", "running": true, "compose": "$E/deploy/docker-compose.dev-iap.yml", "config_image": "boussole-web"}},
 "db": {"revision": "0031", "empreinte": "E0"},
 "appels": []}
EOF
  printf '#!/bin/sh\nexec python3 -S %q "$@"\n' "$ICI/faux_docker.py" > "$E/docker"; chmod +x "$E/docker"
  : > "$E/requetes.log"
  python3 "$ICI/faux_services.py" "$E/port" "$E/gcs" "$E/requetes.log" "$E/docker.json" & SERVEUR=$!
  for _ in $(seq 50); do [[ -s "$E/port" ]] && break; sleep 0.1; done
  PORT="$(cat "$E/port")"
}

publier() {   # publier <nom> <meta JSON de l'image API> [sha imposé] : manifeste releases/<sha>.json, images au registre
  local nom="$1" metajson="$2" sha api web head transfo
  sha="${3:-$(sha_de "$nom")}"; api="$REGISTRY/api@sha256:$(digest_de "$nom-api")"; web="$REGISTRY/web@sha256:$(digest_de "$nom-web")"
  head="$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["head"])' "$metajson")"
  transfo="$(python3 -c 'import json,sys; print(json.dumps(json.loads(sys.argv[1]).get("transformations", [])))' "$metajson")"
  etat_py "e['registre']['$api'] = json.loads('''$metajson''')" "e['registre']['$web'] = {}"
  mkdir -p "$E/gcs/releases"
  cat > "$E/gcs/releases/$sha.json" <<EOF
{"schema": 1, "sha": "$sha", "images": {"api": "$api", "web": "$web"}, "purge": "api",
 "migration": {"alembic_head_attendue": "$head"},
 "donnees": {"contenu_tree": "contenu-$nom", "referentiels_tree": "ref", "transformations_declarees": $transfo}}
EOF
  eval "SHA_${nom}=$sha API_${nom}=$api WEB_${nom}=$web"
}
pointer() { local v="SHA_$1"; printf '{"schema": 1, "sha": "%s"}\n' "${!v}" > "$E/gcs/releases/desired.json"; }

sync() {   # sync <args…> : sortie dans $T/sortie, code dans $CODE
  CODE=0
  env -i PATH="$PATH" HOME="$T" BOUSSOLE_SYNC_TEST=1 CONFIG="$E/config" ETAT="$E/etat" JOURNAL="$E/journal.log" \
    VERROU="$E/verrou" COMPOSE_DEV="$E/compose/docker-compose.dev.yml" ENV_FILE="$E/deploy/.env" DEPOT="$E/depot" \
    GCS_API="http://127.0.0.1:$PORT" METADATA_URL="http://127.0.0.1:$PORT" APP_URL="http://127.0.0.1:$PORT" \
    DOCKER="$E/docker" DELAI_SANTE=3 PAUSE_SANTE=0.2 FAUX_DOCKER_ETAT="$E/docker.json" \
    setsid -w bash "$SYNC" "$@" > "$T/sortie" 2>&1 || CODE=$?   # groupe de processus propre (interruptions)
}
marquer() { MARQUE="$(lire_py 'len(e["appels"])')"; }
# « appels_depuis | grep -q … » : grep s'arrête à la première ligne trouvée ; sans le except, Python mourait de SIGPIPE
# et pipefail rendait la condition fausse au hasard de l'ordonnancement (instabilité révélée par les blocs parallèles, #309).
appels_depuis() { python3 -c 'import json,sys
try: print("\n".join(json.load(open(sys.argv[1]))["appels"][int(sys.argv[2]):]))
except BrokenPipeError: pass' "$E/docker.json" "$MARQUE" 2>/dev/null; }

ok()   { echo "OK    $1"; reussis=$((reussis + 1)); }
ko()   { echo "ECHEC $1"; sed 's/^/      | /' "$T/sortie" | tail -15; echecs=$((echecs + 1)); }
verif() {   # verif <libellé> <code attendu> [motif attendu dans la sortie] [condition shell supplémentaire]
  local lib="$1" code="$2" motif="${3:-}" cond="${4:-true}"
  if [[ "$CODE" == "$code" ]] && { [[ -z "$motif" ]] || grep -qF -- "$motif" "$T/sortie"; } && eval "$cond"; then ok "$lib"
  else ko "$lib (code $CODE, attendu $code ; motif « $motif » ; condition « $cond »)"; fi
}

META_0031='{"head": "0031", "revisions": ["0030", "0031"]}'

# Définitions partagées par plusieurs blocs (remontées ici pour que chaque bloc s'exécute seul, #309).
inchanges() { [[ "$(lire_py "e[\"db\"][\"revision\"]")" == 0031 && "$(lire_py "e[\"db\"][\"empreinte\"]")" == E0 ]]; }
arretes()   { [[ "$(lire_py "[e[\"conteneurs\"][s][\"running\"] for s in (\"api\",\"purge\",\"web\")]")" == "[False, False, False]" ]]; }
preparer_v1() { initialiser; publier v1 "$META_0031"; pointer v1; sync --adopter; sync --appliquer; }

# Sortie de la migration en échec : 50 lignes de trace puis l'erreur PostgreSQL, avec l'URL de la base (mot de passe)
# et la clé de l'application. Les 40 dernières lignes sont journalisées, la sortie complète est conservée, masquée.
META_M1="$(python3 -c 'import json; print(json.dumps({"head": "0031", "revisions": ["0030", "0031"], "migration_ko": True,
  "message_ko": [f"trace {i:03d}" for i in range(1, 51)] + [
    "sqlalchemy.exc.IntegrityError: (psycopg.errors.UniqueViolation) duplicate key value violates unique constraint uq_test_0039",
    "DETAIL:  Key (identifiant)=(Test1) already exists.",
    "connexion : postgresql+psycopg://pkp:mdp-de-test@db:5432/pkp ; PKP_SECRET_KEY=secret-de-test-ne-doit-pas-fuiter ; password=mdp-de-test"]}))')"

# --- Pilote : un processus par bloc, BANC_PARALLELE à la fois, puis contrôles globaux sur tous les blocs (#309) ---------
BLOC=0
bloc_suivant() { BLOC=$((BLOC + 1)); [[ "$BLOC" == "${BANC_BLOC:-}" ]]; }
if [[ -z "${BANC_BLOC:-}" ]]; then
  R="$T/blocs"; mkdir -p "$R"; : > "$T/sortie"
  nb="$(grep -c '^if bloc_suivant; then$' "$0")"
  par="${BANC_PARALLELE:-$(nproc 2>/dev/null || echo 2)}"
  for k in $(seq "$nb"); do
    while (( $(jobs -rp | wc -l) >= par )); do wait -n || true; done
    BANC_BLOC="$k" BANC_RESULTATS="$R/$k" bash "$0" > "$R/$k.sortie" 2>&1 &
  done
  wait
  for k in $(seq "$nb"); do
    cat "$R/$k.sortie"
    if [[ -s "$R/$k/compte" ]]; then
      read -r r e < "$R/$k/compte"; reussis=$((reussis + r)); echecs=$((echecs + e))
    else
      echo "ECHEC bloc $k interrompu sans bilan"; echecs=$((echecs + 1))
    fi
    cat "$R/$k/requetes.log" >> "$T/toutes-requetes.log" 2>/dev/null || true
  done
  CODE=0; verif "Tous scénarios : aucune requête de liste du bucket" 0 "" \
    '[[ -s "$T/toutes-requetes.log" ]] && ! grep -qE "^GET /storage/v1/b/[^/]+/o(\?| )" "$T/toutes-requetes.log"'
  CODE=0; verif "Tous scénarios : toutes les requêtes GCS portent le jeton" 0 "" \
    '! grep -E "^(GET|POST) /(upload/)?storage" "$T/toutes-requetes.log" | grep -q "auth=non"'
  # Journaux et état final de tous les blocs, dossiers de travail compris (purgés depuis #312) ; jeton en clair ou
  # sous la forme base64 des identifiants du registre ; aucun config.json du registre laissé.
  B64="$(printf 'oauth2accesstoken:faux-jeton-de-test' | base64)"
  CODE=0; verif "Ni jeton ni secret dans les journaux ni dans l'état (tous blocs)" 0 "" \
    '[[ -n "$(ls "$R"/*/journal.log 2>/dev/null)" ]] && ! grep -rqE "faux-jeton|$B64|secret-de-test|mdp-de-test" "$R"/*/journal.log "$R"/*/etat && ! ls "$R"/*/etat/docker/config.json >/dev/null 2>&1'
  if [[ $EUID -ne 0 ]]; then
    CODE=0; env -i PATH="$PATH" bash "$SYNC" --etat > "$T/sortie" 2>&1 || CODE=$?
    verif "Hors banc de test : exécution refusée sans root" 3 "À lancer en root"
  else
    echo "(test « refus sans root » ignoré : banc lancé en root)"
  fi
  echo
  echo "$reussis réussi(s), $echecs échec(s)"
  [[ $echecs -eq 0 ]]; exit
fi

# ===================================================================================================================
if bloc_suivant; then
echo "== Reprise du déploiement manuel, simulation, premier déploiement"
initialiser
publier v1 "$META_0031"; pointer v1

sync --appliquer
verif "--appliquer refusé sans adoption préalable" 3 "lancer d'abord --adopter"

marquer; sync --adopter
verif "--adopter : déploiement manuel repris" 0 "Aucun conteneur modifié" \
  '[[ "$(jv "$E/etat/active.json" source)" == manuel && "$(jv "$E/etat/active.json" alembic)" == 0031 ]]'
verif "--adopter : aucun conteneur arrêté ni recréé" 0 "" '! appels_depuis | grep -qE "^(stop|compose)"'
verif "--adopter : images manuelles protégées par un tag" 0 "" '[[ "$(lire_py "len(e[\"images\"][\"img-manuel-api\"][\"tags\"])")" == 2 ]]'
verif "--adopter : aucun secret dans l'état" 0 "" '! grep -rqE "secret-de-test|mdp-de-test" "$E/etat"'
sync --adopter
verif "--adopter refusé une seconde fois" 3 "adoption inutile"

marquer; sync --simulation
verif "--simulation : décrit le déploiement" 0 "Simulation terminée : aucun service arrêté"
verif "--simulation : aucun arrêt, aucun démarrage, aucune migration" 0 "" \
  '! appels_depuis | grep -qE "^stop|compose .* up |alembic upgrade|importer$"'
verif "--simulation : version active inchangée" 0 "" '[[ "$(jv "$E/etat/active.json" source)" == manuel && ! -f "$E/etat/rejetee.json" ]]'

marquer; sync --appliquer
verif "--appliquer : v1 déployée et contrôlée" 0 "ACTIVE" \
  '[[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v1" && "$(jv "$E/etat/precedente.json" source)" == manuel ]]'
verif "v1 : api et purge sur le digest du manifeste" 0 "" \
  '[[ "$(lire_py "e[\"images\"][e[\"conteneurs\"][\"api\"][\"image\"]][\"digests\"][0]")" == "$API_v1" && "$(lire_py "e[\"conteneurs\"][\"purge\"][\"image\"] == e[\"conteneurs\"][\"api\"][\"image\"]")" == True ]]'
verif "v1 : sauvegarde copiée hors VM (db, fichiers, meta)" 0 "Sauvegarde vérifiée" \
  '[[ $(find "$E/gcs/backups" -type f | wc -l) -eq 3 ]]'
verif "v1 : maintenance avant sauvegarde, sauvegarde avant migration" 0 "" \
  'appels_depuis | grep -nE "^stop|pg_dump|alembic upgrade" | awk -F: "{print \$2}" | tr "\n" " " | grep -qE "^stop .*stop .*stop .*exec .*pg_dump.* compose .*alembic upgrade"'

# Noms et métadonnées des sauvegardes : visibles par tf-plan (exception D5) ; aucun identifiant personnel.
CODE=0; verif "Sauvegardes : noms limités à horodatage et SHA (aucun identifiant personnel)" 0 "" \
  '[[ -z "$(cd "$E/gcs" && find backups -type f | grep -vE "^backups/[0-9]{8}T[0-9]{6}Z-[0-9a-f]{12}/(db\.dump|fichiers\.tar\.gz|meta\.json)$")" ]]'
CODE=0; verif "Sauvegardes : envoi sans métadonnée personnalisée, paramètres limités à name/uploadType/ifGenerationMatch" 0 "" \
  '! grep -E "^POST /upload/.*backups" "$E/requetes.log" | grep -vE "metadonnees_perso=aucune" | grep -q . && ! grep -E "^POST /upload/.*backups" "$E/requetes.log" | grep -oE "[?&][a-zA-Z]+=" | sort -u | grep -vqE "^[?&](uploadType|ifGenerationMatch|name)=$"'
CODE=0; verif "Sauvegardes : meta.json limité aux champs techniques prévus" 0 "" \
  'python3 -c "import json,sys,glob; m=json.load(open(glob.glob(sys.argv[1]+\"/backups/*/meta.json\")[0])); sys.exit(0 if set(m)=={\"nom\",\"sha_cible\",\"revision_alembic\",\"empreinte_contenu\",\"cree_le\",\"fichiers\"} and set(m[\"fichiers\"])=={\"db.dump\",\"fichiers.tar.gz\"} else 1)" "$E/gcs"'

marquer; sync --appliquer
verif "Version déjà active : rien à faire" 0 "déjà active" '! appels_depuis | grep -qE "^(stop|pull)"'

exec 8>"$E/verrou"; flock 8
marquer; sync --appliquer
verif "Verrou : une seconde synchronisation ne s'exécute pas" 0 "déjà en cours" '[[ -z "$(appels_depuis)" ]]'
flock -u 8; exec 8>&-

marquer; sync --restaurer-isole derniere
verif "Restauration isolée de la dernière sauvegarde : conforme" 0 "Restauration isolée de" \
  'grep -q "Empreinte du contenu importé : identique" "$T/sortie" && [[ "$(lire_py "len(e.get(\"restaurations\", {})) + len(e.get(\"volumes_temporaires\", []))")" == 0 ]]'
verif "Restauration isolée : base et services actifs non touchés" 0 "" \
  '! appels_depuis | grep -qE "^(stop|compose)|exec -i m-db|volume rm boussole_(db|fichiers)"'
nom_sauvegarde="$(jv "$E/etat/active.json" sauvegarde)"
printf 'X' >> "$E/gcs/backups/$nom_sauvegarde/db.dump"
marquer; sync --restaurer-isole "$nom_sauvegarde"
verif "Sauvegarde altérée : restauration refusée avant toute création" 3 "non conformes" '! appels_depuis | grep -qE "^(volume|run)"'

# ===================================================================================================================
echo "== Version cassée compatible : retour automatique, puis pas de nouvel essai"
publier v2 '{"head": "0031", "revisions": ["0030", "0031"], "cassee": true}'; pointer v2
sync --appliquer
verif "v2 cassée : retour automatique à v1" 1 "Version précédente" \
  '[[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v1" && "$(jv "$E/etat/rejetee.json" sha)" == "$SHA_v2" ]]'
verif "v2 cassée : v1 de nouveau en service" 1 "" \
  '[[ "$(lire_py "e[\"images\"][e[\"conteneurs\"][\"api\"][\"image\"]][\"digests\"][0]")" == "$API_v1" ]] && curl -fsS "http://127.0.0.1:$PORT/api/health" | grep -q ok'
marquer; sync --appliquer
verif "v2 rejetée : ignorée au passage suivant" 0 "rejetée précédemment" '! appels_depuis | grep -qE "^(stop|pull)"'

# ===================================================================================================================
echo "== Échec de la sauvegarde : aucune migration"
publier v3 '{"head": "0032", "revisions": ["0030", "0031", "0032"]}'; pointer v3
etat_py "e['dump_ko'] = True"
marquer; sync --appliquer
verif "Sauvegarde impossible : pas de migration, v1 redémarrée" 1 "aucune migration" \
  '[[ "$(lire_py "e[\"db\"][\"revision\"]")" == 0031 && "$(jv "$E/etat/active.json" sha)" == "$SHA_v1" ]] && ! appels_depuis | grep -q "alembic upgrade"'
etat_py "e['dump_ko'] = False"

# ===================================================================================================================
echo "== Migration réussie puis version cassée : retour interdit, intervention requise"
publier v4 '{"head": "0032", "revisions": ["0030", "0031", "0032"], "cassee": true}'; pointer v4
sync --appliquer
verif "v4 : révision changée, retour automatique interdit" 2 "Retour automatique INTERDIT" \
  '[[ -f "$E/etat/intervention-requise.json" && "$(jv "$E/etat/intervention-requise.json" revision_apres)" == 0032 ]]'
verif "v4 : services applicatifs et purge arrêtés" 2 "" \
  '[[ "$(lire_py "[e[\"conteneurs\"][s][\"running\"] for s in (\"api\",\"purge\",\"web\")]")" == "[False, False, False]" ]]'
marquer; sync --appliquer
verif "Intervention requise : aucune action automatique ensuite" 2 "Intervention requise" '[[ -z "$(appels_depuis | grep -vE "^(ps|inspect)")" ]]'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Import qui modifie les données puis version cassée : retour interdit"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v5 '{"head": "0031", "revisions": ["0030", "0031"], "cassee": true, "import_modifie": "E5"}'; pointer v5
sync --appliquer
verif "v5 : données importées modifiées, retour interdit" 2 "données importées modifiées" '[[ -f "$E/etat/intervention-requise.json" ]]'

fi
if bloc_suivant; then
echo "== Transformation déclarée puis version cassée : retour interdit"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v6 '{"head": "0031", "revisions": ["0030", "0031"], "cassee": true, "transformations": ["recalcul des scores"]}'; pointer v6
sync --appliquer
verif "v6 : transformation déclarée, retour interdit" 2 "transformations déclarées : 1" '[[ -f "$E/etat/intervention-requise.json" ]]'

fi
if bloc_suivant; then
echo "== Échec de migration avec révision intermédiaire : retour interdit"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v7 '{"head": "0033", "revisions": ["0030", "0031", "0032", "0033"], "migration_ko": true, "rev_partielle": "0032"}'; pointer v7
sync --appliquer
verif "v7 : migration partielle, intervention requise" 2 "migration Alembic en échec" '[[ "$(jv "$E/etat/intervention-requise.json" revision_apres)" == 0032 ]]'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Version incompatible avec la base : refusée sans interruption"
initialiser
publier v1 "$META_0031"; publier v8 '{"head": "0032", "revisions": ["0030", "0031", "0032"]}'; pointer v8
sync --adopter; sync --appliquer
verif "v8 déployée (migration 0031 -> 0032)" 0 "ACTIVE" '[[ "$(lire_py "e[\"db\"][\"revision\"]")" == 0032 ]]'
marquer; sync --version "$SHA_v1"
verif "--version v1 refusée : base en 0032 inconnue de v1" 1 "incompatible avec la base" '! appels_depuis | grep -q "^stop" && [[ ! -f "$E/etat/figee" ]]'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Retour figé, maintien par le timer, reprise du suivi"
initialiser
publier v1 "$META_0031"; publier v9 '{"head": "0031", "revisions": ["0030", "0031"], "import_modifie": "E9"}'; pointer v1
sync --adopter; sync --appliquer; pointer v9; sync --appliquer
verif "v9 déployée après v1" 0 "ACTIVE" '[[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v9" ]]'
marquer; sync --version "$SHA_v1"
verif "--version v1 : déployée et figée, sans rejouer l'import" 0 "VM figée" \
  '[[ "$(cat "$E/etat/figee")" == "$SHA_v1" && "$(jv "$E/etat/active.json" sha)" == "$SHA_v1" ]] && ! appels_depuis | grep -qE "app.contenu importer$"'
verif "--version v1 : contenu de la base conservé" 0 "" '[[ "$(lire_py "e[\"db\"][\"empreinte\"]")" == E9 ]]'
marquer; sync --appliquer
verif "Timer : version figée maintenue malgré la version publiée v9" 0 "déjà active" '! appels_depuis | grep -qE "^(stop|pull)"'
sync --suivre; sync --appliquer
verif "--suivre puis --appliquer : retour à la version publiée v9" 0 "ACTIVE" '[[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v9" && ! -f "$E/etat/figee" ]]'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Retour au déploiement manuel"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
sync --retour-manuel
verif "--retour-manuel : images manuelles rétablies et figées" 0 "Déploiement manuel rétabli" \
  '[[ "$(jv "$E/etat/active.json" source)" == manuel && "$(cat "$E/etat/figee")" == manuel && "$(lire_py "e[\"conteneurs\"][\"api\"][\"image\"]")" == img-manuel-api ]]'
marquer; sync --appliquer
verif "Retour manuel figé : le timer ne redéploie pas" 0 "Retour manuel figé" '! appels_depuis | grep -qE "^(stop|pull)"'
fi
if bloc_suivant; then
initialiser
publier v8 '{"head": "0032", "revisions": ["0030", "0031", "0032"]}'; pointer v8
sync --adopter; sync --appliquer; sync --retour-manuel
verif "--retour-manuel refusé si la révision a changé" 3 "retour impossible sans restauration"

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Revue 1 — provenance de l'adoption"
initialiser
sync --adopter
verif "Provenance : commit en place à la construction des images (A), pas le HEAD actuel (B)" 0 "construites le" \
  '[[ "$(jv "$E/etat/active.json" sha)" == "$COMMIT_A" && "$(jv "$E/etat/active.json" commit_depot_actuel)" == "$COMMIT_B" ]]'
fi
if bloc_suivant; then
initialiser
sync --adopter "$COMMIT_B"
verif "Provenance : commit déclaré (B) contredit par le reflog (A) : adoption refusée" 3 "Provenance incohérente" '[[ ! -f "$E/etat/active.json" ]]'
sync --adopter "$COMMIT_A"
verif "Provenance : commit déclaré confirmé par le reflog : adoption acceptée" 0 "Aucun conteneur modifié"
publier vA "$META_0031" "$COMMIT_A"; pointer vA
sync --appliquer
verif "Version publiée de même SHA que le déploiement manuel : déployée quand même (images différentes)" 0 "ACTIVE" \
  '[[ "$(jv "$E/etat/active.json" source)" == synchro && "$(lire_py "e[\"images\"][e[\"conteneurs\"][\"api\"][\"image\"]][\"digests\"][0]")" == "$API_vA" ]]'
fi
if bloc_suivant; then
initialiser
etat_py "e['conteneurs']['purge']['image'] = 'img-postgres'"
sync --adopter
verif "Adoption refusée si api et purge n'ont pas la même image" 3 "même image"

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Revue 3 — aucune écriture pendant les contrôles"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter
marquer; sync --appliquer
ordre() { appels_depuis | grep -nE "up -d --no-deps api$|run -d --rm --name boussole-controle-web|up -d --no-deps web purge$" | cut -d: -f1 | tr '\n' ' '; }
verif "Ordre : API seule, puis front de contrôle sans port, puis seulement web publié et purge" 0 "Contrôles avant ouverture réussis" \
  '[[ "$(appels_depuis | grep -E "up -d --no-deps api$|run -d --rm --name boussole-controle-web|up -d --no-deps web purge$" | sed -E "s/.*(api|controle-web|web purge).*/\1/" | tr "\n" " ")" == "api controle-web web purge " ]]'
verif "Front de contrôle supprimé après les contrôles" 0 "" '[[ "$(lire_py "len(e.get(\"controles\", {}))")" == 0 ]]'
publier v2 '{"head": "0031", "revisions": ["0030", "0031"], "cassee": true}'; pointer v2
marquer; sync --appliquer
verif "Version cassée : ni purge ni web publié démarrés avec la version candidate" 1 "contrôles avant ouverture en échec" \
  '! appels_depuis | grep -q "images-candidat.env .*up -d --no-deps web purge"'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Revue 2 — conditions du retour automatique"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
python3 - "$E/etat/active.json" <<'PY'
import json, sys
f = sys.argv[1]; d = json.load(open(f)); d["alembic"] = "0030"; json.dump(d, open(f, "w"))
PY
publier v2 '{"head": "0031", "revisions": ["0030", "0031"], "cassee": true}'; pointer v2
sync --appliquer
verif "Retour interdit si la version précédente n'attend pas la révision réelle" 2 "attend la révision 0030" '[[ -f "$E/etat/intervention-requise.json" ]]'

fi
if bloc_suivant; then
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v3 '{"head": "0031", "revisions": ["0030", "0031"], "echec_publie": true}'; pointer v3
marquer; sync --appliquer
verif "Échec après l'ouverture : retour interdit (écritures possibles), services arrêtés" 2 "après l'ouverture du service" \
  '[[ "$(lire_py "[e[\"conteneurs\"][s][\"running\"] for s in (\"api\",\"purge\",\"web\")]")" == "[False, False, False]" ]] && ! appels_depuis | grep -q "images-relance.env"'

fi
if bloc_suivant; then
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v4 '{"head": "0031", "revisions": ["0030", "0031"], "transformations": ["recalcul"]}'; pointer v4
etat_py "e['dump_ko'] = True"
sync --appliquer
verif "Transformation déclarée mais échec avant migration : retour permis" 1 "Version précédente" '[[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v1" ]]'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Revue 4 — retour manuel sans effets implicites"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
marquer; sync --retour-manuel
verif "Retour manuel : Compose DEV (Uvicorn seul), sans migration, sans import, sans tag" 0 "Déploiement manuel rétabli" \
  'appels_depuis | grep -q "docker-compose.dev.yml up -d --no-deps api$" && ! appels_depuis | grep -qE "^tag |dev-iap.yml|alembic upgrade|app.contenu importer"'
verif "Retour manuel : images adoptées (identifiants) en service, VM figée « manuel » et annoncée" 0 "figée « manuel »" \
  '[[ "$(lire_py "e[\"conteneurs\"][\"api\"][\"image\"]")" == img-manuel-api && "$(cat "$E/etat/figee")" == manuel ]]'
fi
if bloc_suivant; then
initialiser
publier v9 '{"head": "0031", "revisions": ["0030", "0031"], "import_modifie": "E9"}'; pointer v9
sync --adopter; sync --appliquer
marquer; sync --retour-manuel
verif "Retour manuel refusé si les données importées ont changé (aucun arrêt)" 3 "Données importées différentes" '! appels_depuis | grep -q "^stop"'
fi
if bloc_suivant; then
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
tag_api="$(jv "$E/etat/adoption/etat-manuel.json" image_locale_api)"   # le tag d'adoption est déplacé sur une autre image
etat_py "e['images']['img-manuel-api']['tags'].remove('$tag_api')" "e['images']['img-postgres']['tags'].append('$tag_api')"
marquer; sync --retour-manuel
verif "Retour manuel refusé si le tag d'adoption ne désigne plus l'image adoptée" 3 "ne désigne plus l'image adoptée" '! appels_depuis | grep -q "^stop"'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Revue 5 — reprise après interruption"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v5 '{"head": "0032", "revisions": ["0030", "0031", "0032"]}'; pointer v5
etat_py "e['tuer_si'] = 'app.contenu importer'"
sync --appliquer
verif "Interruption brutale pendant l'import (après migration 0032)" 137 "" '[[ -f "$E/etat/en-cours.json" && "$(jv "$E/etat/en-cours.json" etape)" == import ]]'
marquer; sync --appliquer
verif "Reprise : cycle interrompu détecté, révision changée : intervention, aucun nouveau déploiement" 2 "cycle interrompu à l'étape import" \
  '[[ -f "$E/etat/intervention-requise.json" && ! -f "$E/etat/en-cours.json" ]] && ! appels_depuis | grep -qE "^pull|alembic upgrade|images-relance.env"'

fi
if bloc_suivant; then
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v6 "$META_0031"; pointer v6
etat_py "e['dump_ko'] = True" "e['tuer_si'] = 'pg_dump'"
sync --appliquer
verif "Interruption brutale pendant la sauvegarde (avant toute migration)" 137 "" '[[ "$(jv "$E/etat/en-cours.json" etape)" == sauvegarde ]]'
etat_py "e['dump_ko'] = False"
sync --appliquer
verif "Reprise : interruption avant la migration, base et données inchangées : version précédente rétablie" 1 "Version précédente" \
  '[[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v1" && "$(jv "$E/etat/rejetee.json" sha)" == "$SHA_v6" && ! -f "$E/etat/en-cours.json" ]] && curl -fsS "http://127.0.0.1:$PORT/api/health" | grep -q ok'

fi
if bloc_suivant; then
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier v7 "$META_0031"; pointer v7
etat_py "e['tuer_si'] = 'pull -q'"
sync --appliquer
verif "Interruption pendant le préchargement : aucune maintenance commencée" 137 "" '[[ ! -f "$E/etat/en-cours.json" ]]'
sync --appliquer
verif "Reprise après interruption avant maintenance : déploiement normal" 0 "ACTIVE" '[[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v7" ]]'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Blocage migration/import : retour interdit même si révision et empreinte sont inchangées"
# Chaque cas : version de même révision (0031) dont l'import ne change rien ; l'échec ou l'interruption survient
# PENDANT la migration ou l'import. On vérifie que révision et empreinte sont restées identiques (la règle des
# phases, et elle seule, interdit le retour), qu'aucune relance de la version précédente n'a lieu, et que les
# services restent arrêtés.

preparer_v1
publier m1 "$META_M1"; pointer m1
marquer; sync --appliquer
verif "Échec PENDANT la migration (révision et empreinte inchangées) : retour interdit" 2 "pendant la phase « migration »" \
  'inchanges && arretes && [[ "$(jv "$E/etat/intervention-requise.json" etape)" == migration ]] && ! appels_depuis | grep -q images-relance.env'

CONSERVEE="$E/etat/intervention-migration.txt"
verif "Migration en échec : erreur réelle dans journald et dans le journal fichier" 2 "unique constraint uq_test_0039" \
  'grep -qF "uq_test_0039" "$E/journal.log" && grep -qF "  | DETAIL:  Key (identifiant)=(Test1) already exists." "$E/journal.log"'
verif "Migration en échec : seules les 40 dernières lignes sont journalisées" 2 "40 dernières lignes" \
  'grep -qF "| trace 014" "$E/journal.log" && ! grep -qF "| trace 013" "$E/journal.log"'
verif "Migration en échec : sortie complète conservée (600) et référencée dans intervention-requise.json" 2 "$CONSERVEE" \
  '[[ "$(jv "$E/etat/intervention-requise.json" sorties)" == "$CONSERVEE" && "$(stat -c %a "$CONSERVEE")" == 600 ]] && grep -qF "trace 001" "$CONSERVEE" && grep -qF "uq_test_0039" "$CONSERVEE"'
verif "Migration en échec : mot de passe de la base et clé masqués (fichier conservé, journaux)" 2 "pkp:***@db:5432/pkp" \
  'grep -qF "pkp:***@db:5432/pkp" "$CONSERVEE" && ! grep -qE "secret-de-test|mdp-de-test" "$CONSERVEE" "$E/journal.log" "$T/sortie" "$E/etat/intervention-requise.json"'
verif "Migration en échec : copie conservée après suppression du dossier de travail" 2 "" '! compgen -G "$E/etat/travail.*" >/dev/null'

fi
if bloc_suivant; then
preparer_v1
publier m2 '{"head": "0031", "revisions": ["0030", "0031"], "import_ko": true, "message_ko": "ERREUR import : chapitre « ch-inconnu » absent du référentiel"}'; pointer m2
marquer; sync --appliquer
verif "Échec PENDANT l'import (révision et empreinte inchangées) : retour interdit" 2 "pendant la phase « import »" \
  'inchanges && arretes && [[ "$(jv "$E/etat/intervention-requise.json" etape)" == import ]] && ! appels_depuis | grep -q images-relance.env'
verif "Import en échec : erreur réelle journalisée et conservée" 2 "ch-inconnu" \
  'grep -qF "ch-inconnu" "$E/journal.log" && grep -qF "ch-inconnu" "$E/etat/intervention-import.txt" && [[ "$(jv "$E/etat/intervention-requise.json" sorties)" == "$E/etat/intervention-import.txt" ]]'

fi
if bloc_suivant; then
preparer_v1
publier m3 "$META_0031"; pointer m3
etat_py "e['tuer_si'] = 'alembic upgrade'" "e['sortie_avant_arret'] = 'INFO  [alembic] Running upgrade 0031 -> 0039 (partiel) postgresql://pkp:mdp-de-test@db/pkp'"
sync --appliquer
verif "Interruption brutale PENDANT la migration" 137 "" '[[ "$(jv "$E/etat/en-cours.json" etape)" == migration ]]'
marquer; sync --appliquer
verif "Reprise après interruption pendant la migration (révision et empreinte inchangées) : retour interdit" 2 "pendant la phase « migration »" \
  'inchanges && arretes && [[ ! -f "$E/etat/en-cours.json" ]] && ! appels_depuis | grep -qE "images-relance.env|^pull|alembic upgrade"'
verif "Reprise après interruption : sortie partielle de la migration conservée, masquée et référencée" 2 "Running upgrade 0031 -> 0039" \
  'grep -qF "pkp:***@db/pkp" "$E/etat/intervention-migration.txt" && ! grep -qF mdp-de-test "$E/etat/intervention-migration.txt" "$E/journal.log" && [[ "$(jv "$E/etat/intervention-requise.json" sorties)" == "$E/etat/intervention-migration.txt" ]]'

fi
if bloc_suivant; then
preparer_v1
publier m4 "$META_0031"; pointer m4
etat_py "e['tuer_si'] = 'app.contenu importer'"
sync --appliquer
verif "Interruption brutale PENDANT l'import" 137 "" '[[ "$(jv "$E/etat/en-cours.json" etape)" == import ]]'
marquer; sync --appliquer
verif "Reprise après interruption pendant l'import (révision et empreinte inchangées) : retour interdit" 2 "pendant la phase « import »" \
  'inchanges && arretes && [[ ! -f "$E/etat/en-cours.json" ]] && ! appels_depuis | grep -qE "images-relance.env|^pull|app.contenu importer"'

fi
if bloc_suivant; then
preparer_v1
publier m5 "$META_0031"; pointer m5
etat_py "e['tuer_si'] = 'alembic upgrade'"
sync --appliquer; sync --appliquer
marquer; sync --appliquer
verif "Après ce blocage, aucune action automatique aux passages suivants" 2 "Intervention requise" '! appels_depuis | grep -qE "^(stop|pull)|compose"'

fi
if bloc_suivant; then
preparer_v1
publier m6 '{"head": "0031", "revisions": ["0030", "0031"], "cassee": true}'; pointer m6
sync --appliquer
verif "Témoin : migration et import TERMINÉS, échec aux contrôles : retour permis" 1 "Version précédente" 'inchanges'

fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Manifeste invalide, sécurité, journal"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter
python3 - "$E/gcs/releases/$SHA_v1.json" <<'PY'
import json, sys
m = json.load(open(sys.argv[1])); m["images"]["api"] = "docker.io/autre/api@sha256:" + "0" * 64
json.dump(m, open(sys.argv[1], "w"))
PY
marquer; sync --appliquer
verif "Image hors du registre DEV refusée avant tout arrêt" 1 "hors du registre DEV" '! appels_depuis | grep -qE "^(stop|pull)"'
fi

if bloc_suivant; then
# ===================================================================================================================
echo "== Jeton : nettoyage à la sortie normale (#312)"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier j1 "$META_0031"; pointer j1
marquer; sync --appliquer
verif "Sortie normale après téléchargement : ni dossier de travail ni identifiants du registre" 0 "ACTIVE" \
  'appels_depuis | grep -q "^login " && ! ls -d "$E/etat"/travail.* >/dev/null 2>&1 && [[ ! -e "$E/etat/docker/config.json" ]]'
fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Jeton : arrêt brutal (SIGKILL) pendant le téléchargement, puis lancement suivant (#312)"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier j2 "$META_0031"; pointer j2
etat_py "e['tuer_si'] = 'pull -q'"
sync --appliquer
RESIDU="$(ls -d "$E/etat"/travail.* 2>/dev/null | head -1)"
verif "SIGKILL : résidus présents (non interceptable), permissions restrictives" 137 "" \
  '[[ -n "$RESIDU" && "$(stat -c %a "$RESIDU")" == 700 && "$(stat -c %a "$RESIDU/entete")" == 600 && "$(stat -c %a "$E/etat")" == 700 ]] && [[ "$(stat -c %a "$E/etat/docker")" == 700 && "$(stat -c %a "$E/etat/docker/config.json")" == 600 ]]'
sync --appliquer
verif "Lancement suivant : jeton et identifiants du registre purgés, dossier de travail supprimé" 0 "Résidus d'un cycle interrompu purgés" \
  '[[ ! -e "$RESIDU" && ! -e "$E/etat/docker/config.json" ]] && ! ls -d "$E/etat"/travail.* >/dev/null 2>&1 && [[ "$(jv "$E/etat/active.json" sha)" == "$SHA_j2" ]]'
verif "Purge : ni jeton ni nom de dossier dans le journal" 0 "" \
  '! grep -qE "faux-jeton|$(printf "oauth2accesstoken:faux-jeton-de-test" | base64)|travail\." "$E/journal.log"'
fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Jeton : arrêt demandé (SIGTERM) pendant le téléchargement (#312)"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
publier j3 "$META_0031"; pointer j3
etat_py "e['tuer_si'] = 'pull -q'" "e['signal_tuer'] = 'TERM'"
sync --appliquer
verif "SIGTERM : sortie 143, dossier de travail et identifiants du registre supprimés à la sortie" 143 "" \
  '! ls -d "$E/etat"/travail.* >/dev/null 2>&1 && [[ ! -e "$E/etat/docker/config.json" ]] && [[ "$(jv "$E/etat/active.json" sha)" == "$SHA_v1" ]]'
fi
if bloc_suivant; then
# ===================================================================================================================
echo "== Jeton : la purge ne touche jamais le dossier d'un cycle concurrent (#312)"
initialiser
publier v1 "$META_0031"; pointer v1
sync --adopter; sync --appliquer
mkdir -m 700 "$E/etat/travail.concurrent"; printf 'Authorization: Bearer x\n' > "$E/etat/travail.concurrent/entete"
( exec 8>"$E/verrou"; flock 8; exec sleep 30 ) & TENEUR=$!   # un seul processus tient le verrou
for _ in $(seq 50); do flock -n "$E/verrou" true 2>/dev/null || break; sleep 0.1; done
sync --appliquer
verif "Verrou tenu par un autre cycle : rien purgé" 0 "déjà en cours" '[[ -f "$E/etat/travail.concurrent/entete" ]]'
kill "$TENEUR" 2>/dev/null; wait "$TENEUR" 2>/dev/null
sync --appliquer
verif "Verrou libéré : résidu du cycle concurrent arrêté purgé" 0 "Résidus d'un cycle interrompu purgés" '[[ ! -e "$E/etat/travail.concurrent" ]]'
fi

# --- Bilan du bloc, lu par le pilote : compte, requêtes GCS, journal et état du dernier environnement (#309) ----------
mkdir -p "$BANC_RESULTATS"
cat "$T/toutes-requetes.log" "$E/requetes.log" > "$BANC_RESULTATS/requetes.log" 2>/dev/null
cp "$E/journal.log" "$BANC_RESULTATS/" 2>/dev/null
cp -r "$E/etat" "$BANC_RESULTATS/etat" 2>/dev/null
echo "$reussis $echecs" > "$BANC_RESULTATS/compte"
