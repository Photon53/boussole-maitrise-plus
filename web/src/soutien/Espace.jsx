// Issue #347 — Espace public de Boussole Soutien Scolaire : vitrine, formulaires, données, administration (Claude)
import { Suspense, lazy, useEffect, useState } from "react";
import { api } from "../api.js";
import { Lien } from "../navigation.js";
import { FormulaireFamille, FormulaireProfesseur } from "./Formulaires.jsx";
import { InformationDonnees } from "./Information.jsx";
import { OFFRES, OFFRES_FAMILLE } from "./vocabulaire.js";

// L'administration n'est chargée que par ceux qui l'ouvrent.
const Administration = lazy(() => import("./Administration.jsx"));

/** État public du module : `null` pendant le chargement, `{ ouvert: false }` si le module n'est pas branché. */
function useEtat() {
  const [etat, setEtat] = useState(null);
  useEffect(() => {
    api("/soutien/etat").then(setEtat, () => setEtat({ ouvert: false, formulaires: {}, offres_ouvertes: [], classes: [] }));
  }, []);
  return etat;
}

export default function Espace({ chemin }) {
  const etat = useEtat();
  if (chemin === "/soutien/admin" || chemin.startsWith("/soutien/admin/"))
    return (
      <Suspense fallback={<p className="doux">Chargement…</p>}>
        <Administration />
      </Suspense>
    );
  if (etat === null) return <p className="doux">Chargement…</p>;
  if (chemin === "/soutien/famille") return <FormulaireFamille etat={etat} />;
  if (chemin === "/soutien/professeur") return <FormulaireProfesseur etat={etat} />;
  if (chemin === "/soutien/donnees") return <VosDonnees etat={etat} />;
  return <Vitrine etat={etat} />;
}

function Vitrine({ etat }) {
  const ouvertes = new Set(etat.offres_ouvertes ?? []);
  const formulaires = etat.formulaires ?? {};
  return (
    <section className="carte" aria-labelledby="titre-soutien">
      <h1 id="titre-soutien">Boussole Soutien Scolaire</h1>
      <p>
        Du soutien scolaire en mathématiques, en français et en anglais, en cours individuels ou en petits groupes de 4 à 5 élèves, à distance
        ou en présentiel. Les groupes de préparation au brevet, à la première et à la terminale sont prioritaires.
      </p>
      <p>
        Nos professeurs peuvent s'appuyer sur <Lien vers="/methode">la méthode de Boussole Maîtrise+</Lien>, une progression en spirale qui
        revient régulièrement sur l'essentiel.
      </p>
      {!etat.ouvert && <p className="info">Boussole Soutien Scolaire ouvre prochainement : les demandes ne sont pas encore ouvertes.</p>}

      <h2>Nos offres</h2>
      <ul className="offres-soutien">
        {[...OFFRES_FAMILLE, "abonnement-professeur"].map((code) => (
          <li key={code}>
            <h3>
              {OFFRES[code].titre}
              {!ouvertes.has(code) && <span className="doux petit"> — bientôt</span>}
            </h3>
            <p>{OFFRES[code].texte}</p>
          </li>
        ))}
      </ul>

      <h2>Nous contacter</h2>
      <div className="actions">
        {formulaires.famille ? <Lien vers="/soutien/famille">Je cherche un cours</Lien> : null}
        {formulaires.professeur ? <Lien vers="/soutien/professeur">Je suis professeur</Lien> : null}
      </div>
      {etat.ouvert && !formulaires.famille && !formulaires.professeur && (
        <p className="doux">Les formulaires ne sont pas encore ouverts. Revenez prochainement.</p>
      )}
      <p className="doux petit">
        Une offre « bientôt » peut déjà faire l'objet d'une demande : elle est notée et nous vous recontactons à son ouverture, sans
        engagement. <Lien vers="/soutien/donnees">Vos données</Lien>
      </p>
    </section>
  );
}

/** Information sur le traitement des données (RGPD, art. 13), affichée avant toute collecte. */
export function VosDonnees({ etat }) {
  return (
    <section className="carte" aria-labelledby="titre-donnees">
      <h1 id="titre-donnees">Vos données</h1>
      {etat.information ? (
        <InformationDonnees etat={etat} />
      ) : (
        <p>Les informations sur le traitement des données seront publiées à l'ouverture des demandes.</p>
      )}
    </section>
  );
}
