// Issue #306 — Navigation commune de l'espace élève : cinq entrées, barre basse sur mobile (Claude)
import Icone from "../ui/Icone.jsx";

/**
 * Navigation de l'espace élève (UX-D3), même forme en maths et en français : Accueil, Cours, S'entraîner,
 * Ma progression, Plus. Onglets en haut sur ordinateur, barre fixée en bas sur mobile (styles/eleve-navigation.css).
 * `entrees` : [clé, libellé, icône].
 */
export default function NavigationEleve({ valeur, entrees, onChange }) {
  return (
    <nav className="nav-eleve" aria-label="Espace élève">
      <ul>
        {entrees.map(([cle, libelle, icone]) => (
          <li key={cle}>
            <button
              type="button"
              className={valeur === cle ? "nav-eleve-entree actif" : "nav-eleve-entree"}
              aria-current={valeur === cle ? "page" : undefined}
              onClick={() => onChange(cle)}
            >
              <Icone nom={icone} taille={20} />
              <span>{libelle}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Pages rangées sous « Plus » : une liste de grands boutons (même présentation que « Plus » en français, #231). */
export function MenuPlus({ entrees, onAller }) {
  return (
    <ul className="fr-plus">
      {entrees.map(([cle, titre, texte]) => (
        <li key={cle}>
          <button className="fr-plus-entree" onClick={() => onAller(cle)}>
            <strong>{titre}</strong>
            <span className="doux petit">{texte}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
