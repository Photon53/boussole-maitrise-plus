import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Erreur } from "../composants.jsx";
import { naviguer } from "../navigation.js";
import { ecrire, lire } from "../stockage.js";
import { CadreApplication, EntetePage } from "../ui/Cadre.jsx";
import Icone, { Logo } from "../ui/Icone.jsx";
import Classes from "./Classes.jsx";
import CoursEnseignant, { ADRESSE_COURS } from "./CoursEnseignant.jsx";
import EnDirect from "./EnDirect.jsx";
import PkpMath from "../pkpmath/PkpMath.jsx";
import Questions from "./Questions.jsx";
import Redactions from "./Redactions.jsx";
import RessourcesEnseignant from "./RessourcesEnseignant.jsx";
import AcceptationCharte from "../ui/AcceptationCharte.jsx";
import Remarques from "../ui/Remarques.jsx";
import VueEleve from "../ui/VueEleve.jsx";
import Validation from "./Validation.jsx";
import TableauFrancais from "../francais/TableauFrancais.jsx";

// Session partagée avec l'espace PKP Anglais : un professeur des deux disciplines ne se connecte qu'une fois.
export const CLE_COMPTE = "pkp.enseignant";

const PAGES = [
  { vers: "/enseignant", libelle: "Classes et élèves", icone: "classes" },
  { vers: "/enseignant/seance", libelle: "Séance en direct", icone: "tableau" },
  { vers: "/enseignant/cours", libelle: "Cours", icone: "cours" },
  { vers: "/enseignant/pkp-math", libelle: "Boussole Maths (fiches PDF)", icone: "pdf" },
  { vers: "/enseignant/ressources", libelle: "Mes ressources", icone: "ressources" },
  { vers: "/enseignant/banque", libelle: "Banque de questions", icone: "exercices" },
  { vers: "/enseignant/remarques", libelle: "Remarques et suggestions", icone: "crayon" },
  // Issue #184 : parcourir l'espace élève d'une de ses classes avec un élève fictif.
  { vers: "/enseignant/vue-eleve", libelle: "Voir comme un élève", icone: "oeil" },
];
// Validateurs en maths (ticket #29) : consulter, modifier et valider les cours et exercices de leur périmètre.
const VALIDATION = { vers: "/enseignant/validation", libelle: "Validation", icone: "bouclier" };
// Issue #179 : rédactions remises par les élèves des classes de français.
const REDACTIONS = { vers: "/enseignant/redactions", libelle: "Rédactions", icone: "crayon" };

/** Issue #231 : l'espace d'un professeur de français, rangé par groupes, à la marque « Boussole Français ».
 * `accueil` : adresse du tableau de bord (« /enseignant » pour un professeur de français seulement,
 * « /enseignant/francais » pour un professeur de plusieurs matières, dont « /enseignant » reste l'accueil des maths). */
function pagesFrancais({ accueil, validateur }) {
  const fr = (p) => ({ ...p, groupe: "Français" });
  const outils = (p) => ({ ...p, groupe: "Outils" });
  const parVers = Object.fromEntries(PAGES.map((p) => [p.vers, p]));
  return [
    fr({ vers: accueil, libelle: "Tableau de bord", icone: "tableau" }),
    fr({ ...parVers["/enseignant"], vers: "/enseignant/classes", libelle: "Mes classes" }),
    // Issue #329 : cours de français à leur propre adresse, filtrés sur la matière.
    fr({ ...parVers["/enseignant/cours"], vers: ADRESSE_COURS.francais }),
    // L'espace des dossiers (#212, #217) garde sa page ; il s'ouvre avec la même session.
    fr({ vers: "/francais", libelle: "Dossiers et PDF", icone: "pdf" }),
    fr(REDACTIONS),
    fr(parVers["/enseignant/ressources"]),
    outils(parVers["/enseignant/seance"]),
    outils(parVers["/enseignant/vue-eleve"]),
    ...(validateur ? [outils(VALIDATION)] : []),
    outils(parVers["/enseignant/remarques"]),
  ];
}

