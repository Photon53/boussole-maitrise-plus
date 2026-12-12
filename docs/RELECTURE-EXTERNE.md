<!-- Issue #73 — Relecture pédagogique externe (Claude) -->

# Faire relire des questions par un professeur extérieur (Excel + PDF)

Administration → Exercices → filtrer (matière, niveau, statut, recherche par code ou texte) → **Relecture externe**.

1. **Exporter le lot** : une archive ZIP contient le classeur `.xlsx`, le PDF de référence et un `LISEZMOI.txt`,
   produits du même instantané. Chaque ligne du classeur et chaque bloc du PDF portent le même code et la même
   version (empreinte du contenu, ARCH-15) ; la colonne « Page PDF » aide à naviguer, elle n'est jamais la clé.
   Les questions sans code (créées dans l'interface) sont écartées et comptées dans le `LISEZMOI.txt`.
2. Le professeur remplit **seulement les colonnes jaunes** : Décision (À valider, Validée, Non validée), Remarque
   (obligatoire pour « Non validée »), Correction proposée, Référence du validateur, Date de revue.
3. **Analyser le classeur** : aperçu sans écriture (applicables, déjà appliquées, conflits, refusées, sans décision).
4. **Appliquer** : seules les décisions applicables sont écrites et journalisées. Réimporter le même classeur ne
   change rien (« déjà appliquée »).

| Cas | Traitement |
|---|---|
| Question modifiée depuis l'export | conflit : l'avis porte sur une ancienne version |
| Statut changé depuis l'export (autre relecteur) | conflit : à trancher, rien n'est écrasé |
| Code répété, code hors du lot, version altérée, lot inconnu | refus |
| Validateur identique à l'auteur (E0.2), domaine non habilité | refus |
| Correction proposée | conservée dans le journal, jamais appliquée au contenu |

Le classeur et le PDF ne contiennent aucune donnée d'élève ni de compte. Tout y est écrit et relu comme du texte :
aucune formule de tableur n'est interprétée. Bilan des codes de l'instance : `GET /admin/relecture/audit-codes`.

Pour faire ensuite passer ces validations en production : `docs/VALIDATIONS-ENTRE-ENVIRONNEMENTS.md`.
