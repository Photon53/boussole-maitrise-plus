# ARCH-16

- Rubrique : prises-architecture
- Date : 2026-12-12
- Décision : Relecture externe V1 (#73) : un lot (code `REL-<n>-<jeton>`, version = empreinte ARCH-15 et statut initial de chaque question) est conservé côté serveur dans une entrée du journal d'administration, sans nouvelle table ; le classeur Excel et le PDF sont produits du même instantané et livrés ensemble (ZIP) ; le réimport analyse sans écrire, puis n'applique que les décisions sûres, chacune journalisée (lot, version, remarque, correction proposée, validateur déclaré, importateur, date serveur). Formules en notation LaTeX dans le PDF (arbitrage d'agent, révisable, #73)
- Conséquence : Aucune migration ; conflits (question modifiée ou revue ailleurs depuis l'export), doublons, versions altérées et règle E0.2 bloquent la ligne concernée seulement ; corrections proposées jamais appliquées ; rendu typographique des formules à prévoir si les relecteurs le demandent
- Source : #73