// Issue #231 : un professeur de plusieurs matières choisit la matière ; le menu ne montre que ses pages.
export const CLE_MATIERE = "pkp.enseignant.matiere";
// « Mes classes » n'existe que dans le menu de français (celui des maths a « Classes et élèves », #329).
const PAGES_FRANCAIS = ["/enseignant/francais", "/enseignant/redactions", "/enseignant/classes"];
// « /enseignant/cours » : cours de maths ; ceux de français sont sous « /enseignant/francais/cours » (#329).
const PAGES_MATHS = ["/enseignant/pkp-math", "/enseignant/banque", "/enseignant/cours"];

/** Matière affichée : celle de la page ouverte si elle est propre à une matière, sinon le dernier choix. */
export function matiereDeLaPage(chemin, preferee) {
  if (PAGES_FRANCAIS.some((v) => chemin === v || chemin.startsWith(`${v}/`))) return "francais";
  if (PAGES_MATHS.some((v) => chemin === v || chemin.startsWith(`${v}/`))) return "maths";
  return preferee === "francais" ? "francais" : "maths";
}

/** Matières que le compte enseigne, dans l'ordre du sélecteur (#329). Une session ouverte avant l'ajout des
 * disciplines n'a pas `enseigne_maths` : c'est un compte de maths. */
export function matieresDuCompte(compte) {
  return [
    ...(compte.enseigne_maths !== false ? ["maths"] : []),
    ...(compte.enseigne_francais ? ["francais"] : []),
    ...(compte.enseigne_anglais || compte.referent_anglais ? ["anglais"] : []),
  ];
}

const LIBELLES_MATIERES = { maths: "Maths", francais: "Français", anglais: "Anglais" };

/** Sélecteur de matière d'un professeur de plusieurs matières (#231), le même dans l'espace professeur (maths,
 * français) et dans l'espace Boussole Anglais (#329) : il mène à l'accueil de chaque matière. */
export function SelecteurMatiere({ matiere, compte }) {
  const matieres = matieresDuCompte(compte);
  if (matieres.length < 2) return null;
  const accueil = {
    maths: "/enseignant",
    francais: matieres.includes("maths") ? "/enseignant/francais" : "/enseignant",
    anglais: "/anglais",
  };
  const choisir = (m) => {
    if (m !== "anglais") ecrire(CLE_MATIERE, m);
    naviguer(accueil[m]);
  };
  return (
    <div className="selecteur-matiere" role="group" aria-label="Matière">
      {matieres.map((m) => (
        <button key={m} type="button" aria-pressed={matiere === m} onClick={() => choisir(m)}>
          {LIBELLES_MATIERES[m]}
        </button>
      ))}
    </div>
  );
}

