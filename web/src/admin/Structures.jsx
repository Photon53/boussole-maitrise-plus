// Issue #294 — Écran de création et de gestion des structures (Claude)
import { useEffect, useState } from "react";
import { ApiError, telechargerFichier } from "../api.js";
import { Erreur } from "../composants.jsx";
import { useApi } from "../enseignant/useApi.js";
import { DOMAINES_PAR_DEFAUT } from "./Qualifications.jsx";
import ChoixGardes from "./ChoixGardes.jsx";
import RolesStructure from "./RolesStructure.jsx";
import { formaterDate } from "../ui/Cadre.jsx";

/** Code technique proposé à partir du nom : minuscules sans accent, chiffres et tirets (règle de l'API, #288). */
export function codeDepuisNom(nom) {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 30)
    .replace(/-+$/, "");
}

const CODE_VALIDE = /^[a-z0-9][a-z0-9-]{1,29}$/;

// Issue #296 : l'offre d'une structure est un ensemble de « domaine|niveau » (Maths collège 6e, Anglais lycée 2nde…).
const cle = (domaine, niveau) => `${domaine}|${niveau}`;
const versEnsemble = (offre) => new Set(offre.map((o) => cle(o.domaine, o.niveau)));
const versListe = (ensemble) =>
  [...ensemble].map((k) => {
    const [domaine, niveau] = k.split("|");
    return { domaine, niveau };
  });
// RGPD-5 bis : type de structure, affiché sous le code (« association » par défaut, non répété).
const TYPES = { etablissement: "établissement", independant: "professeur indépendant", online: "élèves sans professeur" };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Matières et niveaux : une ligne par domaine pédagogique, une case par niveau. Les domaines viennent de l'API :
 * une matière ajoutée plus tard apparaît ici sans changement de code. */
