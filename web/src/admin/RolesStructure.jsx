// Issue #313 — Nommer un administrateur d'association ou un gestionnaire depuis l'écran (Claude)
import { useEffect, useState } from "react";

export const ROLES_STRUCTURE = [
  ["admin", "Administrateur d'association", "professeurs, classes, élèves, familles et cartes de la structure"],
  ["gestionnaire", "Gestionnaire", "inscriptions, cartes, codes des élèves et rattachement des parents"],
];

const roleDans = (compte, code, role) => (compte.appartenances ?? []).some((m) => m.structure === code && m.role === role);

/** Équipe d'une structure et ses rôles (#288, #313) : le super administrateur nomme ou retire un administrateur
 * d'association ou un gestionnaire. L'API journalise, l'effet est immédiat ; elle n'accepte qu'un professeur
 * déjà membre de la structure. */
export default function RolesStructure({ structure, appeler, onMessage }) {
  const [equipe, setEquipe] = useState(null); // false : chargement refusé (erreur affichée par la page)
  const [envoi, setEnvoi] = useState(null); // clé du rôle en cours d'envoi

  useEffect(() => {
    appeler(`/admin/enseignants?structure=${encodeURIComponent(structure.code)}`).then(setEquipe, () => setEquipe(false));
  }, [appeler, structure.code]);

  async function basculer(compte, role, libelle) {
    const retirer = roleDans(compte, structure.code, role);
    if (retirer && !window.confirm(`Retirer à ${compte.nom} le rôle « ${libelle} » dans « ${structure.nom} » ? L'effet est immédiat.`)) return;
    setEnvoi(`${compte.id}:${role}`);
    try {
      const maj = retirer
        ? await appeler(`/admin/structures/${structure.code}/roles/${compte.id}/${role}`, { methode: "DELETE" })
        : await appeler(`/admin/structures/${structure.code}/roles`, { methode: "POST", corps: { enseignant_id: compte.id, role } });
      setEquipe((l) => l.map((c) => (c.id === maj.id ? maj : c)));
      onMessage(`${compte.nom} ${retirer ? "n'est plus" : "est maintenant"} ${libelle.toLowerCase()} de « ${structure.nom} ».`);
    } catch {
      // erreur affichée par la page (useApi)
    } finally {
      setEnvoi(null);
    }
  }

  return (
    <fieldset className="choix-chapitres">
      <legend>Équipe et rôles de {structure.nom}</legend>
      {equipe === null && <p className="doux">Chargement…</p>}
      {equipe?.length === 0 && <p className="doux">Personne n'est encore rattaché à cette structure : rattachez des professeurs dans « Équipe ».</p>}
      {equipe?.length > 0 && (
        <div className="tableau-defilant">
          <table>
            <thead>
              <tr>
                <th>Membre</th>
                {ROLES_STRUCTURE.map(([role, libelle]) => <th key={role} className="centre">{libelle}</th>)}
              </tr>
            </thead>
            <tbody>
              {equipe.map((c) => {
                const superAdmin = c.role === "admin";
                const professeur = roleDans(c, structure.code, "professeur");
                return (
                  <tr key={c.id} className={c.actif ? "" : "estompe"}>
                    <td>
                      <strong>{c.nom}</strong>
                      <div className="doux">
                        {c.email}
                        {!c.actif && " · compte désactivé"}
                      </div>
                    </td>
                    {superAdmin ? (
                      <td colSpan={ROLES_STRUCTURE.length} className="centre doux">Super administrateur : tous les droits</td>
                    ) : (
                      ROLES_STRUCTURE.map(([role, libelle]) => {
                        const a = roleDans(c, structure.code, role);
                        return (
                          <td key={role} className="centre">
                            <input
                              type="checkbox"
                              aria-label={`${c.nom} : ${libelle}`}
                              checked={a}
                              // Nommer : professeur actif de la structure (règle de l'API) ; retirer reste toujours possible.
                              disabled={envoi !== null || (!a && (!professeur || !c.actif))}
                              title={!a && !professeur ? "Rattachez-le d'abord comme professeur dans « Équipe »." : undefined}
                              onChange={() => basculer(c, role, libelle)}
                            />
                          </td>
                        );
                      })
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ul className="aide">
        {ROLES_STRUCTURE.map(([role, libelle, droits]) => <li key={role}><strong>{libelle}</strong> : {droits}, dans cette structure seulement.</li>)}
      </ul>
      <p className="aide">
        Ils ouvrent l'administration avec leur mot de passe et leur second facteur, comme le super administrateur. Effet
        immédiat, noté au journal. Pour ajouter un membre, rattachez-le comme professeur dans « Équipe ».
      </p>
    </fieldset>
  );
}
