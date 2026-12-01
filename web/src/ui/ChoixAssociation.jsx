// Issue #303 — Choisir l'association à la création d'une classe ou d'un groupe (Claude)
import { useEffect } from "react";
import { NIVEAUX_COLLEGE } from "../parcours.js";

const MATIERES = { maths: "Maths", francais: "Français", anglais: "Anglais" };

/** Domaine pédagogique d'une classe ou d'un groupe (même règle que l'API : `referentiel.domaine_de`). */
export const domaineDe = (matiere, niveau) => `${matiere}-${NIVEAUX_COLLEGE.includes(niveau) ? "college" : "lycee"}`;

const libelleDomaine = (domaine) => {
  const [matiere, cycle] = domaine.split("-");
  return `${MATIERES[matiere] ?? matiere} ${cycle === "college" ? "collège" : "lycée"}`;
};

/** Associations qui proposent ce domaine et ce niveau (#296). */
export const associationsPossibles = (associations, domaine, niveau) =>
  (associations ?? []).filter((a) => (a.offre ?? []).some((o) => o.domaine === domaine && o.niveau === niveau));

/** Côté administration : associations actives où ce professeur est membre comme professeur, avec leur offre
 * (`structures` : réponse de `/admin/structures`, déjà limitée au périmètre du compte). `null` tant que rien n'est chargé. */
export function associationsDuProfesseur(structures, professeur) {
  if (!structures || !professeur) return null;
  const siennes = new Set((professeur.appartenances ?? []).filter((m) => m.role === "professeur").map((m) => m.structure));
  return structures.filter((s) => s.active && siennes.has(s.code));
}

/** Choix « Association » d'une nouvelle classe ou d'un nouveau groupe (#288, #303).
 *
 * Ne propose que les associations qui offrent la matière et le niveau ; une seule : prise d'office (affichée
 * seulement si le professeur en a plusieurs) ; aucune : explication. `associations` à `null` (pas encore chargées
 * ou route indisponible) : rien n'est affiché et l'API choisit, comme avant. Le parent bloque l'envoi tant que
 * `associations` est chargé et `valeur` vide. */
export default function ChoixAssociation({ associations, domaine, niveau, valeur, onChange, id = "association", admin = false }) {
  const possibles = associationsPossibles(associations, domaine, niveau);
  const codes = possibles.map((a) => a.code).join(",");

  useEffect(() => {
    if (!associations) return;
    const liste = codes ? codes.split(",") : [];
    if (liste.length === 1 && valeur !== liste[0]) onChange(liste[0]);
    else if (liste.length !== 1 && valeur && !liste.includes(valeur)) onChange("");
  }, [associations, codes, valeur, onChange]);

  if (!associations) return null;
  if (possibles.length === 0) {
    return (
      <p className="alerte" role="alert">
        {associations.length === 0
          ? admin
            ? "Ce professeur n'appartient à aucune association active : rattachez-le dans « Équipe »."
            : "Vous n'appartenez à aucune association active : demandez à l'administration de vous y rattacher."
          : `Aucune association ne propose ${libelleDomaine(domaine)} en ${niveau} : choisissez un autre niveau, ou ${admin ? "ajoutez-le" : "demandez à l'administration de l'ajouter"} dans « Associations et établissements ».`}
      </p>
    );
  }
  if (possibles.length === 1) {
    return associations.length > 1 ? (
      <span className="aide">
        Association : <strong>{possibles[0].nom}</strong>
      </span>
    ) : null;
  }
  return (
    <label htmlFor={id}>
      Association
      <select id={id} required value={valeur} onChange={(e) => onChange(e.target.value)} style={{ width: "auto" }}>
        <option value="">Choisir…</option>
        {possibles.map((a) => (
          <option key={a.code} value={a.code}>{a.nom}</option>
        ))}
      </select>
    </label>
  );
}
