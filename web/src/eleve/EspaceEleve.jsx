import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Erreur } from "../composants.jsx";
import { libelleNiveauParcours } from "../parcours.js";
import { ecrire, lire } from "../stockage.js";
import { AutresEspaces, RepereEleve } from "../ui/Cadre.jsx";
import Cours from "./Cours.jsx";
import Diagnostic from "./Diagnostic.jsx";
import Exercice, { CLE_BILAN, CLE_CIBLE, CLE_SEANCE } from "./Exercice.jsx";
import Historique from "./Historique.jsx";
import DossiersFrancais from "./DossiersFrancais.jsx";
import MonCours from "./MonCours.jsx";
import Redaction from "./Redaction.jsx";
import Progression from "./Progression.jsx";
import ProgressionFrancais from "./ProgressionFrancais.jsx";
import EspaceEnfant, { CLE_ENFANT } from "./EspaceEnfant.jsx";
import { AccueilFrancais, CoursFrancais, PlusFrancais } from "./FrancaisEleve.jsx";
import EcranCours from "./EcranCours.jsx";
import { purgerBrouillons } from "./brouillonLocal.js";
import PkpMath from "../pkpmath/PkpMath.jsx";
import Remarques from "../ui/Remarques.jsx";
import { naviguer } from "../navigation.js";
import { ORIGINES, viderSessionEleve } from "../simulation.js";
import NavigationEleve, { MenuPlus } from "./NavigationEleve.jsx";

const CLE_COMPTE = "pkp.eleve";
// Issue #231 : pages rangées sous « Plus » dans l'espace Français (FR-UI-D5).
const SOUS_PLUS = ["redaction", "mon-cours", "pkp", "historique", "remarques"];
// Issue #306 (UX-D3) : même navigation en maths, les pages secondaires sous « Plus ».
const SOUS_PLUS_MATHS = ["diagnostic", "pkp", "historique", "remarques"];
const PAGES_FRANCAIS = ["redaction", "mon-cours"];

