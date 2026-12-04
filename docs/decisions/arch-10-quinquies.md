# ARCH-10 quinquies

- Rubrique : prises-architecture
- Rang : 170
- Date : 2026-11-30
- Décision : **Matières et niveaux proposés par chaque structure** (besoin du propriétaire, arbitrage d'agent révisable, #296) : l'offre d'une structure est un ensemble de couples *domaine pédagogique × niveau* (table `structure_offre`), choisi à la création (au moins un) et modifiable ; une classe (maths, français) ou un groupe d'anglais ne se crée que dans un domaine et un niveau proposés par sa structure (403 sinon) ; un niveau qui porte des classes ou des groupes actifs ne se retire pas. L'offre s'appuie sur `domaine_pedagogique` : une matière ajoutée plus tard se propose sans changement de code. Écran : « Comptes › Associations et établissements » (#294). Options écartées : une liste de matières sans niveaux (ne distingue pas collège et lycée), un type de structure figé (association, collège, lycée) qui déduirait l'offre
- Conséquence : Migration `0051` : chaque structure existante, dont `principale`, propose tous les niveaux de tous les domaines (aucun changement pour l'existant)
- Source : #296
