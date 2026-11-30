# RGPD-2 bis — brouillon de rédaction sur l'appareil

- Rubrique : prises-francais-26-11
- Rang : 60
- Date : 2026-11-27
- Décision confirmée : **Décision du propriétaire** (#231, réponse au point laissé le 27/11) : tant que la rédaction en ligne est fermée, l'élève peut préparer son brouillon dans l'atelier de rédaction ; il est gardé **sur l'appareil seulement** (stockage du navigateur, jamais envoyé au serveur), une clé par élève et par sujet, puis **effacé 10 jours après sa dernière modification** (ou plus tôt par l'élève, bouton « Effacer mon brouillon »). Durée **réglable** par `PKP_REDACTION_BROUILLON_JOURS` (10 par défaut, 0 désactive, 30 au plus). Les familles sont informées **une fois pour toutes par la charte d'utilisation** signée au début (#183), pas à chaque action. Pas de brouillon en simulation par un adulte ; plus de brouillon local quand la rédaction en ligne est ouverte (le brouillon de #179 est alors sur le serveur)
- Conséquence : `web/src/eleve/brouillonLocal.js`, `AtelierRedaction.jsx`, `app/config.py` ; à intégrer à la charte (#183)
- Source : #231, #183 (décision du propriétaire du 27/11/2026)
