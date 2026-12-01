# ARCH-10 ter

- Rubrique : prises-architecture
- Rang : 150
- Date : 2026-11-29
- Décision : **Règles de rattachement aux associations** (arbitrage d'agent, révisable, PR 2 de #288) : (1) tout nouveau compte de l'équipe sans association choisie devient professeur de l'association de départ, quelle que soit la voie de création (règle posée par le modèle, comme la migration `0050` pour l'existant) ; (2) une classe ou un groupe se crée dans une association dont le professeur est membre comme professeur : prise d'office s'il n'en a qu'une, à choisir (422) s'il en a plusieurs, refusée (403) s'il n'en est pas membre ou si elle est désactivée ; (3) on ne retire pas un professeur d'une association où il a encore des classes ou des groupes actifs ; (4) une famille relève des associations où ses enfants sont inscrits ; sans aucune inscription, elle ne relève d'aucune association et seul le super administrateur la voit. Options écartées : rattacher une famille à l'association qui la crée (une famille peut fréquenter deux associations), refuser la création d'un compte sans association (casserait l'import et la création actuels)
- Conséquence : Filtre `?structure=` sur l'équipe, les classes, les élèves, les familles, les enfants et les groupes d'anglais ; gestion des associations par le super administrateur (`/admin/structures`) ; l'import de professeurs les range dans l'association de départ, à modifier ensuite
- Source : #288
