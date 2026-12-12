// Issue #183 — Acceptation de la charte d'utilisation à la première connexion d'un adulte (Claude)
import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Erreur } from "../composants.jsx";

/**
 * Écran bloquant, après le mot de passe provisoire : l'adulte lit la charte (page /charte, nouvel onglet) et
 * l'accepte. Seules la version et la date sont gardées (RGPD-6 bis). Le parent accepte pour lui et ses enfants.
 */
export default function AcceptationCharte({ compte, chemin, parent = false, onChange, onAnnuler }) {
  const [version, setVersion] = useState(null);
  const [lu, setLu] = useState(false);
  const [erreur, setErreur] = useState(null);

  function chargerVersion() {
    return api("/charte")
      .then((c) => setVersion(c.version))
      .catch((err) => setErreur(err.message));
  }

  useEffect(() => {
    chargerVersion();
  }, []);

  async function soumettre(e) {
    e.preventDefault();
    setErreur(null);
    try {
      onChange(await api(chemin, { methode: "POST", jeton: compte.jeton, corps: { version } }));
    } catch (err) {
      if (err.status === 401) return onAnnuler();
      setErreur(err.message);
      if (err.status === 409) {
        setLu(false);
        chargerVersion();
      }
    }
  }

  return (
    <form className="carte carte-etroite" onSubmit={soumettre}>
      <h1>Charte d'utilisation</h1>
      <p className="doux">
        Bienvenue {compte.nom ?? compte.email}. Avant de continuer, lisez la charte d'utilisation de Boussole et la notice
        de confidentialité{version ? ` (version ${version})` : ""}.
      </p>
      <p>
        <a href="/charte" target="_blank" rel="noopener">
          Lire la charte et la notice de confidentialité (nouvel onglet)
        </a>
      </p>
      {parent ? (
        <p className="aide">
          Vous l'acceptez pour vous et pour vos enfants. Expliquez-leur le « Résumé pour les élèves » : ils n'ont rien à
          cocher.
        </p>
      ) : (
        <p className="aide">Seules la version acceptée et la date sont enregistrées avec votre compte.</p>
      )}
      <label className="case">
        <input type="checkbox" checked={lu} onChange={(e) => setLu(e.target.checked)} disabled={!version} />
        {parent ? " J'ai lu la charte et je l'accepte, pour moi et pour mes enfants." : " J'ai lu la charte et je l'accepte."}
      </label>
      <Erreur message={erreur} />
      <div className="actions">
        <button type="submit" disabled={!lu || !version}>
          Accepter et continuer
        </button>
        <button type="button" className="lien" onClick={onAnnuler}>
          Se déconnecter
        </button>
      </div>
    </form>
  );
}