export default function EspaceEnseignant({ chemin = "/enseignant" }) {
  const [compte, setCompte] = useState(() => lire(CLE_COMPTE));
  // Matière de la page propre à une matière : mémorisée, pour que les pages communes (séance, ressources,
  // remarques…) restent dans cette matière au lieu de revenir aux maths (#329).
  const matierePropre = matiereDeLaPage(chemin, null);
  const pagePropre = matierePropre === "francais" || PAGES_MATHS.some((v) => chemin === v || chemin.startsWith(`${v}/`));
  useEffect(() => {
    if (pagePropre) ecrire(CLE_MATIERE, matierePropre);
  }, [pagePropre, matierePropre]);

  function connecter(nouveau) {
    ecrire(CLE_COMPTE, nouveau);
    setCompte(nouveau);
  }

  function deconnecter() {
    ecrire(CLE_COMPTE, null);
    setCompte(null);
  }

  if (!compte) {
    return (
      <PageSimple>
        <ConnexionEnseignant onConnexion={connecter}>
          <p className="aide">
            Professeurs de maths et de français : un seul compte ; choisissez la matière après la connexion. Les dossiers de
            français s'ouvrent depuis votre espace (« Dossiers et PDF »).
          </p>
        </ConnexionEnseignant>
      </PageSimple>
    );
  }
  if (compte.mdp_provisoire) {
    return (
      <PageSimple>
        <NouveauMotDePasse compte={compte} onChange={connecter} onAnnuler={deconnecter} />
      </PageSimple>
    );
  }
  if (compte.charte_a_accepter) {
    return (
      <PageSimple>
        <AcceptationCharte compte={compte} chemin="/enseignants/charte" onChange={connecter} onAnnuler={deconnecter} />
      </PageSimple>
    );
  }
  // Session ouverte avant l'ajout des disciplines : le champ manque, le compte reste un compte de maths.
  const enseigne = compte.enseigne_maths !== false || Boolean(compte.enseigne_francais);
  if (!enseigne && !compte.validateur_maths) {
    return (
      <PageSimple>
        <AccesReserve
          titre="Espace réservé aux professeurs de mathématiques"
          compte={compte}
          autreEspace={{ vers: "/anglais", libelle: "Aller à l'espace Boussole Anglais" }}
          onDeconnexion={deconnecter}
        />
      </PageSimple>
    );
  }

  // Un validateur qui n'enseigne pas les maths n'a que la page Validation (l'API refuse le reste).
  const francais = Boolean(compte.enseigne_francais);
  const francaisSeul = francais && compte.enseigne_maths === false;
  const validateur = Boolean(compte.validateur_maths);
  const maths = compte.enseigne_maths !== false;
  // Plusieurs matières : un sélecteur ; le menu ne montre que les pages de la matière choisie (#231).
  const plusieurs = enseigne && francais && maths;
  const matiere = !francais ? "maths" : francaisSeul ? "francais" : matiereDeLaPage(chemin, lire(CLE_MATIERE));
  const pagesMaths = validateur ? [...PAGES, VALIDATION] : PAGES;
  const pages = !enseigne
    ? [VALIDATION]
    : matiere === "francais"
      ? pagesFrancais({ accueil: francaisSeul ? "/enseignant" : "/enseignant/francais", validateur })
      : pagesMaths;
  const page = pages.filter((p) => chemin === p.vers || chemin.startsWith(`${p.vers}/`)).sort(
    (a, b) => b.vers.length - a.vers.length,
  )[0] ?? pages[0];
  const props = { jeton: compte.jeton, onExpire: deconnecter };

  return (
    <CadreApplication
      espace="Espace professeur"
      marque={matiere === "francais" ? "Français" : "Maths"}
      liens={pages}
      selecteur={enseigne ? <SelecteurMatiere matiere={matiere} compte={compte} /> : null}
      cheminActif={chemin}
      pied={
        <>
          <div className="compte">{compte.nom}</div>
          {compte.role === "admin" && (
            <a href="/admin">
              <Icone nom="bouclier" /> Administration
            </a>
          )}
          {compte.enseigne_anglais && (
            <a href="/anglais">
              <Icone nom="cours" /> Boussole Anglais
            </a>
          )}
          <button className="nav" onClick={deconnecter}>
            <Icone nom="sortie" /> Se déconnecter
          </button>
        </>
      }
    >
      <EntetePage titre={page.libelle} fil={page.groupe === "Français" ? "Espace professeur · Français" : "Espace professeur"} />
      {page.libelle === "Tableau de bord" && <TableauFrancais {...props} validateur={validateur} />}
      {(page.vers === "/enseignant/classes" || (page.vers === "/enseignant" && page.libelle !== "Tableau de bord")) && (
        <Classes {...props} maths={compte.enseigne_maths !== false} francais={Boolean(compte.enseigne_francais)} />
      )}
      {page.vers === "/enseignant/seance" && <EnDirect {...props} />}
      {page.vers === ADRESSE_COURS.maths && <CoursEnseignant {...props} chemin={chemin} matiere="maths" />}
      {page.vers === ADRESSE_COURS.francais && <CoursEnseignant {...props} chemin={chemin} matiere="francais" />}
      {page.vers === "/enseignant/ressources" && <RessourcesEnseignant {...props} />}
      {page.vers === "/enseignant/banque" && <Questions {...props} matiere="maths" />}
      {page.vers === "/enseignant/remarques" && <Remarques {...props} />}
      {page.vers === "/enseignant/redactions" && <Redactions {...props} />}
      {page.vers === "/enseignant/vue-eleve" && <VueEleve {...props} role="enseignant" />}
      {page.vers === "/enseignant/validation" && <Validation {...props} chemin={chemin} matiere={plusieurs ? matiere : null} />}
      {page.vers === "/enseignant/pkp-math" && <section className="carte"><PkpMath {...props} adulte matiere="maths" /></section>}
    </CadreApplication>
  );
}

