# ARCH-10 septies

- Rubrique : prises-architecture
- Rang : 172
- Date : 2026-12-03
- Décision : **Statistiques, journal et recherche par association** (arbitrage d'agent, révisable, #288) : le tableau de bord et le journal s'ouvrent à l'**administrateur d'association**, limités à ses associations (404 au-delà) ; le **gestionnaire** n'a ni l'un ni l'autre ; la **recherche globale** reste au super administrateur, qui filtre les trois par le sélecteur « Association ». Statistiques : classes, élèves, séances, réponses, professeurs et ressources de l'association ; la couverture de la banque reste celle de la banque commune. Journal : chaque entrée porte l'association concernée (`journal_admin.structure_code`, migration `0052`), déduite de son objet (classe, élève, groupe, rôle nommé, association) ou, pour un rôle restreint, de sa seule association ; sinon vide, et alors lue par le super administrateur seulement. Option écartée : filtrer le journal par auteur (membres de l'association), qui montrerait les actions d'un responsable de deux associations dans l'une et l'autre
- Conséquence : Les entrées existantes sont rattachées par leur objet quand il existe encore ; les autres restent au super administrateur. Les questions difficiles du tableau de bord de l'administrateur d'association n'ont pas de lien vers l'écran des exercices
- Source : #288
