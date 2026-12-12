// Issue #73 — Relecture pédagogique externe : lot Excel + PDF, puis réimport des avis (Claude)
import { useState } from "react";
import { ApiError, envoyerFichier, telechargerPost } from "../api.js";
import { Erreur } from "../composants.jsx";
import { Modale } from "../ui/Cadre.jsx";
import Icone from "../ui/Icone.jsx";

const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ETATS = { applicable: "À appliquer", inchangee: "Déjà appliquée", refusee: "Refusée", conflit: "Conflit" };

/** Relecture par un professeur extérieur : la sélection courante de la banque part en lot (classeur Excel + PDF
 * de référence, même instantané) ; le classeur rempli revient, Boussole montre un aperçu sans rien écrire, puis
 * applique les seules décisions sûres. Conflits et refus restent à traiter ; rien n'est publié automatiquement. */
export default function RelectureExterne({ jeton, onExpire, filtres, onFermer, onApplique }) {
  const [fichier, setFichier] = useState(null);
  const [rapport, setRapport] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  async function executer(promesse) {
    setErreur(null);
    setEnvoi(true);
    try {
      return await promesse;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onExpire();
      else setErreur(err.message);
      return undefined;
    } finally {
      setEnvoi(false);
    }
  }

  const exporter = () => executer(telechargerPost("/admin/relecture/lots", filtres, jeton, "relecture.zip"));

  async function verifier(e) {
    e.preventDefault();
    const r = await executer(envoyerFichier("/admin/relecture/import?simulation=true", fichier, jeton, MIME_XLSX));
    if (r) setRapport(r);
  }

  async function appliquer() {
    const r = await executer(envoyerFichier("/admin/relecture/import?simulation=false", fichier, jeton, MIME_XLSX));
    if (r) {
      setRapport(r);
      onApplique?.();
    }
  }

  return (
    <Modale titre="Relecture externe (Excel + PDF)" onFermer={onFermer} large>
      <ol className="etapes-import">
        <li>
          Exportez la sélection affichée (filtres de la banque) : une archive avec le classeur et le PDF du même lot.{" "}
          <button type="button" className="secondaire petit" onClick={exporter} disabled={envoi}>
            <Icone nom="telecharger" taille={16} /> Exporter le lot
          </button>
        </li>
        <li>Le professeur lit le PDF et remplit les colonnes jaunes du classeur, puis vous le renvoie.</li>
        <li>Choisissez le classeur rempli : Boussole l'analyse sans rien écrire, puis vous appliquez.</li>
      </ol>
      <form onSubmit={verifier} className="ligne-champs">
        <label>
          Classeur rempli (.xlsx)
          <input
            type="file"
            accept={`.xlsx,${MIME_XLSX}`}
            onChange={(e) => {
              setFichier(e.target.files?.[0] ?? null);
              setRapport(null);
            }}
          />
        </label>
        <div className="actions">
          <button type="submit" disabled={!fichier || envoi}>
            Analyser le classeur
          </button>
        </div>
      </form>
      <Erreur message={erreur} />
      {rapport && (
        <>
          <p role="status" className={rapport.appliquees ? "succes" : ""}>
            Lot {rapport.lot} : {rapport.applicables} décision(s) applicable(s), {rapport.inchangees} déjà appliquée(s),{" "}
            {rapport.conflits} conflit(s), {rapport.refusees} refusée(s), {rapport.sans_decision} ligne(s) sans décision.
            {rapport.appliquees ? ` ${rapport.appliquees} décision(s) enregistrée(s).` : ""}
          </p>
          {rapport.lignes.length > 0 && (
            <div className="tableau-defilant">
              <table>
                <thead>
                  <tr>
                    <th>Ligne</th>
                    <th>Code</th>
                    <th>Décision</th>
                    <th>État</th>
                    <th>Motif</th>
                  </tr>
                </thead>
                <tbody>
                  {rapport.lignes.map((l) => (
                    <tr key={`${l.ligne}-${l.code}`}>
                      <td>{l.ligne}</td>
                      <td>
                        <code>{l.code}</code>
                      </td>
                      <td>{l.decision}</td>
                      <td>{ETATS[l.etat] ?? l.etat}</td>
                      <td>{l.motif ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="actions">
            <button onClick={appliquer} disabled={envoi || !rapport.applicables || rapport.appliquees > 0}>
              Appliquer {rapport.applicables} décision(s)
            </button>
          </div>
        </>
      )}
    </Modale>
  );
}
