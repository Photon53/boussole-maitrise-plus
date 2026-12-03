# ARCH-10 sexies

- Rubrique : prises-architecture
- Rang : 171
- Date : 2026-12-03
- Décision : **Interface des rôles restreints et sélecteur « Association »** (arbitrage d'agent, révisable, #288) : l'administrateur d'association et le gestionnaire ont un écran dédié, « Mon association » (classes et élèves avec nouveau code et cartes, familles à ouvrir et à inscrire, équipe pour l'administrateur), bâti uniquement sur les routes qui leur sont ouvertes (ARCH-10 quater) ; ils ne voient ni la recherche globale ni les écrans du super administrateur. Le super administrateur garde les écrans complets et choisit une association dans le bandeau ; ce choix, mémorisé pour la session de l'onglet, s'ajoute à chaque liste (`?structure=`). Il nomme et retire les responsables depuis « Associations et établissements ». Option écartée : ouvrir aux rôles restreints les écrans complets (Équipe, Élèves, Familles), qui appellent des routes réservées et afficheraient des refus
- Conséquence : Rien ne change pour le super administrateur sans association choisie ; le répertoire et la recherche globale ignorent le sélecteur
- Source : #288
