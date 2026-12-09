// Issue #347 — Administration de Boussole Soutien Scolaire : demandes, fiches, mises en relation, règlements (Claude)
// Réservée au super administrateur : session de l'espace d'administration (jeton « admin », second facteur).
// Coordonnées et traitement général (statut, issue, effacement) : « Accueil et demandes ».
import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { Erreur } from "../composants.jsx";
import { Lien } from "../navigation.js";
import { lire } from "../stockage.js";
import { MATIERES, MODALITES, FORMATS, OBJECTIFS, OFFRES, STATUTS_FICHE, STATUTS_REGLEMENT, libelle } from "./vocabulaire.js";

const ONGLETS = [
  ["familles", "Demandes des familles"],
  ["professeurs", "Profils des professeurs"],
  ["formules", "Formules"],
];
const date = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR") : "—");
const matieres = (codes) => (codes ?? []).map((c) => libelle(MATIERES, c)).join(", ") || "—";

function useJeton() {
  const compte = lire("pkp.admin");
  return compte && compte.expire_le >= Date.now() ? compte.jeton : null;
}

/** Appel authentifié ; une session expirée est signalée une fois, sans boucle. */
function useAppel() {
  const jeton = useJeton();
  const [erreur, setErreur] = useState("");
  const appeler = useCallback(
    async (chemin, options = {}) => {
      setErreur("");
      try {
        return await api(chemin, { ...options, jeton });
      } catch (e) {
        setErreur(e.status === 401 ? "Session d'administration expirée : reconnectez-vous dans l'espace d'administration." : e.message);
        throw e;
      }
    },
    [jeton],
  );
  return { jeton, appeler, erreur, setErreur };
}

export default function Administration() {
  const { jeton } = useAppel();
  const [onglet, setOnglet] = useState("familles");
  if (!jeton)
    return (
      <section className="carte">
        <h1>Boussole Soutien Scolaire — administration</h1>
        <p>
          Réservé aux administrateurs. <Lien vers="/admin">Se connecter à l'espace d'administration</Lien>, puis revenir sur cette page.
        </p>
      </section>
    );
  return (
    <section className="carte" aria-labelledby="titre-admin-soutien">
      <h1 id="titre-admin-soutien">Boussole Soutien Scolaire — administration</h1>
      <div role="tablist" aria-label="Rubriques" className="actions">
        {ONGLETS.map(([code, texte]) => (
          <button key={code} type="button" role="tab" aria-selected={onglet === code} className={onglet === code ? "" : "secondaire"} onClick={() => setOnglet(code)}>
            {texte}
          </button>
        ))}
      </div>
      {onglet === "familles" && <Familles />}
      {onglet === "professeurs" && <Professeurs />}
      {onglet === "formules" && <Formules />}
    </section>
  );
}

function useListe(type) {
  const { appeler, erreur } = useAppel();
  const [liste, setListe] = useState(null);
  const recharger = useCallback(() => {
    appeler(`/soutien/admin/demandes?type=${type}`).then(setListe, () => setListe([]));
  }, [appeler, type]);
  useEffect(recharger, [recharger]);
  return { liste, recharger, erreur };
}