export function ChoixOffre({ domaines, valeur, onChange, occupes = new Set(), legende = "Matières et niveaux proposés" }) {
  function basculer(k, coche) {
    const suivant = new Set(valeur);
    if (coche) suivant.add(k);
    else suivant.delete(k);
    onChange(suivant);
  }

  function toutLeDomaine(d, coche) {
    const suivant = new Set(valeur);
    for (const n of d.niveaux) {
      const k = cle(d.code, n);
      if (coche) suivant.add(k);
      else if (!occupes.has(k)) suivant.delete(k);
    }
    onChange(suivant);
  }

  return (
    <fieldset className="choix-chapitres">
      <legend>{legende}</legend>
      <div className="tableau-defilant">
        <table className="grille-qualifications">
          <tbody>
            {domaines.map((d) => {
              const coches = d.niveaux.filter((n) => valeur.has(cle(d.code, n)));
              return (
                <tr key={d.code}>
                  <th scope="row">
                    {d.libelle}
                    {!d.actif && <div className="aide">pas encore activé</div>}
                  </th>
                  <td>
                    <label className="case">
                      <input
                        type="checkbox"
                        aria-label={`${d.libelle} : tous les niveaux`}
                        checked={coches.length === d.niveaux.length}
                        ref={(el) => el && (el.indeterminate = coches.length > 0 && coches.length < d.niveaux.length)}
                        onChange={(e) => toutLeDomaine(d, e.target.checked)}
                      />
                      Tous
                    </label>
                  </td>
                  <td>
                    <div className="offre-niveaux" role="group" aria-label={`Niveaux de ${d.libelle}`}>
                      {d.niveaux.map((n) => {
                        const k = cle(d.code, n);
                        const occupe = occupes.has(k);
                        return (
                          <label key={n} className="case" title={occupe ? "Des classes ou des groupes actifs y sont rattachés" : undefined}>
                            <input
                              type="checkbox"
                              aria-label={`${d.libelle} ${n}`}
                              checked={valeur.has(k)}
                              disabled={occupe && valeur.has(k)}
                              onChange={(e) => basculer(k, e.target.checked)}
                            />
                            {n}
                          </label>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="aide">
        Une classe ou un groupe ne se crée que dans une matière et un niveau cochés. Un niveau qui a encore des classes ou des
        groupes actifs ne peut pas être décoché.
      </p>
    </fieldset>
  );
}

/** Résumé lisible de l'offre : « Maths collège : 6e, 5e (2 classes) ». */
function ResumeOffre({ offre, domaines }) {
  const lignes = domaines
    .map((d) => {
      const siens = offre.filter((o) => o.domaine === d.code);
      if (!siens.length) return null;
      const niveaux = d.niveaux.filter((n) => siens.some((o) => o.niveau === n));
      const nb = siens.reduce((t, o) => t + (o.nb ?? 0), 0);
      return { d, niveaux, nb };
    })
    .filter(Boolean);
  if (!lignes.length) return <span className="doux">Aucune</span>;
  return (
    <ul className="liste-simple">
      {lignes.map(({ d, niveaux, nb }) => (
        <li key={d.code}>
          <strong>{d.libelle}</strong> : {niveaux.length === d.niveaux.length ? "tous les niveaux" : niveaux.join(", ")}
          {nb > 0 && <span className="doux"> ({pluriel(nb, d.matiere === "anglais" ? "groupe" : "classe")})</span>}
        </li>
      ))}
    </ul>
  );
}

/** Associations et établissements (#288, #294, #296) : le super administrateur les crée avec leurs matières et
 * leurs niveaux, les renomme, les désactive. Rien n'est supprimé ; une structure désactivée n'accepte plus de
 * nouvelle classe ni de nouveau groupe. */
const LIBELLES_PURGE = {
  classes: "classes", groupes_anglais: "groupes d'anglais", inscriptions_eleves: "inscriptions d'élèves", seances: "séances",
  enfants_inscrits_seulement_ici: "enfants inscrits seulement ici", familles_seulement_ici: "familles seulement ici",
  enfants_aussi_ailleurs: "enfants inscrits aussi ailleurs", familles_aussi_ailleurs: "familles présentes aussi ailleurs",
  membres_aussi_ailleurs: "membres de l'équipe présents aussi ailleurs",
  membres_seulement_ici: "membres de l'équipe seulement ici", professeurs_seulement_ici: "dont professeurs",
};

// RGPD-5 bis : catégories du choix « Qui garder ? » (ChoixGardes.jsx).
const LIBELLES_CHOIX = { professeurs: "Professeurs et équipe", eleves: "Élèves", parents: "Parents" };

function ListePurge({ titre, valeurs }) {
  return (
    <>
      <h4>{titre}</h4>
      <ul>
        {Object.entries(valeurs).map(([cle, n]) => <li key={cle}>{n} {LIBELLES_PURGE[cle] ?? cle}</li>)}
      </ul>
    </>
  );
}

/** Issue #288 : rapport de simulation de purge d'une structure. Rien n'est supprimé : la purge réelle se fait en deux
 * temps (quarantaine de 30 jours, puis suppression définitive validée ; RGPD-5). */
export function RapportPurge({ rapport }) {
  return (
    <div role="region" aria-label={`Simulation de purge de ${rapport.association.nom}`}>
      <p className="info">Simulation : rien n'a été supprimé.</p>
      <ListePurge titre="Serait supprimé" valeurs={rapport.supprimes} />
      <ListePurge titre="Serait seulement détaché (partagé avec une autre structure)" valeurs={rapport.detaches} />
      <ListePurge titre="À décider" valeurs={rapport.a_decider} />
      {rapport.choix && (
        <>
          <h4>Selon le choix « Qui garder ? »</h4>
          <ul>
            {Object.entries(rapport.choix).map(([cle, { gardes, supprimes }]) => (
              <li key={cle}>{LIBELLES_CHOIX[cle] ?? cle} : {gardes} gardé{gardes > 1 ? "s" : ""}, {supprimes} supprimé{supprimes > 1 ? "s" : ""}</li>
            ))}
          </ul>
        </>
      )}
      <p className="aide">Conservé : {rapport.conserve.join(", ")}.</p>
    </div>
  );
}

export default function Structures({ jeton, onExpire, domaines = DOMAINES_PAR_DEFAUT }) {
  const { appeler, erreur } = useApi(jeton, onExpire);
  const [liste, setListe] = useState(null);
  const [message, setMessage] = useState(null);
  const [nom, setNom] = useState("");
  const [code, setCode] = useState("");
  const [codeModifie, setCodeModifie] = useState(false);
  const [offre, setOffre] = useState(() => new Set());
  const [envoi, setEnvoi] = useState(false);
  const [edition, setEdition] = useState(null); // { code, offre: Set }
  const [roles, setRoles] = useState(null); // Issue #313 : code de la structure dont l'équipe est ouverte
  const [simulation, setSimulation] = useState(null); // Issue #288 : rapport de simulation de purge affiché
  const [choixGardes, setChoixGardes] = useState(null); // RGPD-5 bis : code de la structure dont le choix est ouvert

  // Issue #288 (RGPD-4) : toutes les données de la structure, en JSON ; accès journalisé par l'API.
  async function exporter(s) {
    setMessage(null);
    try {
      await telechargerFichier(`/admin/structures/${s.code}/export`, jeton, `boussole-association-${s.code}.json`);
      setMessage(`Données de « ${s.nom} » exportées.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onExpire();
      else setMessage(err.message);
    }
  }

  async function simuler(s) {
    setMessage(null);
    try {
      setSimulation(await appeler(`/admin/structures/${s.code}/purge/simulation`));
    } catch {
      // erreur déjà affichée
    }
  }

  useEffect(() => {
    appeler("/admin/structures").then(setListe, () => {});
  }, [appeler]);

  const remplacer = (s) => setListe((l) => l.map((x) => (x.code === s.code ? s : x)));
  const codeEnvoye = codeModifie ? code : codeDepuisNom(nom);

  async function creer(e) {
    e.preventDefault();
    setMessage(null);
    setEnvoi(true);
    try {
      const s = await appeler("/admin/structures", {
        methode: "POST",
        corps: { code: codeEnvoye, nom: nom.trim(), offre: versListe(offre) },
      });
      setListe((l) => [...(l ?? []), s].sort((a, b) => a.nom.localeCompare(b.nom, "fr")));
      setMessage(`« ${s.nom} » est créée (code ${s.code}). Rattachez-y les professeurs depuis « Équipe ».`);
      setNom("");
      setCode("");
      setCodeModifie(false);
      setOffre(new Set());
    } catch {
      // erreur déjà affichée (code déjà pris : 409)
    } finally {
      setEnvoi(false);
    }
  }

  async function modifier(s, corps, succes) {
    setMessage(null);
    try {
      const maj = await appeler(`/admin/structures/${s.code}`, { methode: "PATCH", corps });
      remplacer(maj);
      setMessage(succes(maj));
      return true;
    } catch {
      return false; // erreur déjà affichée
    }
  }

  function renommer(s) {
    const nouveau = window.prompt(`Nouveau nom de « ${s.nom} » :`, s.nom);
    if (!nouveau || !nouveau.trim() || nouveau.trim() === s.nom) return;
    modifier(s, { nom: nouveau.trim() }, (maj) => `Renommée en « ${maj.nom} ».`);
  }

  function basculer(s) {
    if (s.active &&
        !window.confirm(`Désactiver « ${s.nom} » ? Plus aucune nouvelle classe ni nouveau groupe n'y sera créé, et ses administrateurs et gestionnaires perdent leurs droits. Rien n'est supprimé.`)) return;
    modifier(s, { active: !s.active }, (maj) => `« ${maj.nom} » ${maj.active ? "est réactivée" : "est désactivée"}.`);
  }

  // RGPD-5 : quarantaine (après l'export), levée, puis suppression définitive ; le code est ressaisi à chaque étape.
  async function etapePurge(s, chemin, question, succes) {
    const saisie = window.prompt(`${question}\n\nSaisissez le code de l'association (${s.code}) pour confirmer :`);
    if (saisie === null) return;
    setMessage(null);
    try {
      const reponse = await appeler(`/admin/structures/${s.code}/${chemin}`, { methode: "POST", corps: { confirmation: saisie.trim() } });
      if (chemin === "purge") {
        const liste = await appeler("/admin/structures");
        setListe(liste);
      } else {
        remplacer(reponse);
      }
      setMessage(succes);
    } catch {
      // erreur déjà affichée (export manquant, délai non écoulé, code erroné)
    }
  }

  async function enregistrerOffre(s) {
    if (await modifier(s, { offre: versListe(edition.offre) }, (maj) => `Matières et niveaux de « ${maj.nom} » enregistrés.`)) {
      setEdition(null);
    }
  }

  return (
    <section className="carte" aria-labelledby="titre-structures">
      <h2 id="titre-structures">Structures</h2>
      <p className="doux">
        Chaque structure (association, collège ou lycée partenaire) a ses propres professeurs, classes, élèves et familles :
        elle ne voit rien des autres. Elle ne propose que les matières et les niveaux cochés. Les contenus et les validateurs
        restent communs.
      </p>
      {message && <p className="succes" role="status">{message}</p>}
      <Erreur message={erreur} />
      {liste === null ? (
        <p className="doux">Chargement…</p>
      ) : liste.length === 0 ? (
        <p className="doux">Aucune structure.</p>
      ) : (
        <div className="tableau-defilant">
          <table>
            <thead>
              <tr>
                <th>Nom</th>
                <th>Matières et niveaux</th>
                <th className="nombre">Équipe</th>
                <th className="nombre">Classes et groupes</th>
                <th>État</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {liste.map((s) => {
                const enEdition = edition?.code === s.code;
                return [
                  <tr key={s.code} className={s.active ? "" : "estompe"}>
                    <td>
                      <strong>{s.nom}</strong>
                      <div className="doux"><code>{s.code}</code>{TYPES[s.type] ? ` · ${TYPES[s.type]}` : ""}</div>
                    </td>
                    <td><ResumeOffre offre={s.offre ?? []} domaines={domaines} /></td>
                    <td className="nombre">{s.nb_membres}</td>
                    <td className="nombre">{s.nb_classes + s.nb_groupes_anglais}</td>
                    <td>
                      {s.purgee_le
                        ? `Données supprimées le ${formaterDate(s.purgee_le)}`
                        : s.quarantaine_le
                          ? `En quarantaine : suppression possible à partir du ${formaterDate(s.suppression_possible_le)}`
                          : s.active ? "Active" : "Désactivée"}
                    </td>
                    <td>
                      <button
                        className="secondaire"
                        aria-expanded={enEdition}
                        onClick={() => {
                          setRoles(null);
                          setEdition(enEdition ? null : { code: s.code, offre: versEnsemble(s.offre ?? []) });
                        }}
                        aria-label={`Matières et niveaux de ${s.nom}`}
                      >
                        Matières et niveaux
                      </button>{" "}
                      <button
                        className="secondaire"
                        aria-expanded={roles === s.code}
                        onClick={() => {
                          setEdition(null);
                          setRoles(roles === s.code ? null : s.code);
                        }}
                        aria-label={`Équipe et rôles de ${s.nom}`}
                      >
                        Équipe et rôles
                      </button>{" "}
                      <button className="secondaire" onClick={() => renommer(s)} aria-label={`Renommer ${s.nom}`}>
                        Renommer
                      </button>{" "}
                      {!s.quarantaine_le && !s.purgee_le && (
                        <>
                          <button className="secondaire" onClick={() => basculer(s)} aria-label={`${s.active ? "Désactiver" : "Réactiver"} ${s.nom}`}>
                            {s.active ? "Désactiver" : "Réactiver"}
                          </button>{" "}
                        </>
                      )}
                      <button className="secondaire" onClick={() => exporter(s)} aria-label={`Exporter les données de ${s.nom}`}>
                        Exporter
                      </button>{" "}
                      <button className="secondaire" onClick={() => simuler(s)} aria-label={`Simuler la purge de ${s.nom}`}>
                        Simuler la purge
                      </button>
                      {!s.purgee_le && !s.quarantaine_le && s.type !== "online" && (
                        <>
                          {" "}
                          <button
                            className="danger"
                            onClick={() => etapePurge(s, "quarantaine",
                              `Mettre « ${s.nom} » en quarantaine ? Ses classes et groupes sont archivés, ses comptes et familles suspendus. Rien n'est supprimé ; la suppression définitive pourra être validée dans 30 jours. Exportez d'abord ses données.`,
                              `« ${s.nom} » est en quarantaine pour 30 jours.`)}
                            aria-label={`Mettre ${s.nom} en quarantaine`}
                          >
                            Mettre en quarantaine
                          </button>
                        </>
                      )}
                      {s.quarantaine_le && !s.purgee_le && (
                        <>
                          {" "}
                          <button
                            className="secondaire"
                            onClick={() => setChoixGardes(choixGardes === s.code ? null : s.code)}
                            aria-expanded={choixGardes === s.code}
                            aria-label={`Choisir qui garder de ${s.nom}`}
                          >
                            Qui garder ?
                          </button>{" "}
                          <button
                            className="secondaire"
                            onClick={() => etapePurge(s, "quarantaine/levee", `Lever la quarantaine de « ${s.nom} » ? Tout est rétabli comme avant.`, `La quarantaine de « ${s.nom} » est levée.`)}
                            aria-label={`Lever la quarantaine de ${s.nom}`}
                          >
                            Lever la quarantaine
                          </button>{" "}
                          <button
                            className="danger"
                            disabled={new Date(s.suppression_possible_le) > new Date()}
                            onClick={() => etapePurge(s, "purge",
                              `Supprimer DÉFINITIVEMENT les données de « ${s.nom} » ? Ses classes et groupes, et les élèves, familles et comptes qui n'appartiennent qu'à elle, sauf ceux choisis dans « Qui garder ? ». Action irréversible.`,
                              `Les données de « ${s.nom} » sont supprimées.`)}
                            aria-label={`Supprimer définitivement les données de ${s.nom}`}
                          >
                            Supprimer définitivement
                          </button>
                        </>
                      )}
                    </td>
                  </tr>,
                  enEdition && (
                    <tr key={`${s.code}-offre`}>
                      <td colSpan={6}>
                        <ChoixOffre
                          domaines={domaines}
                          valeur={edition.offre}
                          onChange={(o) => setEdition({ ...edition, offre: o })}
                          occupes={new Set((s.offre ?? []).filter((o) => o.nb > 0).map((o) => cle(o.domaine, o.niveau)))}
                          legende={`Matières et niveaux de ${s.nom}`}
                        />
                        <button onClick={() => enregistrerOffre(s)} disabled={edition.offre.size === 0}>
                          Enregistrer
                        </button>{" "}
                        <button className="secondaire" onClick={() => setEdition(null)}>Annuler</button>
                      </td>
                    </tr>
                  ),
                  simulation?.association.code === s.code && (
                    <tr key={`${s.code}-purge`}>
                      <td colSpan={6}>
                        <RapportPurge rapport={simulation} />
                        <button className="secondaire" onClick={() => setSimulation(null)}>Fermer</button>
                      </td>
                    </tr>
                  ),
                  choixGardes === s.code && s.quarantaine_le && !s.purgee_le && (
                    <tr key={`${s.code}-gardes`}>
                      <td colSpan={6}>
                        <ChoixGardes structure={s} appeler={appeler} onMessage={setMessage} />
                        <button className="secondaire" onClick={() => setChoixGardes(null)}>Fermer</button>
                      </td>
                    </tr>
                  ),
                  roles === s.code && (
                    <tr key={`${s.code}-roles`}>
                      <td colSpan={6}>
                        <RolesStructure structure={s} appeler={appeler} onMessage={setMessage} />
                        <button className="secondaire" onClick={() => setRoles(null)}>Fermer</button>
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}

      <h3>Nouvelle structure</h3>
      <form onSubmit={creer}>
        <div className="ligne-champs">
          <label>
            Nom
            <input
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              required
              maxLength={120}
              placeholder="Ex. : Collège Jean-Moulin, Association Les Ateliers"
            />
          </label>
          <label>
            Code
            <input
              value={codeEnvoye}
              onChange={(e) => {
                setCodeModifie(true);
                setCode(e.target.value.toLowerCase());
              }}
              required
              minLength={2}
              maxLength={30}
              pattern="[a-z0-9][a-z0-9\-]*"
              aria-describedby="aide-code-structure"
            />
          </label>
        </div>
        <p className="aide" id="aide-code-structure">
          Le code est l'identifiant technique, définitif : minuscules, chiffres et tirets, 2 à 30 caractères. Il est proposé
          à partir du nom. Le nom, lui, se change à tout moment.
        </p>
        <ChoixOffre domaines={domaines} valeur={offre} onChange={setOffre} />
        <button type="submit" disabled={envoi || !nom.trim() || !CODE_VALIDE.test(codeEnvoye) || offre.size === 0}>
          Créer la structure
        </button>
        {offre.size === 0 && <span className="aide"> Cochez au moins une matière et un niveau.</span>}
      </form>
    </section>
  );
}
