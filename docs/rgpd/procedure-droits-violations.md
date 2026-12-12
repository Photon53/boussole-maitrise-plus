<!-- Issue #18 — Procédures : demandes des personnes et violations de données (Claude) -->

# Demandes des personnes et violations de données

> **BROUILLON v0.1 du 12/12/2026.** Procédure interne. Aucune donnée réelle dans les preuves publiques.

## 1. Demande d'exercice d'un droit

| Étape | Qui | Comment | Délai |
|---|---|---|---|
| Réception | référent données [à nommer] | adresse dédiée [à créer] ; une demande reçue par un professeur lui est transmise le jour même | J0 |
| Identification | référent | parent : depuis son compte ou en vérifiant le rattachement à l'enfant ; jamais sur la seule foi d'un e-mail inconnu | J+5 |
| Association ? | référent | si l'élève est inscrit par une association : la transmettre à l'association sous 48 h et l'aider (convention) | J+2 |
| Traitement | administrateur | **accès / portabilité** : « Exporter » (élève) ou export du contact (accueil) ; **effacement** : « Supprimer » ; **rectification** du prénom : suppression puis recréation, après avoir prévenu que l'historique est perdu (limite connue) | ≤ 1 mois |
| Réponse | référent | réponse écrite, export joint par un canal sûr | ≤ 1 mois (prolongeable de 2 mois si complexe, en le disant) |
| Trace | référent | registre des demandes : date, type, décision, date de réponse ; **sans** contenu des données | conservé 3 ans [à confirmer] |

Après une **restauration de sauvegarde**, réappliquer les effacements faits depuis la date de la sauvegarde
(liste tenue dans le registre des demandes).

## 2. Violation de données (fuite, perte, accès indu)

1. **Signaler** le jour même au référent : erreur de destinataire, compte compromis, export perdu, faille.
2. **Contenir** : désactiver le compte, réinitialiser les accès, couper l'accès concerné ; garder les journaux.
3. **Évaluer** sous 24 h : données, personnes (mineurs ?), nombre, risque.
4. **Notifier la CNIL sous 72 h** (téléservice) si un risque existe ; prévenir les associations concernées sans
   délai (elles notifient en tant que responsables, avec l'aide de Boussole).
5. **Informer les personnes** (les parents pour un élève) si le risque est élevé.
6. **Consigner** toute violation, même non notifiée, dans le registre des violations ; corriger la cause par un
   ticket.
