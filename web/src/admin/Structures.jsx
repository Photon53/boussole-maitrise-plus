// Issue #294 — Écran de création et de gestion des structures (Claude)
import { useEffect, useState } from "react";
import { Erreur } from "../composants.jsx";
import { useApi } from "../enseignant/useApi.js";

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

/** Associations et établissements (#288, #294) : le super administrateur les crée, les renomme, les désactive.
 * Rien n'est supprimé ; une structure désactivée n'accepte plus de nouvelle classe ni de nouveau groupe. */
export default function Structures({ jeton, onExpire }) {
  const { appeler, erreur } = useApi(jeton, onExpire);
  const [liste, setListe] = useState(null);
  const [message, setMessage] = useState(null);
  const [nom, setNom] = useState("");
  const [code, setCode] = useState("");
  const [codeModifie, setCodeModifie] = useState(false);
  const [envoi, setEnvoi] = useState(false);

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
      const s = await appeler("/admin/structures", { methode: "POST", corps: { code: codeEnvoye, nom: nom.trim() } });
      setListe((l) => [...(l ?? []), s].sort((a, b) => a.nom.localeCompare(b.nom, "fr")));
      setMessage(`« ${s.nom} » est créée (code ${s.code}). Rattachez-y les professeurs depuis « Équipe ».`);
      setNom("");
      setCode("");
      setCodeModifie(false);
    } catch {
      // erreur déjà affichée (code déjà pris : 409)
    } finally {
      setEnvoi(false);
    }
  }

  async function renommer(s) {
    const nouveau = window.prompt(`Nouveau nom de « ${s.nom} » :`, s.nom);
    if (!nouveau || !nouveau.trim() || nouveau.trim() === s.nom) return;
    setMessage(null);
    try {
      const maj = await appeler(`/admin/structures/${s.code}`, { methode: "PATCH", corps: { nom: nouveau.trim() } });
      remplacer(maj);
      setMessage(`Renommée en « ${maj.nom} ».`);
    } catch {
      // erreur déjà affichée
    }
  }

  async function basculer(s) {
    if (s.active &&
        !window.confirm(`Désactiver « ${s.nom} » ? Plus aucune nouvelle classe ni nouveau groupe n'y sera créé, et ses administrateurs et gestionnaires perdent leurs droits. Rien n'est supprimé.`)) return;
    setMessage(null);
    try {
      const maj = await appeler(`/admin/structures/${s.code}`, { methode: "PATCH", corps: { active: !s.active } });
      remplacer(maj);
      setMessage(`« ${maj.nom} » ${maj.active ? "est réactivée" : "est désactivée"}.`);
    } catch {
      // erreur déjà affichée
    }
  }

  return (
    <section className="carte" aria-labelledby="titre-structures">
      <h2 id="titre-structures">Associations et établissements</h2>
      <p className="doux">
        Chaque structure (association, collège ou lycée partenaire) a ses propres professeurs, classes, élèves et familles :
        elle ne voit rien des autres. Les domaines, les contenus et les validateurs restent communs.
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
                <th>Code</th>
                <th className="nombre">Équipe</th>
                <th className="nombre">Classes</th>
                <th className="nombre">Groupes d'anglais</th>
                <th>État</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {liste.map((s) => (
                <tr key={s.code} className={s.active ? "" : "estompe"}>
                  <td><strong>{s.nom}</strong></td>
                  <td><code>{s.code}</code></td>
                  <td className="nombre">{s.nb_membres}</td>
                  <td className="nombre">{s.nb_classes}</td>
                  <td className="nombre">{s.nb_groupes_anglais}</td>
                  <td>{s.active ? "Active" : "Désactivée"}</td>
                  <td>
                    <button className="secondaire" onClick={() => renommer(s)} aria-label={`Renommer ${s.nom}`}>
                      Renommer
                    </button>{" "}
                    <button className="secondaire" onClick={() => basculer(s)} aria-label={`${s.active ? "Désactiver" : "Réactiver"} ${s.nom}`}>
                      {s.active ? "Désactiver" : "Réactiver"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Nouvelle structure</h3>
      <form onSubmit={creer} className="ligne-champs">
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
        <button type="submit" disabled={envoi || !nom.trim() || !CODE_VALIDE.test(codeEnvoye)}>
          Créer la structure
        </button>
      </form>
      <p className="aide" id="aide-code-structure">
        Le code est l'identifiant technique, définitif : minuscules, chiffres et tirets, 2 à 30 caractères. Il est proposé
        à partir du nom. Le nom, lui, se change à tout moment.
      </p>
    </section>
  );
}
