# SEC-D5

- Rubrique : prises-securite-rgpd
- Rang : 70
- Date : 2026-11-15
- Décision : **Échecs de connexion élève limités par adresse** : 60 échecs par adresse et par 15 minutes, toutes routes de connexion élève confondues (carte d'enfant, identifiant, prénom + code classe, anglais), en plus des 300 tentatives par adresse et des 5 échecs par compte. Seuls les échecs comptent : une classe derrière une même adresse n'est pas gênée
- Conséquence : `limitation.echecs_eleve_par_ip`, réglage `PKP_CONNEXION_ELEVE_MAX_ECHECS_PAR_IP` ; surveillance globale des échecs et code à 7 caractères non retenus à ce stade (`docs/audit/rgpd-1-limitation-connexion.md`)
- Source : #87 (décision du propriétaire)
