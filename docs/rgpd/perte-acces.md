<!-- Issue #156 — Perte d'accès et récupération de compte, mode pilote accompagné (Claude) -->

# Perte d'accès et récupération de compte

> **v0.2 du 12/12/2026, recette faite sur le code.** Mode du pilote de janvier 2027 (décision RGPD-6) : **entrée accompagnée**.
> Les comptes sont créés par un administrateur ou un professeur ; aucun courriel n'est envoyé. L'inscription
> libre par courriel est prévue ensuite (projet Soutien scolaire) et complètera ce guide.

| Qui a perdu l'accès | Qui le rétablit | Dans l'application | Effet |
|---|---|---|---|
| Élève d'une classe | son professeur | fiche de l'élève › nouveau code | ancien code et sessions invalidés |
| Enfant d'une famille | le parent, ou un administrateur | espace parent › code de l'enfant ; administration › carte | ancien code et sessions invalidés ; le professeur ne peut pas (#115) |
| Parent | un administrateur ; le professeur seulement si le parent ne suit que ses élèves (#114) | « Réinitialiser » | mot de passe provisoire à changer à la première connexion ; sessions fermées ; journalisé quand l'administrateur le fait (pas quand c'est le professeur, voir limites) |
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

## Recette (données fictives)
Chaque ligne du tableau est rejouée par `api/tests/test_perte_acces.py` (comptes de démonstration et famille
fictive, base jetable) : perte simulée, rétablissement par la bonne personne, ancien accès **et** session déjà
ouverte refusés, nouvel accès accepté, trace au journal quand elle est prévue, et refus pour une personne non
habilitée. Les refus des professeurs sur le compte d'un parent (#114) et la carte d'un enfant de famille (#115)
sont déjà rejoués par `api/tests/test_securite_comptes_tiers.py`. Les écrans de connexion élève et parent disent à qui s'adresser et n'offrent aucun lien libre
(`web/src/tests/perte-acces.test.jsx`).

| Ligne | Vérifié le 12/12/2026 | Résultat |
|---|---|---|
| Élève d'une classe | nouveau code par le professeur ; un autre professeur refusé (404) | conforme |
| Enfant d'une famille | carte refaite par l'administrateur (identifiant inchangé, journal « nouvelle-carte ») ; code redonné par le parent ; un autre parent refusé (404) | conforme |
| Parent | réinitialisation par l'administrateur (journalisée) et par le professeur de tous ses enfants ; ancien mot de passe refusé ; le provisoire n'ouvre rien avant changement | conforme, sauf trace (limite 1) |
| Professeur | réinitialisation par l'administrateur, journalisée ; provisoire à changer avant tout accès | conforme |
| Administrateur | `python -m app.admin mot-de-passe` ferme les sessions ; `totp` : l'ancien code est refusé, le nouveau exigé | conforme pour le mot de passe ; `totp` ne ferme pas les sessions ouvertes (limite 5) ; testé par les fonctions, pas par le terminal |
| Compte désactivé (professeur) | désactivation : session refusée, connexion refusée (403), ses élèves aussi ; réactivation : accès rétabli ; les deux journalisés | conforme ; comptes parent et administrateur non testés ici |

## Limites relevées
1. La réinitialisation d'un parent **par un professeur** n'est pas inscrite au journal d'administration (seules
   les actions d'administrateur le sont). Risque limité par #114 (le professeur ne peut le faire que si le parent
   ne suit que ses élèves). À trancher : journaliser aussi cette action, ou la réserver à l'administrateur.
2. Le nouveau code choisi par un parent pour son enfant n'est pas journalisé (action du titulaire de l'autorité
   parentale sur son propre enfant, comme un changement de mot de passe) : choix assumé.
3. La vérification d'identité avant réinitialisation reste humaine (§ Règles) : aucun test ne la prouve ; elle est
   à rappeler aux professeurs et administrateurs du pilote.
4. Désactiver un professeur coupe aussi la connexion de ses élèves : avant de désactiver, transférer ses
   classes (« Transfert ») si les élèves doivent continuer.
5. `python -m app.admin totp` (téléphone perdu) remet un nouveau secret sans fermer les sessions ouvertes :
   l'exploitant lance aussi `python -m app.admin mot-de-passe`, qui les ferme. Ces deux commandes ne laissent
   aucune trace au journal d'administration : l'exploitant les note dans le registre d'exploitation.
6. Recette faite sur le code (`develop`), pas sur une instance déployée : à rejouer à la main sur l'environnement
   du pilote avant janvier, avec des comptes fictifs, en suivant le tableau ci-dessus.
