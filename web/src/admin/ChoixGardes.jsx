// Issue #288 — Choix de qui garder à la suppression d'une association, décision RGPD-5 bis (Claude)
import { useEffect, useState } from "react";

// Catégories affichées ; « Élèves » réunit les enfants de famille et les élèves sans carte (maths, anglais).
const GROUPES = [
  ["professeurs", "Professeurs et équipe", ["professeurs"], "gardés : ils deviennent professeurs indépendants"],
  ["eleves", "Élèves", ["enfants", "eleves", "eleves_anglais"], "gardés : rattachés à « online », leur travail d'ici dans leurs archives ; un élève sans carte reçoit une carte à imprimer. Un élève gardé sans ses parents reste sans famille"],
  ["parents", "Parents", ["parents"], "gardés : avec leurs enfants gardés (un parent sans enfant gardé est supprimé)"],
];
const CLES = GROUPES.flatMap(([, , cles]) => cles);

const versEnsemble = (gardes) => new Set(CLES.flatMap((k) => (gardes[k] ?? []).map((id) => `${k}:${id}`)));

/** Pendant la quarantaine, le super administrateur choisit qui garder parmi ceux qui n'appartiennent qu'à
 * l'association : tout supprimer, tout garder ou garder une partie, par catégorie. Par défaut, personne n'est gardé.
 * L'API vérifie les identifiants et journalise ; le choix vaut jusqu'à la suppression définitive. */
export default function ChoixGardes({ structure, appeler, onMessage }) {
  const [vue, setVue] = useState(null); // false : chargement refusé (erreur affichée par la page)
  const [gardes, setGardes] = useState(() => new Set());
  const [envoi, setEnvoi] = useState(false);
  const [partiel, setPartiel] = useState(() => new Set()); // catégories ouvertes en « Garder une partie »

  useEffect(() => {
    appeler(`/admin/structures/${structure.code}/quarantaine/choix`).then(
      (v) => { setVue(v); setGardes(versEnsemble(v.gardes)); },
      () => setVue(false),
    );
  }, [appeler, structure.code]);

  if (vue === null) return <p className="doux">Chargement…</p>;
  if (vue === false) return null;

  const elements = (cles) => cles.flatMap((k) => vue.candidats[k].map((c) => ({ ...c, cle: `${k}:${c.id}` })));

  function mode(id, cles) {
    const tous = elements(cles);
    const n = tous.filter((e) => gardes.has(e.cle)).length;
    if (partiel.has(id)) return "partie";
    return n === 0 ? "supprimer" : n === tous.length ? "garder" : "partie";
  }

  function choisirMode(id, cles, m) {
    const suivant = new Set(gardes);
    // « Garder une partie » : on part de tout garder, puis on décoche.
    if (m === "garder" || (m === "partie" && mode(id, cles) !== "partie")) for (const e of elements(cles)) suivant.add(e.cle);
    if (m === "supprimer") for (const e of elements(cles)) suivant.delete(e.cle);
    const ouverts = new Set(partiel);
    if (m === "partie") ouverts.add(id);
    else ouverts.delete(id);
    setPartiel(ouverts);
    setGardes(suivant);
  }

  function basculer(cle, coche) {
    const suivant = new Set(gardes);
    if (coche) suivant.add(cle);
    else suivant.delete(cle);
    setGardes(suivant);
  }

  async function enregistrer() {
    const corps = Object.fromEntries(CLES.map((k) => [k, [...gardes].filter((c) => c.startsWith(`${k}:`)).map((c) => Number(c.split(":")[1]))]));
    setEnvoi(true);
    try {
      const maj = await appeler(`/admin/structures/${structure.code}/quarantaine/choix`, { methode: "PUT", corps });
      setVue(maj);
      setGardes(versEnsemble(maj.gardes));
      onMessage(`Choix enregistré pour « ${structure.nom} » : il s'appliquera à la suppression définitive.`);
    } catch {
      // erreur affichée par la page (useApi)
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div role="region" aria-label={`Qui garder à la suppression de ${structure.nom}`}>
      <p>
        Ces comptes n'appartiennent qu'à « {structure.nom} ». À la suppression définitive, ceux qui ne sont pas gardés
        sont supprimés.
      </p>
      {GROUPES.map(([id, titre, cles, effet]) => {
        const tous = elements(cles);
        const m = mode(id, cles);
        return (
          <fieldset key={id} className="choix-chapitres">
            <legend>{titre} ({tous.length})</legend>
            {tous.length === 0 ? (
              <p className="doux">Personne.</p>
            ) : (
              <>
                {[["supprimer", "Tout supprimer"], ["garder", "Tout garder"], ["partie", "Garder une partie"]].map(([v, libelle]) => (
                  <label key={v} className="case">
                    <input type="radio" name={`gardes-${structure.code}-${id}`} checked={m === v} onChange={() => choisirMode(id, cles, v)} />
                    {libelle}
                  </label>
                ))}
                <p className="aide">{effet}.</p>
                {m === "partie" && tous.map((e) => (
                  <label key={e.cle} className="case">
                    <input type="checkbox" checked={gardes.has(e.cle)} onChange={(ev) => basculer(e.cle, ev.target.checked)} />
                    Garder {e.libelle}
                  </label>
                ))}
              </>
            )}
          </fieldset>
        );
      })}
      <button onClick={enregistrer} disabled={envoi}>{envoi ? "Enregistrement…" : "Enregistrer le choix"}</button>
    </div>
  );
}
