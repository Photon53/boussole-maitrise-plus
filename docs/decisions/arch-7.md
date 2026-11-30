# ARCH-7

- Rubrique : prises-architecture
- Rang : 80
- Date : 2026-11-28
- Décision : **Pagination de la banque d'exercices** (arbitrage d'agent, révisable) : l'écran propose 10, 20 ou 30 questions par page, **20 par défaut**, et une liste « Aller à la page » ; l'API accepte `taille` de 1 à 50 (422 au-delà) et garde **50 par défaut**, pour ne pas changer la file de validation, qui charge la suite page à page. La taille choisie n'est pas mémorisée d'une visite à l'autre. Options écartées : n'accepter que 10, 20 et 30 côté API (aurait cassé la file de validation) ; mémoriser la taille dans le navigateur
- Conséquence : `taille` sur `GET /admin/questions` et `GET /enseignants/validation/questions` ; réponse avec `page` et `taille` ; `web/src/admin/Exercices.jsx`
- Source : #39
