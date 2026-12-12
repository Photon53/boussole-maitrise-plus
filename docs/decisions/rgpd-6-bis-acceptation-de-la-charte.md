# RGPD-6 bis — acceptation de la charte

- Rubrique : prises-securite-rgpd
- Rang : 48
- Date : 2026-12-12
- Décision : **Acceptation à la première connexion** (demande du propriétaire du 12/12/2026 ; modalités : arbitrage d'agent, révisable, #183) : chaque adulte (professeur, administrateur, parent) accepte la version en vigueur après son mot de passe provisoire, puis à chaque nouvelle version ; tant qu'il ne l'a pas fait, ses routes répondent 403 et la connexion d'administration est refusée. Le parent accepte pour lui et pour ses enfants, l'élève n'a rien à cocher (résumé élève sur la page publique). **Seules la dernière version acceptée et sa date** sont gardées, dans deux colonnes du compte, effacées avec lui (pas de table d'historique : minimisation). Textes publiés depuis `web/src/charte/` (une seule source), valeurs de l'éditeur par la configuration `PKP_CHARTE_*` (hors dépôt public). **Inactive par défaut** : sans `PKP_CHARTE_VERSION`, rien n'est demandé
- Conséquence : `app/charte.py`, routes `GET /charte`, `POST /enseignants/charte`, `POST /parents/charte`, migration `0054`, `web/src/Charte.jsx`, `web/src/ui/AcceptationCharte.jsx` ; option écartée : table d'historique des acceptations (plus de données, sans besoin identifié)
- Source : #183 (demande du propriétaire du 12/12/2026), RGPD-6
