// Issue #288 — Écran des administrateurs d'association et des gestionnaires (Claude)
//
// Un seul écran, bâti uniquement sur les routes ouvertes à ces rôles (ARCH-10 quater) : rien n'y renvoie un refus.
// L'API limite déjà chaque liste aux associations du compte ; le sélecteur du bandeau en choisit une.
import { useCallback, useEffect, useState } from "react";
import { Erreur, Onglets } from "../composants.jsx";
import { useApi } from "../enseignant/useApi.js";
import { NIVEAUX } from "../parcours.js";
import { avecDomaine } from "./BandeauAdmin.jsx";
import ExportCartes from "./ExportCartes.jsx";

/** Message affiché une seule fois (code, mot de passe provisoire) : à noter ou imprimer tout de suite. */
function UneSeuleFois({ titre, children, onFermer }) {
  return (
    <div className="succes" role="status">
      <strong>{titre}</strong>
      {children}
      <p className="aide">Affiché une seule fois : notez-le ou imprimez-le maintenant.</p>
      <button className="secondaire" onClick={onFermer}>J'ai noté</button>
    </div>
  );
}

function ClassesEtEleves({ appeler, jeton, onExpire, domaine }) {
  const [classes, setClasses] = useState(null);
  const [classe, setClasse] = useState(null);
  const [eleves, setEleves] = useState(null);
  const [code, setCode] = useState(null);
  const [cartes, setCartes] = useState(false);

  useEffect(() => {
    appeler(avecDomaine("/admin/classes", domaine)).then(setClasses, () => setClasses([]));
  }, [appeler, domaine]);

  useEffect(() => {
    setEleves(null);
    if (classe) appeler(`/admin/classes/${classe.id}/eleves`).then(setEleves, () => setEleves([]));
  }, [appeler, classe]);

  async function nouveauCode(eleve) {
    if (!window.confirm(`Nouveau code pour ${eleve.prenom} ? L'ancienne carte ne fonctionnera plus.`)) return;
    try {
      setCode(await appeler(`/admin/eleves/${eleve.id}/code`, { methode: "POST" }));
    } catch {
      // Message affiché par useApi.
    }
  }

  if (classes === null) return <p className="doux">Chargement…</p>;
  if (classes.length === 0) return <p className="doux">Aucune classe dans votre association pour l'instant.</p>;
  return (
    <>
      <div className="ligne-champs">
        <label>
          Classe
          <select value={classe?.id ?? ""} onChange={(e) => setClasse(classes.find((c) => c.id === Number(e.target.value)) ?? null)}>
            <option value="">Choisir une classe…</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.enseignant} ({c.nb_eleves} élève{c.nb_eleves > 1 ? "s" : ""})
              </option>
            ))}
          </select>
        </label>
        <button className="secondaire" onClick={() => setCartes(true)}>Imprimer des cartes</button>
      </div>
      {code && (
        <UneSeuleFois titre={`Nouveau code de ${code.prenom} : ${code.code}`} onFermer={() => setCode(null)}>
          {code.identifiant && <p>Identifiant : {code.identifiant}</p>}
        </UneSeuleFois>
      )}
      {classe && eleves === null && <p className="doux">Chargement…</p>}
      {classe && eleves?.length === 0 && <p className="doux">Aucun élève dans cette classe.</p>}
      {eleves?.length > 0 && (
        <table>
          <caption>Élèves de {classe.code}</caption>
          <thead>
            <tr><th>Prénom</th><th>Identifiant</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {eleves.map((e) => (
              <tr key={e.id}>
                <td>{e.prenom}</td>
                <td>{e.identifiant ?? "—"}</td>
                <td>
                  <button className="secondaire" onClick={() => nouveauCode(e)} aria-label={`Nouveau code pour ${e.prenom}`}>
                    Nouveau code
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {cartes && (
        <ExportCartes jeton={jeton} onExpire={onExpire} classes={classes} onFermer={() => setCartes(false)} onExporte={() => setCartes(false)} />
      )}
    </>
  );
}

const ENFANT_VIDE = { prenom: "", niveau: NIVEAUX[0][0] };

function Familles({ appeler, domaine }) {
  const [familles, setFamilles] = useState(null);
  const [classes, setClasses] = useState([]);
  const [email, setEmail] = useState("");
  const [enfants, setEnfants] = useState([ENFANT_VIDE]);
  const [ouverte, setOuverte] = useState(null);
  const [classeId, setClasseId] = useState("");
  const [inscription, setInscription] = useState(null);

  const charger = useCallback(() => {
    appeler(avecDomaine("/admin/parents", domaine)).then((p) => setFamilles(p.elements), () => setFamilles([]));
  }, [appeler, domaine]);
  useEffect(() => {
    charger();
    appeler(avecDomaine("/admin/classes", domaine)).then(setClasses, () => setClasses([]));
  }, [appeler, charger, domaine]);

  async function ouvrir(e) {
    e.preventDefault();
    try {
      const corps = { email, enfants: enfants.filter((x) => x.prenom.trim()).map((x) => ({ ...x, prenom: x.prenom.trim() })) };
      setOuverte(await appeler("/admin/familles", { methode: "POST", corps }));
      setInscription(null);
      setEmail("");
      setEnfants([ENFANT_VIDE]);
    } catch {
      // Message affiché par useApi.
    }
  }

  async function inscrire() {
    try {
      const r = await appeler(`/admin/classes/${classeId}/enfants`, {
        methode: "POST",
        corps: { enfant_ids: ouverte.cartes.map((c) => c.id) },
      });
      setInscription(r);
      charger();
    } catch {
      // Message affiché par useApi.
    }
  }

  return (
    <>
      <h3>Ouvrir une famille</h3>
      <form onSubmit={ouvrir}>
        <label>
          Adresse e-mail du responsable
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
        </label>
        {enfants.map((x, i) => (
          <div className="ligne-champs" key={i}>
            <label>
              Prénom de l'enfant {i + 1}
              <input
                value={x.prenom}
                maxLength={50}
                onChange={(e) => setEnfants(enfants.map((y, j) => (j === i ? { ...y, prenom: e.target.value } : y)))}
              />
            </label>
            <label>
              Niveau de l'enfant {i + 1}
              <select value={x.niveau} onChange={(e) => setEnfants(enfants.map((y, j) => (j === i ? { ...y, niveau: e.target.value } : y)))}>
                {NIVEAUX.map(([n, libelle]) => <option key={n} value={n}>{libelle}</option>)}
              </select>
            </label>
          </div>
        ))}
        <p className="aide">Prénom seulement : aucun nom de famille pour un enfant.</p>
        <button type="button" className="secondaire" onClick={() => setEnfants([...enfants, ENFANT_VIDE])}>Ajouter un enfant</button>{" "}
        <button type="submit" disabled={!email.trim() || !enfants.some((x) => x.prenom.trim())}>Ouvrir la famille</button>
      </form>

      {ouverte && (
        <UneSeuleFois titre={`Famille ouverte : ${ouverte.email}`} onFermer={() => setOuverte(null)}>
          {ouverte.mot_de_passe_provisoire && <p>Mot de passe provisoire du responsable : {ouverte.mot_de_passe_provisoire}</p>}
          <ul>
            {ouverte.cartes.map((c) => (
              <li key={c.id}>{c.prenom} : identifiant {c.identifiant}, code {c.code}</li>
            ))}
          </ul>
          <div className="ligne-champs">
            <label>
              Inscrire ces enfants dans la classe
              <select value={classeId} onChange={(e) => setClasseId(e.target.value)}>
                <option value="">Choisir une classe…</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.enseignant}</option>)}
              </select>
            </label>
            <button onClick={inscrire} disabled={!classeId}>Inscrire</button>
          </div>
          <p className="aide">Tant qu'ils ne sont inscrits dans aucune classe, ces enfants n'apparaissent pas dans vos listes.</p>
          {inscription && (
            <p>
              {inscription.ajoutes.length ? `Inscrits : ${inscription.ajoutes.join(", ")}.` : ""}
              {inscription.refus.length ? ` Refusés : ${inscription.refus.join(" ")}` : ""}
            </p>
          )}
        </UneSeuleFois>
      )}

      <h3>Familles de l'association</h3>
      {familles === null ? (
        <p className="doux">Chargement…</p>
      ) : familles.length === 0 ? (
        <p className="doux">Aucune famille pour l'instant.</p>
      ) : (
        <table>
          <thead><tr><th>Responsable</th><th>Enfants</th></tr></thead>
          <tbody>
            {familles.map((f) => (
              <tr key={f.id}>
                <td>{[f.prenom, f.nom].filter(Boolean).join(" ") || f.email}<div className="doux">{f.email}</div></td>
                <td>{[...f.famille, ...f.enfants.map((x) => `${x.prenom} (${x.classe})`)].join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Equipe({ appeler, associations }) {
  const [equipe, setEquipe] = useState(null);
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [association, setAssociation] = useState(associations[0]?.code ?? "");
  const [provisoire, setProvisoire] = useState(null);

  const charger = useCallback(() => {
    appeler(avecDomaine("/admin/enseignants", "")).then(setEquipe, () => setEquipe([]));
  }, [appeler]);
  useEffect(charger, [charger]);

  async function creer(e) {
    e.preventDefault();
    try {
      const r = await appeler("/admin/enseignants", { methode: "POST", corps: { nom, email, structures: [association] } });
      setProvisoire({ nom: r.enseignant.nom, mdp: r.mot_de_passe_provisoire });
      setNom("");
      setEmail("");
      charger();
    } catch {
      // Message affiché par useApi.
    }
  }

  async function agir(prof, chemin, corps, confirmation) {
    if (confirmation && !window.confirm(confirmation)) return;
    try {
      const r = await appeler(`/admin/enseignants/${prof.id}/${chemin}`, { methode: "POST", corps });
      if (r.mot_de_passe_provisoire) setProvisoire({ nom: prof.nom, mdp: r.mot_de_passe_provisoire });
      charger();
    } catch {
      // Message affiché par useApi (un compte partagé avec une autre association reste au super administrateur).
    }
  }

  return (
    <>
      {provisoire && (
        <UneSeuleFois titre={`Mot de passe provisoire de ${provisoire.nom} : ${provisoire.mdp}`} onFermer={() => setProvisoire(null)} />
      )}
      <h3>Équipe</h3>
      {equipe === null ? (
        <p className="doux">Chargement…</p>
      ) : (
        <table>
          <thead><tr><th>Nom</th><th>Rôle</th><th>État</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {equipe.map((p) => {
              const roles = [...new Set((p.appartenances ?? []).map((a) => a.role))];
              const professeurSeul = roles.every((r) => r === "professeur");
              return (
                <tr key={p.id}>
                  <td>{p.nom}<div className="doux">{p.email}</div></td>
                  <td>{roles.map((r) => ({ professeur: "Professeur", admin: "Administrateur", gestionnaire: "Gestionnaire" })[r]).join(", ")}</td>
                  <td>{p.actif ? "Actif" : "Désactivé"}</td>
                  <td>
                    {professeurSeul && (
                      <>
                        <button
                          className="secondaire"
                          onClick={() => agir(p, "reinitialiser", undefined, `Nouveau mot de passe provisoire pour ${p.nom} ?`)}
                          aria-label={`Réinitialiser le mot de passe de ${p.nom}`}
                        >
                          Réinitialiser
                        </button>{" "}
                        <button
                          className="secondaire"
                          onClick={() => agir(p, "activation", { actif: !p.actif }, p.actif ? `Désactiver ${p.nom} ? Ses élèves ne pourront plus se connecter.` : null)}
                          aria-label={`${p.actif ? "Désactiver" : "Réactiver"} ${p.nom}`}
                        >
                          {p.actif ? "Désactiver" : "Réactiver"}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <h3>Nouveau professeur</h3>
      <form onSubmit={creer}>
        <div className="ligne-champs">
          <label>
            Nom
            <input value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={100} />
          </label>
          <label>
            Adresse e-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
          </label>
          {associations.length > 1 && (
            <label>
              Association
              <select value={association} onChange={(e) => setAssociation(e.target.value)}>
                {associations.map((a) => <option key={a.code} value={a.code}>{a.nom}</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="aide">
          Il enseigne les mathématiques au lycée par défaut. Les autres matières, les validateurs et les administrateurs sont
          accordés par le super administrateur.
        </p>
        <button type="submit" disabled={!nom.trim() || !email.trim() || !association}>Créer le compte</button>
      </form>
    </>
  );
}

/** Écran « Mon association » : classes et élèves, familles, et l'équipe pour l'administrateur d'association. */
export default function MonAssociation({ jeton, onExpire, domaine = "", permissions = [] }) {
  const { appeler, erreur } = useApi(jeton, onExpire);
  const [associations, setAssociations] = useState(null);
  const gere = permissions.includes("association.gerer");
  const [onglet, setOnglet] = useState("classes");

  useEffect(() => {
    appeler("/admin/structures").then(setAssociations, () => setAssociations([]));
  }, [appeler]);

  const options = [["classes", "Classes et élèves"], ["familles", "Familles"], ...(gere ? [["equipe", "Équipe"]] : [])];
  return (
    <section className="carte" aria-labelledby="titre-mon-association">
      <h2 id="titre-mon-association">
        {associations?.length === 1 ? associations[0].nom : "Mes associations"}
      </h2>
      <p className="doux">
        Vous ne voyez que les classes, les élèves et les familles de {associations?.length > 1 ? "vos associations" : "votre association"}.
        {associations?.length > 1 ? " Le sélecteur « Association » du bandeau en choisit une." : ""}
      </p>
      <Erreur message={erreur} />
      <Onglets valeur={onglet} options={options} onChange={setOnglet} />
      {onglet === "classes" && <ClassesEtEleves appeler={appeler} jeton={jeton} onExpire={onExpire} domaine={domaine} />}
      {onglet === "familles" && <Familles appeler={appeler} domaine={domaine} />}
      {onglet === "equipe" && gere && associations && <Equipe appeler={appeler} associations={associations} />}
    </section>
  );
}