export default function EspaceEleve() {
  // Carte scannée (ou saisie sur la mauvaise page) : c'est peut-être un autre élève sur le même appareil,
  // elle passe avant la session déjà ouverte.
  const [compte, setCompte] = useState(() => (lireCarte() ? null : lire(CLE_COMPTE)));
  // Enfant d'une famille : une seule carte, puis le choix de la matière (PKP Math, Anglais, Français).
  const [enfant, setEnfant] = useState(() => (lireCarte() ? null : lire(CLE_ENFANT)));
  // Issue #231 : l'élève de français arrive sur l'accueil de la matière ; #306 : en maths aussi (reprise de séance).
  const [onglet, setOnglet] = useState("accueil");
  // Issue #306 (UX-D3) : pendant une question, la navigation se retire ; seul « Quitter la séance » reste.
  const [enSeance, setEnSeance] = useState(false);
  const [rubriqueFr, setRubriqueFr] = useState("");
  const [dossierOuvert, setDossierOuvert] = useState(null);
  // Écran de cours en sept étapes (#231) : étape d'arrivée, rubrique et nombre d'exercices du cours ouvert.
  const [infosCours, setInfosCours] = useState(null);
  const [leconOuverte, setLeconOuverte] = useState(null);
  const [ancreLecon, setAncreLecon] = useState(null); // section à montrer : « lecon-cours », « methode-2 »…
  // Leçon ouverte depuis un exercice : la leçon propose d'y revenir, l'exercice n'est pas perdu.
  const [depuisExercice, setDepuisExercice] = useState(false);
  // Demande d'entrainement ciblé, depuis une leçon ou l'historique : { id, libelle, n }.
  const [cible, setCible] = useState(null);

  function voirCours(competenceId, { depuisLExercice = true, ancre = null } = {}) {
    setLeconOuverte(competenceId);
    setAncreLecon(ancre);
    setDepuisExercice(depuisLExercice);
    setOnglet("cours");
  }

  // Inscriptions reliées par le professeur (spécialité, mise à niveau, excellence…) : l'élève change de parcours ici.
  const [mesParcours, setMesParcours] = useState([]);
  const [erreurParcours, setErreurParcours] = useState(null);
  useEffect(() => {
    if (!compte) return setMesParcours([]);
    api("/eleves/moi/parcours", { jeton: compte.jeton }).then(setMesParcours, () => setMesParcours([]));
  }, [compte]);

  // Issue #231 : les brouillons de rédaction expirés sont effacés de l'appareil dès l'ouverture de l'espace élève,
  // même si l'élève ne retourne pas à l'atelier.
  useEffect(() => {
    purgerBrouillons();
  }, []);

  // Issue #231 : à la connexion d'un élève de français, l'accueil de la matière remplace l'entraînement.
  const matiereEleve = compte?.eleve?.matiere;
  const idEleve = compte?.eleve?.id;
  useEffect(() => {
    if (matiereEleve === "francais") setOnglet((o) => (o === "exercice" ? "accueil" : o));
    else setOnglet((o) => (PAGES_FRANCAIS.includes(o) ? "accueil" : o));
  }, [idEleve, matiereEleve]);

  async function changerParcours(eleveId) {
    try {
      const nouveau = await api(`/eleves/moi/parcours/${eleveId}`, { methode: "POST", jeton: compte.jeton });
      // La séance en cours appartient à l'autre parcours : on repart de l'accueil du nouveau.
      ecrire(CLE_SEANCE, null);
      ecrire(CLE_BILAN, null);
      ecrire(CLE_CIBLE, null);
      setCible(null);
      setLeconOuverte(null);
      setHistoriqueDe(null);
      setOnglet("accueil");
      setErreurParcours(null);
      connecter(nouveau);
    } catch (err) {
      setErreurParcours(err.message);
    }
  }

  // Diagnostic des acquis (#162) : onglet visible seulement si le professeur l'a ouvert et qu'il a des questions.
  const [diagnosticVisible, setDiagnosticVisible] = useState(false);
  useEffect(() => {
    if (!compte || compte.eleve.matiere === "francais") return setDiagnosticVisible(false);
    api("/eleves/moi/diagnostic", { jeton: compte.jeton }).then(
      (etat) => setDiagnosticVisible(["a-commencer", "en-cours", "termine"].includes(etat?.statut)),
      () => setDiagnosticVisible(false),
    );
  }, [compte]);

  // Historique filtré sur une compétence (étape « Je vérifie » d'une leçon) ; null = tout.
  const [historiqueDe, setHistoriqueDe] = useState(null);

  function entrainer(competenceId, libelle, niveaux = null) {
    setCible({ id: competenceId, libelle, niveaux, n: Date.now() });
    setDepuisExercice(false);
    setOnglet("exercice");
  }

  function changerOnglet(nouvel) {
    // « Mes cours » (français) revient toujours à la liste des cours.
    if (nouvel === "cours" && compte?.eleve?.matiere === "francais") {
      setDossierOuvert(null);
      setLeconOuverte(null);
    }
    if (nouvel !== "cours") setDepuisExercice(false);
    if (nouvel !== "historique") setHistoriqueDe(null);
    setOnglet(nouvel);
  }

  function voirHistorique(competenceId) {
    setDepuisExercice(false);
    setHistoriqueDe(competenceId);
    setOnglet("historique");
  }

  function connecter(nouveau, durable = compte?.durable ?? false) {
    const avecDuree = { ...nouveau, durable };
    ecrire(CLE_COMPTE, avecDuree, { durable });
    setCompte(avecDuree);
  }

  function quitterInscription() {
    ecrire(CLE_COMPTE, null);
    ecrire(CLE_SEANCE, null);
    ecrire(CLE_BILAN, null);
    ecrire(CLE_CIBLE, null);
    setCompte(null);
  }

  function deconnecter() {
    quitterInscription();
    ecrire(CLE_ENFANT, null);
    setEnfant(null);
    // Simulation (issue #184) : expirée, révoquée ou terminée, on revient à l'espace d'origine.
    if (compte?.simulation) {
      viderSessionEleve();
      naviguer(ORIGINES[compte.simulation.role]?.vers ?? "/");
    }
  }

  async function reinitialiserSimulation() {
    if (!window.confirm("Effacer les réponses, la progression et le travail de cet élève fictif ?")) return;
    try {
      const nouveau = await api("/eleves/moi/simulation/reinitialiser", { methode: "POST", jeton: compte.jeton });
      ecrire(CLE_SEANCE, null);
      ecrire(CLE_BILAN, null);
      ecrire(CLE_CIBLE, null);
      setCible(null);
      setLeconOuverte(null);
      setHistoriqueDe(null);
      setOnglet("accueil");
      setErreurParcours(null);
      connecter({ jeton: nouveau.jeton, eleve: nouveau.eleve, simulation: nouveau.simulation }, false);
    } catch (err) {
      if (err.status === 401) return deconnecter();
      setErreurParcours(err.message);
    }
  }

  async function terminerSimulation() {
    // Le serveur révoque le jeton ; même s'il ne répond pas, la session locale est fermée.
    await api("/eleves/moi/simulation/fermer", { methode: "POST", jeton: compte.jeton }).catch(() => {});
    deconnecter();
  }

  function connexionCarte(reponse, durable) {
    if (reponse.type === "enfant") {
      const session = { jeton: reponse.jeton, enfant: reponse.enfant, durable };
      ecrire(CLE_ENFANT, session, { durable });
      setEnfant(session);
    } else {
      connecter(reponse.type === "eleve" ? { jeton: reponse.jeton, eleve: reponse.eleve } : reponse, durable);
    }
  }

  if (!compte && enfant)
    return (
      <EspaceEnfant
        session={enfant}
        onOuvrirMaths={(inscription) => connecter(inscription, enfant.durable)}
        onDeconnexion={deconnecter}
      />
    );
  if (!compte) return <ConnexionEleve onConnexion={connexionCarte} />;

  const francais = compte.eleve.matiere === "francais";
  // L'écran de séance sert « S'entraîner » ; en maths, il sert aussi « Accueil » (#306).
  const ecranSeance = onglet === "exercice" || (!francais && onglet === "accueil");
  const navigationMasquee = enSeance && ecranSeance;

  /** Ouvre un cours de français (#231) : un dossier, ou l'écran de cours en sept étapes à l'étape où en est
   * l'élève ; sans leçon, l'entraînement (ou la rédaction). `etape` force l'étape d'arrivée. */
  function ouvrirCoursFrancais(c, etape = null) {
    if (c.type === "dossier") {
      setLeconOuverte(null);
      setDossierOuvert(c.code);
      setOnglet("cours");
    } else if (c.a_une_lecon) {
      setDossierOuvert(null);
      setInfosCours({ etape: etape ?? c.etape, rubrique: c.rubrique, nbQuestions: c.nb_questions });
      voirCours(c.competence_id, { depuisLExercice: false });
    } else if (c.rubrique === "redaction") {
      changerOnglet("redaction");
    } else if (c.competence_id) {
      entrainer(c.competence_id, c.titre);
    }
  }

  return (
    <>
      {compte.simulation && (
        <BandeauSimulation
          simulation={compte.simulation}
          onReinitialiser={reinitialiserSimulation}
          onRetour={terminerSimulation}
        />
      )}
      <div className="barre-session">
        <p>
          Bonjour <strong>{compte.eleve.prenom}</strong>{" "}
          <span className="doux">
            · {compte.eleve.code_classe}
            {compte.eleve.matiere === "francais"
              ? ` · Français · ${compte.eleve.niveau}`
              : compte.eleve.parcours && ` · ${libelleNiveauParcours(compte.eleve.niveau, compte.eleve.parcours)}`}
          </span>
        </p>
        {mesParcours.length > 1 && (
          <div className="choix-parcours">
            <label htmlFor="mon-parcours">Mon parcours</label>
            <select id="mon-parcours" value={compte.eleve.id} onChange={(e) => changerParcours(Number(e.target.value))}>
              {mesParcours.map((p) => (
                <option key={p.eleve_id} value={p.eleve_id}>
                  {libelleNiveauParcours(p.niveau, p.parcours)} ({p.code_classe})
                </option>
              ))}
            </select>
          </div>
        )}
        {compte.simulation ? null : enfant ? (
          <button className="lien" onClick={quitterInscription}>
            ← Mes matières
          </button>
        ) : (
          <button className="lien" onClick={deconnecter}>
            Ce n'est pas moi
          </button>
        )}
      </div>
      <Erreur message={erreurParcours} />
      {/* Issue #306 (UX-D3) : cinq entrées en maths comme en français ; retirées pendant une question. */}
      {!navigationMasquee && (
        <NavigationEleve
          valeur={(francais ? SOUS_PLUS : SOUS_PLUS_MATHS).includes(onglet) ? "plus" : onglet}
          onChange={changerOnglet}
          entrees={[
            ["accueil", "Accueil", "accueil"],
            ["cours", francais ? "Mes cours" : "Cours", "cours"],
            ["exercice", "S'entraîner", "exercices"],
            ["progression", "Ma progression", "tableau"],
            ["plus", "Plus", "menu"],
          ]}
        />
      )}
      {/* Toujours monté, seulement masqué : aller au cours ne fait pas perdre la question ni sa correction.
          En maths, « Accueil » (reprise, travail récent) et « S'entraîner » (choix des chapitres) sont deux vues de la
          même séance (#306). */}
      <div hidden={!ecranSeance}>
        {francais && (
          <p className="carte doux" role="note">
            Ici, les exercices des cours ouverts par ta professeure, corrigés tout de suite. Les textes, les dossiers et la
            rédaction sont dans « Mes cours ».
          </p>
        )}
        <Exercice
          key={compte.eleve.id}
          jeton={compte.jeton}
          onExpire={deconnecter}
          onVoirCours={voirCours}
          cible={cible}
          francais={francais}
          vue={francais ? "complet" : onglet === "accueil" ? "accueil" : "choix"}
          onChoisirChapitres={() => changerOnglet("exercice")}
          onQuitter={() => changerOnglet("accueil")}
          onEnSeance={setEnSeance}
        />
      </div>
      {onglet === "plus" && !francais && (
        <MenuPlus
          onAller={changerOnglet}
          entrees={[
            ...(diagnosticVisible ? [["diagnostic", "Diagnostic", "Faire le point sur tes acquis, à la demande de ton professeur."]] : []),
            ["pkp", "Fiches et PDF", "Résumés, cours et fiches des chapitres ouverts."],
            ["historique", "Mon historique", "Tes réponses et leurs corrections."],
            ["remarques", "Remarques", "Signaler une erreur ou faire une suggestion."],
          ]}
        />
      )}
      {onglet === "accueil" && francais && (
        <AccueilFrancais
          key={`accueil-${compte.eleve.id}`}
          jeton={compte.jeton}
          onExpire={deconnecter}
          onOuvrir={ouvrirCoursFrancais}
          onRubrique={(r) => {
            setRubriqueFr(r);
            changerOnglet("cours");
          }}
          onAller={changerOnglet}
        />
      )}
      {onglet === "plus" && francais && <PlusFrancais onAller={changerOnglet} />}
      {onglet === "mon-cours" && <MonCours key={compte.eleve.id} jeton={compte.jeton} onExpire={deconnecter} sansDossiers={francais} />}
      {onglet === "redaction" && <Redaction key={compte.eleve.id} jeton={compte.jeton} onExpire={deconnecter} />}
      {/* Issue #217 : les dossiers de français validés et ouverts à la classe apparaissent aussi dans « Cours ». */}
      {onglet === "cours" && francais && leconOuverte == null && (dossierOuvert ? (
        <DossiersFrancais
          key={`dossier-${dossierOuvert}`}
          jeton={compte.jeton}
          onExpire={deconnecter}
          codeOuvert={dossierOuvert}
          onFermer={() => setDossierOuvert(null)}
        />
      ) : (
        <CoursFrancais
          key={`cours-${compte.eleve.id}`}
          jeton={compte.jeton}
          onExpire={deconnecter}
          rubrique={rubriqueFr}
          onRubrique={setRubriqueFr}
          onOuvrir={ouvrirCoursFrancais}
          onLecon={(c) => ouvrirCoursFrancais(c, 2)}
        />
      ))}
      {onglet === "cours" && francais && leconOuverte != null && (
        <EcranCours
          key={`cours-${leconOuverte}`}
          jeton={compte.jeton}
          onExpire={deconnecter}
          competenceId={leconOuverte}
          // Brouillon de rédaction gardé sur l'appareil : pour l'élève lui-même, jamais en simulation par un adulte.
          eleveId={compte.simulation ? null : compte.eleve.id}
          // Arrivée depuis une correction (« Relire le cours ») : la leçon, étape « Comprendre ».
          etapeInitiale={depuisExercice || ancreLecon ? 2 : infosCours?.etape}
          rubrique={infosCours?.rubrique}
          nbQuestions={infosCours?.nbQuestions ?? null}
          onRetour={() => {
            if (depuisExercice) changerOnglet("exercice");
            else setLeconOuverte(null);
            setInfosCours(null);
          }}
          onEntrainer={entrainer}
          onVoirHistorique={voirHistorique}
        />
      )}
      {onglet === "cours" && !francais && (
        <Cours
          key={compte.eleve.id}
          jeton={compte.jeton}
          onExpire={deconnecter}
          competenceId={leconOuverte}
          ancre={ancreLecon}
          onChoisir={(id) => {
            setLeconOuverte(id);
            setAncreLecon(null);
            if (id === null) setDepuisExercice(false);
          }}
          onRetourExercice={depuisExercice ? () => changerOnglet("exercice") : null}
          onEntrainer={entrainer}
          onVoirHistorique={voirHistorique}
        />
      )}
      {onglet === "historique" && (
        <Historique
          key={compte.eleve.id}
          jeton={compte.jeton}
          onExpire={deconnecter}
          chemin="/eleves/moi/historique"
          competenceId={historiqueDe}
          onToutVoir={() => setHistoriqueDe(null)}
          onVoirCours={(id) => voirCours(id, { depuisLExercice: false })}
          onEntrainer={entrainer}
        />
      )}
      {onglet === "pkp" && (
        <PkpMath
          key={compte.eleve.id}
          jeton={compte.jeton}
          onExpire={deconnecter}
          niveauParDefaut={compte.eleve.niveau}
          // Issue #329 : les fiches de la matière de sa classe seulement.
          matiere={francais ? "francais" : "maths"}
          intro="Les chapitres ouverts par ton professeur : résumé de cours, cours complet, fiche d'exercices et corrigé, à lire ici ou à exporter en PDF."
        />
      )}
      {onglet === "diagnostic" && <Diagnostic key={compte.eleve.id} jeton={compte.jeton} onExpire={deconnecter} />}
      {onglet === "progression" && !francais && <Progression key={compte.eleve.id} jeton={compte.jeton} onExpire={deconnecter} />}
      {onglet === "progression" && francais && (
        <ProgressionFrancais key={compte.eleve.id} jeton={compte.jeton} onExpire={deconnecter} onOuvrir={ouvrirCoursFrancais} />
      )}
      {onglet === "remarques" && <Remarques jeton={compte.jeton} onExpire={deconnecter} tutoiement />}
    </>
  );
}

