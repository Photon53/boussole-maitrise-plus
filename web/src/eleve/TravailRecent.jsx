// Issue #306 — Reprise : ce qui a été travaillé et ce qui reste à revoir, accueil de l'élève en maths (Claude)
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { BarreMaitrise } from "../composants.jsx";
import { formaterDate } from "../ui/Cadre.jsx";

const NB_NOTIONS = 4;
const NB_A_REVOIR = 3;
const SEUIL_A_REVOIR = 0.5;

/**
 * Résume la séance en cours (ou la dernière) à partir de l'historique et de la progression déjà fournis par l'API,
 * sans nouvelle collecte (UX-D3). Ne renvoie rien tant que l'élève n'a pas répondu à une question.
 * Exporté pour les tests.
 */
export function resumerTravail(historique, progression, seanceId) {
  const reponses = historique?.elements ?? [];
  const maitrises = new Map((progression ?? []).map((p) => [p.competence_id, p]));
  const enCours = seanceId != null && reponses.some((r) => r.seance_id === Number(seanceId));
  const cible = enCours ? Number(seanceId) : reponses[0]?.seance_id;
  const dela = reponses.filter((r) => r.seance_id === cible);

  const parNotion = new Map();
  for (const r of dela) {
    const n = parNotion.get(r.competence_id) ?? { id: r.competence_id, libelle: r.competence, chapitre: r.chapitre, total: 0, reussies: 0 };
    n.total += 1;
    n.reussies += r.correcte ? 1 : 0;
    parNotion.set(r.competence_id, n);
  }
  const notions = [...parNotion.values()].slice(0, NB_NOTIONS).map((n) => ({ ...n, progression: maitrises.get(n.id) ?? null }));

  const aRevoir = (progression ?? [])
    .filter((p) => p.nb_reponses > 0 && !p.maitrisee && p.maitrise < SEUIL_A_REVOIR)
    .sort((a, b) => a.maitrise - b.maitrise)
    .slice(0, NB_A_REVOIR);

  return {
    enCours,
    date: dela[0]?.repondu_le ?? null,
    reponses: dela.length,
    reussies: dela.filter((r) => r.correcte).length,
    notions,
    aRevoir,
  };
}

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Bloc de l'accueil de séance (maths) : travail de la séance en cours ou de la dernière, puis notions à revoir. */
export default function TravailRecent({ jeton, seanceId, onVoirCours }) {
  const [donnees, setDonnees] = useState(null);

  useEffect(() => {
    let actif = true;
    Promise.all([api("/eleves/moi/historique", { jeton }), api("/eleves/moi/progression", { jeton })]).then(
      ([historique, progression]) => actif && setDonnees(resumerTravail(historique, progression, seanceId)),
      () => {}, // résumé facultatif : sans lui, la reprise et le choix des chapitres restent utilisables
    );
    return () => {
      actif = false;
    };
  }, [jeton, seanceId]);

  if (!donnees || (donnees.reponses === 0 && donnees.aRevoir.length === 0)) return null;
  const { enCours, date, reponses, reussies, notions, aRevoir } = donnees;

  return (
    <div className="travail-recent">
      {reponses > 0 && (
        <section aria-labelledby="titre-travail-recent">
          <h3 id="titre-travail-recent">
            {enCours ? "Dans cette séance" : "Ta dernière séance"}
            {date && <span className="doux"> · {formaterDate(date)}</span>}
          </h3>
          <p className="doux petit">
            {pluriel(reponses, "réponse")}, {pluriel(reussies, "réussie")}
          </p>
          <ul className="notions-travaillees">
            {notions.map((n) => (
              <li key={n.id}>
                <span className="doux petit">{n.chapitre}</span>
                {n.progression ? (
                  <BarreMaitrise valeur={n.progression.maitrise} maitrisee={n.progression.maitrisee} libelle={n.libelle} />
                ) : (
                  <strong>{n.libelle}</strong>
                )}
                <span className="doux petit">
                  {n.reussies} réussie{n.reussies > 1 ? "s" : ""} sur {n.total}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {aRevoir.length > 0 && (
        <section aria-labelledby="titre-a-revoir">
          <h3 id="titre-a-revoir">À revoir</h3>
          <ul className="a-revoir">
            {aRevoir.map((p) => (
              <li key={p.competence_id}>
                <span>
                  <strong>{p.libelle}</strong> <span className="badge alerte">{Math.round(p.maitrise * 100)} %</span>
                </span>
                {onVoirCours && (
                  <button className="lien" onClick={() => onVoirCours(p.competence_id)} aria-label={`Relire le cours : ${p.libelle}`}>
                    Relire le cours
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
