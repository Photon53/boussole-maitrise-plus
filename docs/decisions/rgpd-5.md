# RGPD-5

- Rubrique : prises-securite-rgpd
- Rang : 47
- Date : 2026-12-12
- Décision : **Purge d'une association** (#288, RGPD-4), décision du propriétaire du 12/12/2026 : (1) un **enfant** ou (2) une **famille** présents dans une autre association sont seulement **détachés** ; (3) les comptes de professeurs, administrateurs ou gestionnaires qui n'appartiennent qu'à elle sont supprimés, sauf un compte de l'administration ; (4) **export remis à l'association**, puis **quarantaine** : données désactivées et inaccessibles à tous les utilisateurs, mais encore restaurables, pendant 30 jours après la demande ; (5) **aucune suppression définitive sans validation explicite d'un super administrateur** à la fin de la quarantaine, après confirmation du code de l'association, action journalisée ; sauvegardes purgées à leur échéance (60 jours) ; journal et contenus communs conservés
- Conséquence : **Appliquée** : `app/purge_structure.py` (export préalable exigé, quarantaine avec état gardé pour une levée à l'identique, suppression au plus tôt à J+30), routes `POST /admin/structures/{code}/quarantaine`, `…/quarantaine/levee`, `…/purge`, migration `0055`, écran « Associations et établissements » ; la simulation existante sert d'aperçu ; à faire relire (avis spécialisé, #18)
- Source : #288, #18 (décision du propriétaire du 12/12/2026)