/** Bandeau permanent de la vue élève simulée (issue #184) : contexte, réinitialisation, retour à l'espace d'origine. */
export function BandeauSimulation({ simulation, onReinitialiser, onRetour }) {
  const origine = ORIGINES[simulation.role] ?? ORIGINES.enseignant;
  const fin = simulation.expire_le
    ? new Date(simulation.expire_le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
    : null;
  return (
    <section className="bandeau-simulation" aria-label="Simulation élève">
      <p>
        <strong>Simulation élève</strong> · {simulation.domaine} · {simulation.niveau} · classe {simulation.code_classe}
        <br />
        <span>
          Élève fictif : vos essais n'apparaissent ni chez le professeur, ni dans les statistiques, ni chez les familles.
          {fin && ` Simulation ouverte jusqu'à ${fin}.`}
        </span>
      </p>
      <div className="actions">
        <button type="button" className="secondaire" onClick={onReinitialiser}>
          Réinitialiser la simulation
        </button>
        <button type="button" onClick={onRetour}>
          {origine.libelle}
        </button>
      </div>
    </section>
  );
}

/** Contenu du QR code de la carte élève : « /eleve#carte=identifiant.code ».
 * Identifiant à l'ancien format (« lina-k7m4 ») ou au nouveau (« Lina1 », majuscule comprise, RGPD-1 #87).
 * Le fragment (#…) n'est jamais envoyé au serveur ni conservé dans ses journaux. */
export function lireCarte(fragment = window.location.hash) {
  const m = /^#carte=([A-Za-z0-9-]+)\.([A-Za-z0-9]+)$/.exec(fragment || "");
  return m ? { identifiant: m[1], code: m[2] } : null;
}

export function ConnexionEleve({ onConnexion }) {
  const carte = lireCarte();
  const [mode, setMode] = useState("identifiant");
  const [identifiant, setIdentifiant] = useState(carte?.identifiant ?? "");
  const [prenom, setPrenom] = useState("");
  const [code, setCode] = useState("");
  const [codePersonnel, setCodePersonnel] = useState(carte?.code ?? "");
  // QR code scanné : c'est le téléphone ou la tablette de l'élève, on garde la session.
  const [resterConnecte, setResterConnecte] = useState(Boolean(carte));
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);

  async function envoyer(chemin, corps, durable) {
    setErreur(null);
    setEnvoi(true);
    try {
      onConnexion(await api(chemin, { methode: "POST", corps }), durable);
    } catch (err) {
      if (err.status === 409 && corps.identifiant) {
        // Carte PKP Anglais saisie ici : même connexion directe que son QR code, sur la page élève d'anglais.
        const id = corps.identifiant.trim().toLowerCase();
        const codeCarte = corps.code_personnel.toUpperCase().replace(/[\s-]/g, "");
        window.location.assign(`/anglais/eleve#carte=${id}.${codeCarte}`);
        return;
      }
      setErreur(
        err.status === 401
          ? `${err.message} Vérifie ${mode === "identifiant" ? "ta carte" : "avec ton professeur"}.`
          : err.message,
      );
      setCodePersonnel("");
    } finally {
      setEnvoi(false);
    }
  }

  // Arrivée par le QR code : on efface le code de la barre d'adresse et on se connecte directement.
  useEffect(() => {
    if (!carte) return;
    window.history.replaceState(null, "", window.location.pathname);
    envoyer(
      "/enfants/connexion",
      { identifiant: carte.identifiant, code_personnel: carte.code, rester_connecte: true },
      true,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function soumettre(e) {
    e.preventDefault();
    if (mode === "identifiant") {
      envoyer(
        "/enfants/connexion",
        { identifiant, code_personnel: codePersonnel, rester_connecte: resterConnecte },
        resterConnecte,
      );
    } else {
      envoyer("/eleves/connexion", { prenom, code_classe: code, code_personnel: codePersonnel }, false);
    }
  }

  const complet =
    codePersonnel.trim() && (mode === "identifiant" ? identifiant.trim() : prenom.trim() && code.trim());

  return (
    <form className="carte carte-etroite" onSubmit={soumettre}>
      <RepereEleve matiere="Maths · Anglais · Français" />
      <h1>Connexion élève</h1>
      {mode === "identifiant" ? (
        <>
          <p className="doux">Entre l'identifiant et le code personnel inscrits sur ta carte, ou scanne son QR code.</p>
          <label htmlFor="identifiant">Identifiant</label>
          <input
            id="identifiant"
            value={identifiant}
            onChange={(e) => setIdentifiant(e.target.value.toLowerCase())}
            placeholder="ex. lina-k7m4"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={40}
            required
          />
        </>
      ) : (
        <>
          <p className="doux">Entre ton prénom, le code de ta classe et ton code personnel, donnés par ton professeur.</p>
          <label htmlFor="prenom">Prénom</label>
          <input id="prenom" value={prenom} onChange={(e) => setPrenom(e.target.value)} autoComplete="given-name" maxLength={50} required />
          <label htmlFor="code">Code classe</label>
          <input
            id="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ex. 1RE-SPE-7KQ4M"
            autoComplete="off"
            spellCheck={false}
            maxLength={20}
            required
          />
        </>
      )}
      <label htmlFor="code-personnel">Code personnel</label>
      <input
        id="code-personnel"
        type="password"
        value={codePersonnel}
        onChange={(e) => setCodePersonnel(e.target.value.toUpperCase())}
        placeholder="6 caractères"
        autoComplete="current-password"
        spellCheck={false}
        maxLength={20}
        required
      />
      <p className="aide">
        Ne le donne à personne : il protège ton compte. Code oublié ou carte perdue : demande un nouveau code à ton
        professeur (ou à tes parents si tu as une carte de famille).
      </p>
      {mode === "identifiant" && (
        <label className="case">
          <input type="checkbox" checked={resterConnecte} onChange={(e) => setResterConnecte(e.target.checked)} />
          Rester connecté sur cet appareil (30 jours). À ne pas cocher sur un ordinateur du lycée.
        </label>
      )}
      <Erreur message={erreur} />
      <div className="actions">
        <button type="submit" disabled={envoi || !complet}>
          {envoi ? "Connexion…" : "Commencer"}
        </button>
      </div>
      <p className="aide">
        {mode === "identifiant" ? (
          <button type="button" className="lien" onClick={() => setMode("classe")}>
            Je n'ai pas de carte : me connecter avec mon prénom et le code de ma classe
          </button>
        ) : (
          <button type="button" className="lien" onClick={() => setMode("identifiant")}>
            Me connecter avec l'identifiant de ma carte
          </button>
        )}
      </p>
      <p className="aide">
        Seuls ton prénom et ta classe sont enregistrés. <a href="/charte">Les règles de Boussole</a>
      </p>
      <AutresEspaces />
    </form>
  );
}
