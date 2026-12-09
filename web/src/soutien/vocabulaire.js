// Issue #347 — Libellés de Boussole Soutien Scolaire (Claude)
// Mêmes codes que l'API (api/app/soutien). Aucun prix ni durée : décisions du propriétaire, lues dans l'état.

export const MATIERES = [
  ["maths", "Mathématiques"],
  ["francais", "Français"],
  ["anglais", "Anglais"],
];

export const OFFRES = {
  "mise-en-relation": {
    titre: "Mise en relation avec un professeur",
    texte: "Nous vous proposons un professeur adapté au besoin de votre enfant ; vous convenez avec lui des cours et le réglez directement.",
  },
  "cours-boussole": {
    titre: "Cours en petit groupe organisés par Boussole",
    texte: "Des groupes de 4 à 5 élèves constitués par Boussole ; l'accès aux cours de Boussole Maîtrise+ est inclus pour l'élève.",
  },
  "abonnement-famille": {
    titre: "Accès autonome à Boussole Maîtrise+",
    texte: "Les cours et exercices de Boussole Maîtrise+ pour travailler en autonomie, sans cours avec un professeur.",
  },
  "abonnement-professeur": {
    titre: "Pour les professeurs : les outils de Boussole Maîtrise+",
    texte: "Utiliser les outils pédagogiques de Boussole Maîtrise+ avec vos élèves ou des groupes proposés par Boussole.",
  },
};
export const OFFRES_FAMILLE = ["mise-en-relation", "cours-boussole", "abonnement-famille"];

export const FORMATS = [
  ["individuel", "Cours individuels"],
  ["groupe", "Groupe de 4 à 5 élèves"],
];
export const MODALITES = [
  ["distance", "À distance"],
  ["presentiel", "En présentiel"],
];
export const OBJECTIFS = [
  ["rattrapage", "Rattraper des difficultés"],
  ["consolidation", "Consolider ses acquis"],
  ["brevet", "Préparer le brevet"],
  ["bac", "Préparer le bac"],
  ["autre", "Autre"],
];
export const STATUTS = [
  ["enseignant-en-poste", "Enseignant ou enseignante en poste"],
  ["retraite", "Enseignant ou enseignante à la retraite"],
  ["etudiant", "Étudiant ou étudiante"],
  ["autre", "Autre"],
];
export const STATUTS_FICHE = { brouillon: "Brouillon", validee: "Validée", "a-corriger": "À corriger" };
export const STATUTS_REGLEMENT = { "lien-envoye": "Lien envoyé", paye: "Payé", annule: "Annulé", rembourse: "Remboursé" };

export const libelle = (paires, code) => Object.fromEntries(paires)[code] ?? code;
