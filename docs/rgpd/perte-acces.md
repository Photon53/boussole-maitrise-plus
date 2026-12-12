<!-- Issue #156 — Perte d'accès et récupération de compte, mode pilote accompagné (Claude) -->

# Perte d'accès et récupération de compte

> **BROUILLON v0.1 du 12/12/2026.** Mode du pilote de janvier 2027 (décision RGPD-6) : **entrée accompagnée**.
> Les comptes sont créés par un administrateur ou un professeur ; aucun courriel n'est envoyé. L'inscription
> libre par courriel est prévue ensuite (projet Soutien scolaire) et complètera ce guide.

| Qui a perdu l'accès | Qui le rétablit | Dans l'application | Effet |
|---|---|---|---|
| Élève d'une classe | son professeur | fiche de l'élève › nouveau code | ancien code et sessions invalidés |
| Enfant d'une famille | le parent, ou un administrateur | espace parent › code de l'enfant ; administration › carte | ancien code et sessions invalidés ; le professeur ne peut pas (#115) |
| Parent | un administrateur ; le professeur seulement si le parent ne suit que ses élèves (#114) | « Réinitialiser » | mot de passe provisoire à changer à la première connexion ; sessions fermées ; action journalisée |
| Professeur | un administrateur | administration › professeurs › « Réinitialiser » | mot de passe provisoire ; journalisé |
| Administrateur | l'exploitant, sur le serveur | `python -m app.admin` (mot de passe, second facteur) | réservé à l'exploitant, après vérification d'identité de vive voix |
| Compte désactivé | un administrateur | réactivation | à expliquer à la personne |

## Règles
- **Vérifier l'identité** avant toute réinitialisation : connaître la personne, ou la rappeler à un numéro connu.
  Jamais sur la seule demande d'un e-mail ou d'un message.
- **Remettre** le code ou mot de passe provisoire par un canal sûr (en main propre, carnet, appel), jamais en
  public, jamais à un autre élève.
- Un parent n'obtient jamais l'accès à un enfant qui ne lui est pas rattaché par ce biais.
- Les écrans ne montrent aucun bouton « Inscription » ni « Mot de passe oublié » libre tant que ce mode n'est pas
  ouvert : on dit à la personne « demandez à votre professeur ou à l'administrateur ».

## Recette à faire (données fictives)
Pour chaque ligne du tableau : perte simulée, rétablissement, ancien accès refusé, nouvel accès accepté, trace au
journal quand elle est prévue. Résultat à joindre à #156.
