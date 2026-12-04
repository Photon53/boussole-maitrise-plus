# FR-UI-RED

- Rubrique : prises-francais-refonte
- Rang : 110
- Date : 2026-11-27
- Décision : **Arbitrage d'agent, révisable** : l'élève voit la **consigne** du sujet de rédaction dans l'écran de cours même quand la rédaction en ligne est fermée, par une route de contenu en lecture seule (`/francais/eleve/redaction/{competence_id}`). Les routes de rédaction de #179 restent toutes à 403 ; aucun texte d'élève n'est envoyé au serveur ; ni corrigé ni guide du professeur (ARCH-4). Critères de réussite cochables gardés en mémoire pendant la visite seulement. Plafond de 30 jours pour la durée du brouillon local (RGPD-2 bis) : au-delà, nouvelle décision du propriétaire
- Conséquence : Option écartée : ouvrir `/eleves/moi/redactions` en lecture quand la rédaction est fermée (contredit la règle « toutes les routes 403 » de #179)
- Source : #231, #179
