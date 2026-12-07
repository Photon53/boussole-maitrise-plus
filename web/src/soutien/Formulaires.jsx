// Issue #347 — Formulaires publics de Boussole Soutien Scolaire : famille et profil guidé du professeur (Claude)
// Sans compte. Information sur les données affichée avant l'envoi ; accord de prospection facultatif et distinct.
import { useState } from "react";
import { api } from "../api.js";
import { Erreur } from "../composants.jsx";
import { Lien } from "../navigation.js";
import { InformationDonnees } from "./Information.jsx";
import { FORMATS, MATIERES, MODALITES, OBJECTIFS, OFFRES, OFFRES_FAMILLE, STATUTS } from "./vocabulaire.js";

const COORDONNEES = { prenom: "", nom: "", email: "", telephone: "", ville: "", information_lue: false, prospection: false, site_web: "" };

/** Lit un fichier en base64 (sans l'en-tête « data: »), comme l'attend l'API. */
function lireBase64(fichier) {
  return new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resoudre(String(lecteur.result).split(",")[1] ?? "");
    lecteur.onerror = () => rejeter(new Error("Le fichier n'a pas pu être lu."));
    lecteur.readAsDataURL(fichier);
  });
}

function useValeurs(initial) {
  const [valeurs, setValeurs] = useState({ ...COORDONNEES, ...initial });
  const changer = (cle) => (e) => setValeurs((v) => ({ ...v, [cle]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const basculer = (cle, code) => () =>
    setValeurs((v) => ({ ...v, [cle]: v[cle].includes(code) ? v[cle].filter((c) => c !== code) : [...v[cle], code] }));
  return { valeurs, setValeurs, changer, basculer };
}

/** Envoi commun : champs vides retirés, piège à robots inclus, accusé de réception. */
function useEnvoi(chemin) {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [accuse, setAccuse] = useState(null);
  async function envoyer(corps) {
    if (envoi) return; // double clic
    setEnvoi(true);
    setErreur("");
    try {
      const propre = Object.fromEntries(Object.entries(corps).filter(([, v]) => v !== "" && v !== null));
      setAccuse(await api(chemin, { methode: "POST", corps: { site_web: "", ...propre } }));
    } catch (e) {
      setErreur(e.message);
    } finally {
      setEnvoi(false);
    }
  }
  return { envoi, erreur, accuse, envoyer };
}

function Ferme() {
  return (
    <section className="carte">
      <p>Ce formulaire n'est pas encore ouvert. Revenez prochainement.</p>
      <Lien vers="/soutien">Retour à Boussole Soutien Scolaire</Lien>
    </section>
  );
}

function Confirmation({ accuse }) {
  return (
    <section className="carte" aria-live="polite">
      <h1>Demande bien reçue</h1>
      <p>
        Votre référence : <strong>{accuse.reference}</strong>. Conservez-la : elle permet de suivre votre demande ou d'en demander la
        suppression.
      </p>
      {accuse.offre_ouverte === false ? (
        <p>Cette offre n'est pas encore ouverte : votre demande est notée et nous vous recontacterons à son ouverture, sans engagement.</p>
      ) : (
        <p>Nous vous recontactons dès que possible.</p>
      )}
      <Lien vers="/soutien">Retour à Boussole Soutien Scolaire</Lien>
    </section>
  );
}

function Coordonnees({ valeurs, changer, legende, ville }) {
  return (
    <fieldset>
      <legend>{legende}</legend>
      <label>
        Prénom (obligatoire)
        <input value={valeurs.prenom} onChange={changer("prenom")} required maxLength={60} autoComplete="given-name" />
      </label>
      <label>
        Nom (obligatoire)
        <input value={valeurs.nom} onChange={changer("nom")} required maxLength={80} autoComplete="family-name" />
      </label>
      <label>
        E-mail (obligatoire, pour vous répondre)
        <input type="email" value={valeurs.email} onChange={changer("email")} required maxLength={254} autoComplete="email" />
      </label>
      <label>
        Téléphone (facultatif)
        <input type="tel" value={valeurs.telephone} onChange={changer("telephone")} maxLength={30} autoComplete="tel" />
      </label>
      <label>
        {ville}
        <input value={valeurs.ville} onChange={changer("ville")} maxLength={80} autoComplete="address-level2" />
      </label>
      {/* Piège à robots : invisible et ignoré par les lecteurs d'écran ; une personne le laisse vide. */}
      <div aria-hidden="true" style={{ position: "absolute", left: "-10000px" }}>
        <label>
          Site web
          <input tabIndex={-1} autoComplete="off" value={valeurs.site_web} onChange={changer("site_web")} />
        </label>
      </div>
    </fieldset>
  );
}

function Cases({ legende, options, valeurs, basculer }) {
  return (
    <fieldset>
      <legend>{legende}</legend>
      {options.map(([code, texte]) => (
        <label key={code}>
          <input type="checkbox" checked={valeurs.includes(code)} onChange={basculer(code)} /> {texte}
        </label>
      ))}
    </fieldset>
  );
}

function Choix({ legende, nom, options, valeur, onChange }) {
  return (
    <fieldset>
      <legend>{legende}</legend>
      {options.map(([code, texte]) => (
        <label key={code}>
          <input type="radio" name={nom} checked={valeur === code} onChange={() => onChange(code)} /> {texte}
        </label>
      ))}
    </fieldset>
  );
}

/** Information, accord de lecture (obligatoire) et accord de prospection (facultatif, non coché). */
function Accords({ etat, parcours, valeurs, changer }) {
  return (
    <>
      <details className="carte" open>
        <summary>Comment nous utilisons ces informations</summary>
        <InformationDonnees etat={etat} parcours={parcours} />
      </details>
      <label>
        <input type="checkbox" checked={valeurs.information_lue} onChange={changer("information_lue")} /> J'ai lu comment ces informations
        sont utilisées et conservées (obligatoire).
      </label>
      <label>
        <input type="checkbox" checked={valeurs.prospection} onChange={changer("prospection")} /> J'accepte de recevoir l'offre de Boussole
        par e-mail (facultatif, retirable à tout moment).
      </label>
    </>
  );
}

export function FormulaireFamille({ etat }) {
  const { valeurs, setValeurs, changer, basculer } = useValeurs({
    eleve_prenom: "", classe: "", matieres: [], offre: "", format: "", modalite: "", objectif: "", frequence: "", disponibilites: "", message: "",
  });
  const { envoi, erreur, accuse, envoyer } = useEnvoi("/soutien/familles/demandes");
  const [manque, setManque] = useState("");
  if (!etat.formulaires?.famille) return <Ferme />;
  if (accuse) return <Confirmation accuse={accuse} />;
  const ouvertes = new Set(etat.offres_ouvertes ?? []);
  const choisir = (cle) => (code) => setValeurs((v) => ({ ...v, [cle]: code }));

  function soumettre(e) {
    e.preventDefault();
    const absent = [
      [valeurs.matieres.length, "au moins une matière"],
      [valeurs.offre, "ce que vous recherchez"],
      [valeurs.format, "le format"],
      [valeurs.modalite, "la modalité"],
      [valeurs.objectif, "l'objectif"],
      [valeurs.modalite !== "presentiel" || valeurs.ville, "votre ville ou code postal (cours en présentiel)"],
    ].find(([ok]) => !ok);
    setManque(absent ? `Indiquez ${absent[1]}.` : "");
    if (!absent) envoyer(valeurs);
  }

  return (
    <form className="carte" onSubmit={soumettre} aria-labelledby="titre-famille" noValidate>
      <h1 id="titre-famille">Je cherche un cours</h1>
      <Coordonnees valeurs={valeurs} changer={changer} legende="Vous, le parent ou l'adulte responsable" ville="Ville ou code postal (obligatoire en présentiel)" />
      <fieldset>
        <legend>L'élève</legend>
        <label>
          Prénom de l'élève (obligatoire, jamais son nom)
          <input value={valeurs.eleve_prenom} onChange={changer("eleve_prenom")} required maxLength={40} />
        </label>
        <label>
          Classe (obligatoire)
          <select value={valeurs.classe} onChange={changer("classe")} required>
            <option value="">Choisir…</option>
            {(etat.classes ?? []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <Cases legende="Matières (au moins une)" options={MATIERES} valeurs={valeurs.matieres} basculer={(c) => basculer("matieres", c)} />
      <Choix
        legende="Ce que vous recherchez"
        nom="offre"
        options={OFFRES_FAMILLE.map((code) => [code, `${OFFRES[code].titre}${ouvertes.has(code) ? "" : " (bientôt)"}`])}
        valeur={valeurs.offre}
        onChange={choisir("offre")}
      />
      <Choix legende="Format" nom="format" options={[...FORMATS, ["indifferent", "Peu importe"]]} valeur={valeurs.format} onChange={choisir("format")} />
      <Choix legende="Modalité" nom="modalite" options={[...MODALITES, ["indifferent", "Peu importe"]]} valeur={valeurs.modalite} onChange={choisir("modalite")} />
      <label>
        Objectif (obligatoire)
        <select value={valeurs.objectif} onChange={changer("objectif")} required>
          <option value="">Choisir…</option>
          {OBJECTIFS.map(([code, texte]) => (
            <option key={code} value={code}>
              {texte}
            </option>
          ))}
        </select>
      </label>
      <label>
        Fréquence souhaitée (facultatif)
        <input value={valeurs.frequence} onChange={changer("frequence")} maxLength={100} placeholder="Par exemple : une fois par semaine" />
      </label>
      <label>
        Disponibilités (facultatif)
        <textarea value={valeurs.disponibilites} onChange={changer("disponibilites")} maxLength={500} rows={2} />
      </label>
      <label>
        Message (facultatif)
        <textarea value={valeurs.message} onChange={changer("message")} maxLength={1000} rows={3} />
      </label>
      <p className="doux petit">Inutile d'indiquer votre adresse postale, des notes ou des informations de santé.</p>
      <Accords etat={etat} parcours="famille" valeurs={valeurs} changer={changer} />
      {manque && <Erreur message={manque} />}
      <Erreur message={erreur} />
      <div className="actions">
        <button type="submit" disabled={envoi || !valeurs.information_lue}>
          {envoi ? "Envoi…" : "Envoyer ma demande"}
        </button>
      </div>
    </form>
  );
}

// Profil guidé en trois étapes ; chaque étape vérifie ses champs avant la suivante.
const ETAPES = ["Vous", "Votre enseignement", "Votre profil"];

export function FormulaireProfesseur({ etat }) {
  const { valeurs, changer, basculer } = useValeurs({
    statut: "", matieres: [], niveaux: [], formats: [], modalites: [], zone_deplacement: "", disponibilites: "", tarif_horaire_souhaite: "",
    presentation: "", diplomes: "", experiences: "", approche: "", interet_methode: false,
  });
  const [etape, setEtape] = useState(0);
  const [manque, setManque] = useState("");
  const [cv, setCv] = useState(null);
  const { envoi, erreur, accuse, envoyer } = useEnvoi("/soutien/professeurs/profils");
  if (!etat.formulaires?.professeur) return <Ferme />;
  if (accuse) return <Confirmation accuse={accuse} />;

  const controles = [
    [
      [valeurs.prenom && valeurs.nom && valeurs.email, "vos prénom, nom et e-mail"],
      [valeurs.statut, "votre situation"],
    ],
    [
      [valeurs.matieres.length, "au moins une matière"],
      [valeurs.niveaux.length, "au moins un niveau"],
      [valeurs.formats.length, "au moins un format"],
      [valeurs.modalites.length, "au moins une modalité"],
      [!valeurs.modalites.includes("presentiel") || valeurs.zone_deplacement, "votre zone de déplacement (présentiel)"],
      [valeurs.disponibilites.trim().length >= 3, "vos disponibilités"],
    ],
    [
      [valeurs.presentation.trim().length >= 20, "une présentation d'au moins 20 caractères"],
      [valeurs.diplomes.trim().length >= 5, "vos diplômes"],
      [valeurs.experiences.trim().length >= 5, "vos expériences"],
      [valeurs.approche.trim().length >= 20, "votre approche pédagogique (au moins 20 caractères)"],
    ],
  ];
  function verifier() {
    const absent = controles[etape].find(([ok]) => !ok);
    setManque(absent ? `Indiquez ${absent[1]}.` : "");
    return !absent;
  }
  async function soumettre(e) {
    e.preventDefault();
    if (!verifier()) return;
    if (etape < ETAPES.length - 1) {
      setEtape(etape + 1);
      return;
    }
    let cv_base64 = null;
    if (cv) {
      try {
        cv_base64 = await lireBase64(cv);
      } catch (err) {
        setManque(err.message);
        return;
      }
    }
    envoyer({ ...valeurs, cv_base64 });
  }

  return (
    <form className="carte" onSubmit={soumettre} aria-labelledby="titre-professeur" noValidate>
      <h1 id="titre-professeur">Je suis professeur</h1>
      <p className="doux" aria-live="polite">
        Étape {etape + 1} sur {ETAPES.length} : {ETAPES[etape]}
      </p>
      {etape === 0 && (
        <>
          <Coordonnees valeurs={valeurs} changer={changer} legende="Vos coordonnées (jamais publiées)" ville="Ville ou code postal (facultatif)" />
          <Choix legende="Votre situation" nom="statut" options={STATUTS} valeur={valeurs.statut} onChange={(c) => changer("statut")({ target: { value: c } })} />
        </>
      )}
      {etape === 1 && (
        <>
          <Cases legende="Matières enseignées" options={MATIERES} valeurs={valeurs.matieres} basculer={(c) => basculer("matieres", c)} />
          <Cases legende="Niveaux" options={(etat.classes ?? []).map((c) => [c, c])} valeurs={valeurs.niveaux} basculer={(c) => basculer("niveaux", c)} />
          <Cases legende="Formats" options={FORMATS} valeurs={valeurs.formats} basculer={(c) => basculer("formats", c)} />
          <Cases legende="Modalités" options={MODALITES} valeurs={valeurs.modalites} basculer={(c) => basculer("modalites", c)} />
          {valeurs.modalites.includes("presentiel") && (
            <label>
              Zone de déplacement (obligatoire en présentiel, sans adresse)
              <input value={valeurs.zone_deplacement} onChange={changer("zone_deplacement")} maxLength={200} />
            </label>
          )}
          <label>
            Disponibilités (obligatoire)
            <textarea value={valeurs.disponibilites} onChange={changer("disponibilites")} maxLength={500} rows={2} />
          </label>
          <label>
            Tarif horaire souhaité en euros (facultatif, jamais publié)
            <input type="number" min="1" max="1000" step="0.01" value={valeurs.tarif_horaire_souhaite} onChange={changer("tarif_horaire_souhaite")} />
          </label>
        </>
      )}
      {etape === 2 && (
        <>
          <p className="doux petit">Ces éléments servent à préparer votre fiche, relue et validée par Boussole avant toute transmission à une famille.</p>
          <label>
            Présentation (au moins 20 caractères)
            <textarea value={valeurs.presentation} onChange={changer("presentation")} maxLength={1000} rows={3} />
          </label>
          <label>
            Formation et diplômes
            <textarea value={valeurs.diplomes} onChange={changer("diplomes")} maxLength={1500} rows={2} />
          </label>
          <label>
            Expériences d'enseignement
            <textarea value={valeurs.experiences} onChange={changer("experiences")} maxLength={2000} rows={3} />
          </label>
          <label>
            Approche pédagogique (au moins 20 caractères)
            <textarea value={valeurs.approche} onChange={changer("approche")} maxLength={1500} rows={3} />
          </label>
          <label>
            CV en PDF (facultatif, {etat.cv_taille_max_mo ?? 5} Mo au plus, jamais publié)
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => setCv(e.target.files?.[0] ?? null)} />
          </label>
          <label>
            <input type="checkbox" checked={valeurs.interet_methode} onChange={changer("interet_methode")} /> Je souhaite découvrir Boussole
            Maîtrise+ et la méthode spirale (facultatif).
          </label>
          <Accords etat={etat} parcours="professeur" valeurs={valeurs} changer={changer} />
        </>
      )}
      {manque && <Erreur message={manque} />}
      <Erreur message={erreur} />
      <div className="actions">
        {etape > 0 && (
          <button type="button" className="secondaire" onClick={() => (setManque(""), setEtape(etape - 1))}>
            Précédent
          </button>
        )}
        {etape < ETAPES.length - 1 ? (
          <button type="submit">Suivant</button>
        ) : (
          <button type="submit" disabled={envoi || !valeurs.information_lue}>
            {envoi ? "Envoi…" : "Envoyer mon profil"}
          </button>
        )}
      </div>
    </form>
  );
}