function Familles() {
  const { liste, recharger, erreur } = useListe("demande-famille");
  const professeurs = useListe("profil-professeur").liste ?? [];
  const [choisie, setChoisie] = useState(null);
  if (liste === null) return <p className="doux">Chargement…</p>;
  return (
    <>
      <Erreur message={erreur} />
      {liste.length === 0 ? (
        <p className="doux">Aucune demande pour l'instant.</p>
      ) : (
        <div className="tableau-defilant">
          <table>
            <caption>Demandes des familles, les plus récentes d'abord</caption>
            <thead>
              <tr>
                <th scope="col">Référence</th>
                <th scope="col">Reçue le</th>
                <th scope="col">Classe</th>
                <th scope="col">Matières</th>
                <th scope="col">Recherche</th>
                <th scope="col">Professeurs proposés</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((d) => (
                <tr key={d.reference}>
                  <td>
                    <button type="button" className="lien" onClick={() => setChoisie(d)}>
                      {d.reference}
                    </button>
                  </td>
                  <td>{date(d.cree_le)}</td>
                  <td>{d.classes.join(", ")}</td>
                  <td>{matieres(d.matieres)}</td>
                  <td>
                    {OFFRES[d.offre]?.titre ?? d.offre}
                    {d.offre_ouverte === false && <span className="doux"> (non ouverte)</span>}
                  </td>
                  <td>{d.propositions.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {choisie && (
        <DetailFamille
          key={choisie.reference}
          resume={choisie}
          fichesValidees={professeurs.filter((p) => p.fiche_statut === "validee")}
          onChange={recharger}
        />
      )}
    </>
  );
}

function DetailFamille({ resume, fichesValidees, onChange }) {
  const { appeler, erreur } = useAppel();
  const [detail, setDetail] = useState(null);
  const [propositions, setPropositions] = useState(resume.propositions);
  const [message, setMessage] = useState("");
  useEffect(() => {
    appeler(`/admin/accueil/demandes/${resume.id}`).then(setDetail, () => {});
  }, [appeler, resume.id]);
  const x = detail?.details ?? {};

  async function proposer(e) {
    e.preventDefault();
    try {
      const r = await appeler(`/soutien/admin/familles/${resume.reference}/propositions`, { methode: "PUT", corps: { fiches: propositions } });
      setMessage(`${r.propositions.length} fiche(s) proposée(s).`);
      onChange();
    } catch {
      setMessage("");
    }
  }

  return (
    <section className="carte" aria-label={`Demande ${resume.reference}`}>
      <h2>Demande {resume.reference}</h2>
      <Erreur message={erreur} />
      {detail && (
        <dl>
          <dt>Contact</dt>
          <dd>
            {detail.prenom} {detail.nom} — {detail.email}
            {detail.telephone ? ` — ${detail.telephone}` : ""}
          </dd>
          <dt>Élève</dt>
          <dd>
            {x.eleve?.prenom} ({x.eleve?.classe})
          </dd>
          <dt>Besoin</dt>
          <dd>
            {matieres(x.matieres)} · {x.format === "indifferent" ? "format indifférent" : libelle(FORMATS, x.format)} ·{" "}
            {x.modalite === "indifferent" ? "modalité indifférente" : libelle(MODALITES, x.modalite)}
            {x.ville ? ` (${x.ville})` : ""} · {libelle(OBJECTIFS, x.objectif)}
          </dd>
          {(x.frequence || x.disponibilites) && (
            <>
              <dt>Fréquence et disponibilités</dt>
              <dd>{[x.frequence, x.disponibilites].filter(Boolean).join(" — ")}</dd>
            </>
          )}
          {detail.message && (
            <>
              <dt>Message</dt>
              <dd>{detail.message}</dd>
            </>
          )}
          <dt>Offre Boussole</dt>
          <dd>{x.prospection?.accord ? `accord donné le ${date(x.prospection.le)}` : "pas d'accord : aucun envoi commercial"}</dd>
        </dl>
      )}
      <form onSubmit={proposer}>
        <fieldset>
          <legend>Professeurs proposés (fiches validées seulement)</legend>
          {fichesValidees.length === 0 && <p className="doux">Aucune fiche validée pour l'instant.</p>}
          {fichesValidees.map((p) => (
            <label key={p.reference}>
              <input
                type="checkbox"
                checked={propositions.includes(p.reference)}
                onChange={() => setPropositions((l) => (l.includes(p.reference) ? l.filter((r) => r !== p.reference) : [...l, p.reference]))}
              />{" "}
              {p.reference} — {matieres(p.matieres)} — {p.classes.join(", ")}
            </label>
          ))}
        </fieldset>
        <div className="actions">
          <button type="submit">Enregistrer les propositions</button>
        </div>
        {message && <p role="status">{message}</p>}
      </form>
      <Reglements reference={resume.reference} offres={["cours-boussole", "abonnement-famille"]} />
    </section>
  );
}

function Professeurs() {
  const { liste, recharger, erreur } = useListe("profil-professeur");
  const [choisi, setChoisi] = useState(null);
  if (liste === null) return <p className="doux">Chargement…</p>;
  return (
    <>
      <Erreur message={erreur} />
      {liste.length === 0 ? (
        <p className="doux">Aucun profil pour l'instant.</p>
      ) : (
        <div className="tableau-defilant">
          <table>
            <caption>Profils des professeurs, les plus récents d'abord</caption>
            <thead>
              <tr>
                <th scope="col">Référence</th>
                <th scope="col">Reçu le</th>
                <th scope="col">Matières</th>
                <th scope="col">Niveaux</th>
                <th scope="col">Fiche</th>
              </tr>
            </thead>
            <tbody>
              {liste.map((p) => (
                <tr key={p.reference}>
                  <td>
                    <button type="button" className="lien" onClick={() => setChoisi(p)}>
                      {p.reference}
                    </button>
                  </td>
                  <td>{date(p.cree_le)}</td>
                  <td>{matieres(p.matieres)}</td>
                  <td>{p.classes.join(", ")}</td>
                  <td>{STATUTS_FICHE[p.fiche_statut] ?? p.fiche_statut}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {choisi && <DetailProfesseur key={choisi.reference} reference={choisi.reference} onChange={recharger} />}
    </>
  );
}

const CHAMPS_TEXTE = [
  ["nom_affiche", "Nom affiché", 80, 1],
  ["presentation", "Présentation", 1000, 3],
  ["diplomes", "Diplômes", 1500, 2],
  ["experiences", "Expériences", 2000, 3],
  ["approche", "Approche pédagogique", 1500, 3],
  ["disponibilites", "Disponibilités", 500, 2],
  ["zone_deplacement", "Zone de déplacement (présentiel)", 200, 1],
];

function DetailProfesseur({ reference, onChange }) {
  const { jeton, appeler, erreur } = useAppel();
  const [fiche, setFiche] = useState(null);
  const [motif, setMotif] = useState("");
  const [texte, setTexte] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    appeler(`/soutien/admin/fiches/${reference}`).then(setFiche, () => {});
  }, [appeler, reference]);
  if (!fiche) return <Erreur message={erreur} />;
  const changer = (cle) => (e) => setFiche((f) => ({ ...f, fiche: { ...f.fiche, [cle]: e.target.value } }));

  async function agir(chemin, options, succes) {
    try {
      setFiche(await appeler(chemin, options));
      setMessage(succes);
      setTexte("");
      onChange();
    } catch {
      setMessage("");
    }
  }
  async function afficherTexte() {
    const r = await fetch(`/api/soutien/admin/fiches/${reference}/texte`, { headers: { Authorization: `Bearer ${jeton}` } });
    setTexte(r.ok ? await r.text() : "");
  }

  const contenu = fiche.fiche;
  const corps = { ...contenu, zone_deplacement: contenu.zone_deplacement || null };
  return (
    <section className="carte" aria-label={`Fiche ${reference}`}>
      <h2>
        Fiche {reference} — {STATUTS_FICHE[fiche.statut]}
      </h2>
      <p className="doux petit">
        Matières : {matieres(contenu.matieres)} · Niveaux : {(contenu.niveaux ?? []).join(", ")} · Formats :{" "}
        {(contenu.formats ?? []).map((c) => libelle(FORMATS, c)).join(", ")} · Modalités :{" "}
        {(contenu.modalites ?? []).map((c) => libelle(MODALITES, c)).join(", ")}. Coordonnées, CV et tarif : « Accueil et demandes »
        (jamais dans la fiche).
      </p>
      {fiche.statut === "a-corriger" && fiche.motif && <p className="info">À corriger : {fiche.motif}</p>}
      <form onSubmit={(e) => (e.preventDefault(), agir(`/soutien/admin/fiches/${reference}`, { methode: "PUT", corps }, "Fiche enregistrée, à valider de nouveau."))}>
        {CHAMPS_TEXTE.filter(([cle]) => cle !== "zone_deplacement" || (contenu.modalites ?? []).includes("presentiel")).map(([cle, etiquette, max, lignes]) => (
          <label key={cle}>
            {etiquette}
            {lignes === 1 ? (
              <input value={contenu[cle] ?? ""} onChange={changer(cle)} maxLength={max} />
            ) : (
              <textarea value={contenu[cle] ?? ""} onChange={changer(cle)} maxLength={max} rows={lignes} />
            )}
          </label>
        ))}
        <div className="actions">
          <button type="submit" className="secondaire">
            Enregistrer les corrections
          </button>
          <button type="button" onClick={() => agir(`/soutien/admin/fiches/${reference}/decision`, { methode: "POST", corps: { decision: "valider" } }, "Fiche validée.")}>
            Valider la fiche
          </button>
        </div>
      </form>
      <label>
        Ce qui est à corriger
        <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={500} />
      </label>
      <div className="actions">
        <button
          type="button"
          className="secondaire"
          disabled={!motif.trim()}
          onClick={() => agir(`/soutien/admin/fiches/${reference}/decision`, { methode: "POST", corps: { decision: "a-corriger", motif } }, "Fiche renvoyée à corriger.")}
        >
          Renvoyer à corriger
        </button>
        {fiche.statut === "validee" && (
          <button type="button" className="secondaire" onClick={afficherTexte}>
            Afficher le texte à transmettre
          </button>
        )}
      </div>
      {texte && (
        <label>
          Texte de la fiche validée, à copier pour une famille
          <textarea readOnly value={texte} rows={12} />
        </label>
      )}
      {message && <p role="status">{message}</p>}
      <Erreur message={erreur} />
      <Reglements reference={reference} offres={["abonnement-professeur"]} />
    </section>
  );
}

/** Règlements d'une demande : lien de paiement d'une formule, puis suivi manuel. */
function Reglements({ reference, offres }) {
  const { appeler, erreur } = useAppel();
  const [reglements, setReglements] = useState([]);
  const [formules, setFormules] = useState([]);
  const [formule, setFormule] = useState("");
  const [alertes, setAlertes] = useState([]);
  const [references, setReferences] = useState({});
  const recharger = useCallback(() => {
    appeler(`/soutien/admin/demandes/${reference}/reglements`).then(setReglements, () => {});
  }, [appeler, reference]);
  useEffect(() => {
    recharger();
    appeler("/soutien/admin/formules").then((l) => setFormules(l.filter((f) => offres.includes(f.formule.offre))), () => {});
  }, [appeler, recharger, offres.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  async function envoyer() {
    try {
      const r = await appeler(`/soutien/admin/demandes/${reference}/reglements`, { methode: "POST", corps: { formule } });
      setAlertes(r.alertes);
      recharger();
    } catch {
      setAlertes([]);
    }
  }
  async function changer(id, statut) {
    const corps = statut === "paye" ? { statut, reference_externe: references[id] ?? "" } : { statut };
    try {
      await appeler(`/soutien/admin/demandes/${reference}/reglements/${id}`, { methode: "POST", corps });
      recharger();
    } catch {
      // message affiché par useAppel
    }
  }

  return (
    <section aria-label="Règlements">
      <h3>Règlements</h3>
      {formules.length === 0 ? (
        <p className="doux">Aucune formule paramétrée pour cette offre.</p>
      ) : (
        <div className="actions">
          <label>
            Formule
            <select value={formule} onChange={(e) => setFormule(e.target.value)}>
              <option value="">Choisir…</option>
              {formules.map(({ formule: f, utilisable, obstacles }) => (
                <option key={f.code} value={f.code} disabled={!utilisable} title={obstacles.join(" ")}>
                  {f.libelle ?? f.code} — {f.prix ?? "prix à définir"} — mode {f.mode === "test" ? "test" : "réel"}
                  {utilisable ? "" : " (indisponible)"}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={!formule} onClick={envoyer}>
            Obtenir le lien de paiement
          </button>
        </div>
      )}
      {alertes.map((a) => (
        <p key={a} className="info" role="alert">
          {a}
        </p>
      ))}
      <Erreur message={erreur} />
      {reglements.length > 0 && (
        <ul>
          {reglements.map((r) => (
            <li key={r.id}>
              {r.formule} ({r.mode === "test" ? "test" : "réel"}) — {STATUTS_REGLEMENT[r.statut]} le {date(r.maj_le)}
              {r.reference_externe ? ` — réf. ${r.reference_externe}` : ""}
              {r.statut === "lien-envoye" && (
                <>
                  <br />
                  <label>
                    Lien à transmettre
                    <input readOnly value={r.lien} />
                  </label>
                  <label>
                    Référence du paiement
                    <input value={references[r.id] ?? ""} onChange={(e) => setReferences((m) => ({ ...m, [r.id]: e.target.value }))} maxLength={100} />
                  </label>
                  <button type="button" disabled={!(references[r.id] ?? "").trim()} onClick={() => changer(r.id, "paye")}>
                    Noter payé
                  </button>{" "}
                  <button type="button" className="secondaire" onClick={() => changer(r.id, "annule")}>
                    Annuler
                  </button>
                </>
              )}
              {r.statut === "paye" && (
                <>
                  {" "}
                  <button type="button" className="secondaire" onClick={() => changer(r.id, "rembourse")}>
                    Noter remboursé
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Formules() {
  const { appeler, erreur } = useAppel();
  const [formules, setFormules] = useState(null);
  useEffect(() => {
    appeler("/soutien/admin/formules").then(setFormules, () => setFormules([]));
  }, [appeler]);
  if (formules === null) return <p className="doux">Chargement…</p>;
  return (
    <>
      <Erreur message={erreur} />
      <p className="doux petit">
        Formules réglées sur le serveur (BOUSSOLE_SOUTIEN_FORMULES). Le mode réel reste fermé sans l'autorisation du propriétaire et les
        prérequis commerciaux et juridiques.
      </p>
      {formules.length === 0 ? (
        <p className="doux">Aucune formule paramétrée.</p>
      ) : (
        <div className="tableau-defilant">
          <table>
            <caption>Formules payantes</caption>
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Offre</th>
                <th scope="col">Prix</th>
                <th scope="col">Mode</th>
                <th scope="col">Disponible</th>
              </tr>
            </thead>
            <tbody>
              {formules.map(({ formule: f, utilisable, obstacles }) => (
                <tr key={f.code}>
                  <td>{f.libelle ? `${f.libelle} (${f.code})` : f.code}</td>
                  <td>{OFFRES[f.offre]?.titre ?? f.offre}</td>
                  <td>{f.prix ?? "à définir"}</td>
                  <td>{f.mode === "test" ? "test" : "réel"}</td>
                  <td>{utilisable ? "oui" : obstacles.join(" ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
