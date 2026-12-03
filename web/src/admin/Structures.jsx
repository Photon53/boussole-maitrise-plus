// Issue #294 — Écran de création et de gestion des structures (Claude)
import { useCallback, useEffect, useState } from "react";
import { Erreur } from "../composants.jsx";
import { useApi } from "../enseignant/useApi.js";
import { DOMAINES_PAR_DEFAUT } from "./Qualifications.jsx";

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
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

// Issue #288 : rôles de responsable d'une structure, nommés par le super administrateur seulement.
export const ROLES_RESPONSABLES = { admin: "Administrateur", gestionnaire: "Gestionnaire" };

/** Responsables d'une structure : administrateurs (équipe, classes, familles) et gestionnaires (élèves, familles,
 * cartes). Seul un membre de la structure peut l'être ; il se connecte à l'administration avec son second facteur. */
export function Responsables({ structure, appeler }) {
  const [membres, setMembres] = useState(null);
  const [choix, setChoix] = useState("");
  const [role, setRole] = useState("gestionnaire");
  const [message, setMessage] = useState(null);

  const charger = useCallback(() => {
    appeler(`/admin/enseignants?structure=${encodeURIComponent(structure.code)}`).then(setMembres, () => setMembres([]));
  }, [appeler, structure.code]);
  useEffect(charger, [charger]);

  const rolesDe = (m) =>
    (m.appartenances ?? []).filter((a) => a.structure === structure.code && ROLES_RESPONSABLES[a.role]).map((a) => a.role);
  const responsables = (membres ?? []).flatMap((m) => rolesDe(m).map((r) => ({ membre: m, role: r })));

  async function nommer(e) {
    e.preventDefault();
    setMessage(null);
    try {
      const m = await appeler(`/admin/structures/${structure.code}/roles`, {
        methode: "POST",
        corps: { enseignant_id: Number(choix), role },
      });
      setMessage(`${m.nom} est ${ROLES_RESPONSABLES[role].toLowerCase()} de « ${structure.nom} ».`);
      setChoix("");
      charger();
    } catch {
      // erreur déjà affichée
    }
  }

  async function retirer({ membre, role: r }) {
    if (!window.confirm(`Retirer à ${membre.nom} le rôle ${ROLES_RESPONSABLES[r].toLowerCase()} ? L'effet est immédiat.`)) return;
    setMessage(null);
    try {
      await appeler(`/admin/structures/${structure.code}/roles/${membre.id}/${r}`, { methode: "DELETE" });
      setMessage(`${membre.nom} n'est plus ${ROLES_RESPONSABLES[r].toLowerCase()} de « ${structure.nom} ».`);
      charger();
    } catch {
      // erreur déjà affichée
    }
  }

  if (membres === null) return <p className="doux">Chargement…</p>;
  return (
    <div aria-label={`Responsables de ${structure.nom}`} role="group">
      {message && <p className="succes" role="status">{message}</p>}
      {responsables.length === 0 ? (
        <p className="doux">Aucun responsable : vous seul gérez cette structure.</p>
      ) : (
        <ul>
          {responsables.map((r) => (
            <li key={`${r.membre.id}-${r.role}`}>
              {r.membre.nom} — {ROLES_RESPONSABLES[r.role]}{" "}
              <button className="secondaire" onClick={() => retirer(r)} aria-label={`Retirer ${r.membre.nom} (${ROLES_RESPONSABLES[r.role]})`}>
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      {membres.length === 0 ? (
        <p className="aide">Rattachez d'abord un professeur à cette structure depuis « Équipe ».</p>
      ) : (
        <form onSubmit={nommer} className="ligne-champs">
          <label>
            Membre de la structure
            <select value={choix} onChange={(e) => setChoix(e.target.value)} required>
              <option value="">Choisir…</option>
              {membres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
            </select>
          </label>
          <label>
            Rôle
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {Object.entries(ROLES_RESPONSABLES).map(([r, libelle]) => <option key={r} value={r}>{libelle}</option>)}
            </select>
          </label>
          <button type="submit" disabled={!choix}>Nommer</button>
        </form>
      )}
      <p className="aide">
        L'administrateur gère l'équipe, les classes et les familles de la structure ; le gestionnaire, ses élèves, ses familles
        et les cartes. Ni l'un ni l'autre ne voit les autres structures, les contenus ou les statistiques. Le second facteur
        se configure comme pour vous : <code>python -m app.admin totp --email …</code>.
      </p>
    </div>
  );
}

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
  const [responsables, setResponsables] = useState(null); // code de la structure dont on montre les responsables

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
                      <div className="doux"><code>{s.code}</code></div>
                    </td>
                    <td><ResumeOffre offre={s.offre ?? []} domaines={domaines} /></td>
                    <td className="nombre">{s.nb_membres}</td>
                    <td className="nombre">{s.nb_classes + s.nb_groupes_anglais}</td>
                    <td>{s.active ? "Active" : "Désactivée"}</td>
                    <td>
                      <button
                        className="secondaire"
                        aria-expanded={enEdition}
                        onClick={() => setEdition(enEdition ? null : { code: s.code, offre: versEnsemble(s.offre ?? []) })}
                        aria-label={`Matières et niveaux de ${s.nom}`}
                      >
                        Matières et niveaux
                      </button>{" "}
                      <button
                        className="secondaire"
                        aria-expanded={responsables === s.code}
                        onClick={() => setResponsables(responsables === s.code ? null : s.code)}
                        aria-label={`Responsables de ${s.nom}`}
                      >
                        Responsables
                      </button>{" "}
                      <button className="secondaire" onClick={() => renommer(s)} aria-label={`Renommer ${s.nom}`}>
                        Renommer
                      </button>{" "}
                      <button className="secondaire" onClick={() => basculer(s)} aria-label={`${s.active ? "Désactiver" : "Réactiver"} ${s.nom}`}>
                        {s.active ? "Désactiver" : "Réactiver"}
                      </button>
                    </td>
                  </tr>,
                  responsables === s.code && (
                    <tr key={`${s.code}-responsables`}>
                      <td colSpan={6}>
                        <Responsables structure={s} appeler={appeler} />
                      </td>
                    </tr>
                  ),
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
