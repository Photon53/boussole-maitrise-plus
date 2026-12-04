import { useCallback, useEffect, useState } from "react";
import { Difficulte, Erreur, LIBELLES_TYPE } from "../composants.jsx";
import { Maths } from "../maths.jsx";
import { NIVEAUX } from "../parcours.js";
import { Pagination } from "../ui/Cadre.jsx";
import { useApi } from "./useApi.js";

const ignorer = () => {};

function CompetencesOptions({ competences }) {
  const presents = new Set(competences.map((c) => c.niveau));
  return NIVEAUX.filter(([n]) => presents.has(n)).map(([n, libelle]) => (
    <optgroup key={n} label={libelle}>
      {competences
        .filter((c) => c.niveau === n)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {c.chapitre} — {c.libelle}
          </option>
        ))}
    </optgroup>
  ));
}

// Issue #329 : la banque se lit page par page (50 questions) et seulement dans la matière de l'espace ;
// la charger d'un bloc (près de 2 000 questions) rendait la page très lente.
export default function Questions({ jeton, onExpire, matiere = "maths" }) {
  const { appeler, erreur } = useApi(jeton, onExpire);
  const [competences, setCompetences] = useState([]);
  const [filtre, setFiltre] = useState("");
  const [archivees, setArchivees] = useState(false);
  const [page, setPage] = useState(1);
  const [resultat, setResultat] = useState(null);

  useEffect(() => {
    appeler(`/enseignants/competences?matiere=${matiere}`).then((reponse) => {
      const rang = (c) => NIVEAUX.findIndex(([n]) => n === c.niveau);
      const liste = [...reponse].sort((a, b) => rang(a) - rang(b));
      setCompetences(liste);
    }, ignorer);
  }, [appeler, matiere]);

  const charger = useCallback(() => {
    const params = new URLSearchParams({ matiere, archivees: String(archivees), page: String(page) });
    if (filtre) params.set("competence_id", filtre);
    setResultat(null);
    return appeler(`/enseignants/banque?${params}`).then(setResultat, ignorer);
  }, [appeler, matiere, filtre, archivees, page]);

  useEffect(() => {
    charger();
  }, [charger]);

  const questions = resultat?.elements ?? null;
  const changerPage = (n) => {
    setPage(n);
    window.scrollTo?.(0, 0);
  };

  const libelleCompetence = (id) => competences.find((c) => c.id === id)?.libelle ?? "";

  return (
    <>
      <p className="info">
        La banque est commune à tous les professeurs : elle est relue et enrichie par l'équipe Boussole. Signalez une
        erreur ou proposez une question à votre administrateur.
      </p>
      <Erreur message={erreur} />

      <section className="carte">
        <h2>Banque de questions</h2>
        <div className="ligne">
          <div>
            <label htmlFor="filtre">Compétence</label>
            <select
              id="filtre"
              value={filtre}
              onChange={(e) => {
                setFiltre(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Toutes</option>
              <CompetencesOptions competences={competences} />
            </select>
          </div>
          <label className="case">
            <input
              type="checkbox"
              checked={archivees}
              onChange={(e) => {
                setArchivees(e.target.checked);
                setPage(1);
              }}
            />{" "}
            Afficher les questions archivées
          </label>
        </div>
        {resultat && resultat.total > 0 && (
          <p className="doux" aria-live="polite">
            {resultat.total} question{resultat.total > 1 ? "s" : ""}
          </p>
        )}
        {questions === null ? (
          <p className="doux">Chargement…</p>
        ) : questions.length === 0 ? (
          <p className="doux">Aucune question.</p>
        ) : (
          <div className="tableau-defilant">
            <table>
              <thead>
                <tr>
                  <th>Énoncé</th>
                  <th>Solution</th>
                  <th>Difficulté</th>
                </tr>
              </thead>
              <tbody>
                {questions.map((q) => (
                  <tr key={q.id}>
                    <td>
                      <Maths enLigne texte={q.enonce} />
                      <div className="aide">
                        {LIBELLES_TYPE[q.type]} · {libelleCompetence(q.competence_id)}
                        {q.archivee && <span className="pastille archivee">Archivée</span>}
                        {q.statut_validation !== "validee" && (
                          <span className="pastille archivee">{q.statut_validation === "a-corriger" ? "À corriger" : "À valider"}</span>
                        )}
                        {q.adaptation !== "originale" && (
                          <span className="pastille archivee" title={q.licence_source ?? ""}>
                            {q.adaptation === "inspiree" ? "Inspirée de" : "Source :"} {q.source}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <code>{q.solution}</code>
                    </td>
                    <td>
                      <Difficulte niveau={q.difficulte} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {resultat && (
          <Pagination page={resultat.page} total={resultat.total} taille={resultat.taille} onChange={changerPage} choixPage />
        )}
      </section>
    </>
  );
}