export function PageSimple({ marque, children }) {
  return (
    <div className="page">
      <header className="entete">
        <Logo marque={marque} />
        <nav aria-label="Espaces">
          <a href="/eleve">Espace élève</a>
          <a href="/parent">Espace parent</a>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}

/** Compte connecté sans la discipline de cet espace : l'API refuserait aussi chaque requête (403). */
export function AccesReserve({ titre, compte, autreEspace, onDeconnexion }) {
  return (
    <div className="carte carte-etroite">
      <h1>{titre}</h1>
      <p className="doux">
        Le compte de {compte.nom} n'y a pas accès. Si c'est une erreur, demandez à un administrateur de cocher la discipline sur
        votre compte.
      </p>
      <div className="actions">
        {autreEspace && (
          <a className="bouton" href={autreEspace.vers}>
            {autreEspace.libelle}
          </a>
        )}
        {autreEspace && autreEspace.vers !== "/francais" && (
          <a className="bouton secondaire" href="/francais">
            Aller à l'espace Français (préparation)
          </a>
        )}
        <button type="button" className="lien" onClick={onDeconnexion}>
          Se déconnecter
        </button>
      </div>
    </div>
  );
}

export function ConnexionEnseignant({ titre = "Connexion professeur", onConnexion, chemin = "/enseignants/connexion", children }) {
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre(e) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      onConnexion(await api(chemin, { methode: "POST", corps: { email, mot_de_passe: motDePasse } }));
    } catch (err) {
      setErreur(err.message);
      setMotDePasse("");
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form className="carte carte-etroite" onSubmit={soumettre}>
      <h1>{titre}</h1>
      {children}
      <label htmlFor="email">Email</label>
      <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
      <label htmlFor="mdp">Mot de passe</label>
      <input
        id="mdp"
        type="password"
        value={motDePasse}
        onChange={(e) => setMotDePasse(e.target.value)}
        autoComplete="current-password"
        required
      />
      <Erreur message={erreur} />
      <div className="actions">
        <button type="submit" disabled={envoi}>
          {envoi ? "Connexion…" : "Se connecter"}
        </button>
      </div>
    </form>
  );
}

/** Mot de passe provisoire donné par un administrateur : à remplacer avant tout le reste (EA3.2). */
export function NouveauMotDePasse({ compte, onChange, onAnnuler, retour = "/enseignant", chemin = "/enseignants/mot-de-passe" }) {
  const [actuel, setActuel] = useState("");
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState(null);

  async function soumettre(e) {
    e.preventDefault();
    if (nouveau !== confirmation) return setErreur("Les deux saisies diffèrent.");
    setErreur(null);
    try {
      onChange(await api(chemin, { methode: "POST", jeton: compte.jeton, corps: { actuel, nouveau } }));
      naviguer(retour);
    } catch (err) {
      if (err.status === 401 && err.message.startsWith("Authentification")) onAnnuler();
      else setErreur(err.message);
    }
  }

  return (
    <form className="carte carte-etroite" onSubmit={soumettre}>
      <h1>Choisissez votre mot de passe</h1>
      <p className="doux">Bienvenue {compte.nom ?? compte.email}. Votre mot de passe actuel est provisoire : remplacez-le pour continuer.</p>
      <label htmlFor="actuel">Mot de passe provisoire</label>
      <input id="actuel" type="password" value={actuel} onChange={(e) => setActuel(e.target.value)} autoComplete="current-password" required />
      <label htmlFor="nouveau">Nouveau mot de passe</label>
      <input
        id="nouveau"
        type="password"
        minLength={12}
        value={nouveau}
        onChange={(e) => setNouveau(e.target.value)}
        autoComplete="new-password"
        required
      />
      <p className="aide">12 caractères au moins.</p>
      <label htmlFor="confirmation">Confirmation</label>
      <input
        id="confirmation"
        type="password"
        value={confirmation}
        onChange={(e) => setConfirmation(e.target.value)}
        autoComplete="new-password"
        required
      />
      <Erreur message={erreur} />
      <div className="actions">
        <button type="submit">Enregistrer</button>
        <button type="button" className="lien" onClick={onAnnuler}>
          Se déconnecter
        </button>
      </div>
    </form>
  );
}
