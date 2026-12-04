# ARCH-10

- Rubrique : prises-architecture
- Rang : 130
- Date : 2026-11-29
- Décision : **Plusieurs associations sur une même installation** (décision du propriétaire, #288) : une seule installation et une seule banque de contenus (option B, l'option A « une installation par association » est écartée) ; chaque classe et chaque groupe appartient à une seule association ; un professeur peut appartenir à **deux associations ou plus** ; le **super administrateur** (rôle `admin` actuel) voit toutes les associations ; des **administrateurs d'association** et des **gestionnaires** n'agissent que dans les leurs ; domaines, contenus et validateurs restent communs. S'applique à **PKP Éducation et à Boussole Maîtrise+** (code commun, livraisons séparées)
- Conséquence : Tables `structure` et `membre_structure`, colonne `structure_code` sur `classe` et `groupe_anglais` (migration `0050`) ; filtrage des routes, rôles restreints et interface dans les PR suivantes de #288
- Source : #288
