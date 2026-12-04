# ARCH-10 octies

- Rubrique : prises-architecture
- Rang : 173
- Date : 2026-12-04
- Décision : **Export et simulation de purge par association** (arbitrage d'agent, révisable, #288, RGPD-4) : le super administrateur exporte en JSON toutes les données d'une association (équipe, classes et élèves avec leur travail, groupes d'anglais, familles limitées à leurs enfants inscrits dans l'association ; ni code personnel ni empreinte) et simule sa purge (supprimé, seulement détaché, à décider) ; accès journalisé. L'administrateur d'association n'a ni l'un ni l'autre tant que le propriétaire ne l'a pas décidé. **Aucune purge réelle** : ses règles relèvent d'une décision humaine (suppression irréversible de données réelles, RGPD-5). Option écartée : implémenter la purge réelle avec des règles par défaut
- Conséquence : `app/export_structure.py`, `/admin/structures/{code}/export` et `/admin/structures/{code}/purge/simulation`, boutons « Exporter » et « Simuler la purge » de « Associations et établissements »
- Source : #288
