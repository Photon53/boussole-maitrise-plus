import { lazy, Suspense, useEffect, useState } from "react";
import { api } from "./api.js";
import { MARQUE } from "./marque.js";
import { ETAPES } from "./methodeEtapes.js";
import { DOMAINES_PAR_DEFAUT, ETATS, repartirParcours } from "./parcoursPublics.js";
import Icone from "./ui/Icone.jsx";

// KaTeX n'est chargé que pour la question d'essai, pas pour le reste de l'accueil.
const ExempleQuestion = lazy(() => import("./ExempleQuestion.jsx"));

/** Lit une route publique de l'accueil ; garde `initial` si l'API ne répond pas. */
export function useDonneePublique(chemin, initial, valide) {
  const [valeur, setValeur] = useState(initial);
  useEffect(() => {
    let actif = true;
    api(chemin)
      .then((v) => {
        if (actif && valide(v)) setValeur(v);
      })
      .catch(() => {}); // hors ligne : on garde l'état connu
    return () => {
      actif = false;
    };
  }, [chemin]); // eslint-disable-line react-hooks/exhaustive-deps
  return valeur;
}

// --- Choix de l'espace, par profil -------------------------------------------------------------

/** Lien d'espace : le profil, invisible à l'écran, reste dans le nom lu par un lecteur d'écran. */
function LienEspace({ href, profil, children, secondaire = false }) {
  return (
    <a className={`bouton${secondaire ? " secondaire" : ""}`} href={href} aria-label={`${profil} — ${children}`}>
      {children}
    </a>
  );
}

function Profils() {
  return (
    <section aria-labelledby="titre-espaces" className="accueil-profils">
      <h2 id="titre-espaces">Accéder à mon espace</h2>
      <ul className="profils">
        <li className="carte profil">
          <Icone nom="eleve" taille={32} />
          <h3>Je suis élève</h3>
          <p>Avance à ton rythme : des leçons claires, des exercices corrigés pas à pas et un entraînement adapté à ton niveau.</p>
          <div className="profil-liens">
            <LienEspace href="/eleve" profil="Élève">
              Maths
            </LienEspace>
            <LienEspace href="/anglais/eleve" profil="Élève" secondaire>
              Anglais
            </LienEspace>
          </div>
          <p className="doux profil-aide">Tu te connectes avec le code que t'a donné ton professeur.</p>
        </li>
        <li className="carte profil">
          <Icone nom="professeurs" taille={32} />
          <h3>Je suis parent</h3>
          <p>Suivez le travail de votre enfant : les séances faites, les notions acquises et celles à revoir.</p>
          <div className="profil-liens">
            <LienEspace href="/parent" profil="Parent">
              Espace parent
            </LienEspace>
          </div>
          <p className="doux profil-aide">Votre accès vous est remis par le professeur de votre enfant.</p>
        </li>
        <li className="carte profil">
          <Icone nom="classes" taille={32} />
          <h3>Je suis professeur</h3>
          <p>Vos classes et vos élèves, le tableau de bord, la séance en direct, les cours et le suivi de chaque élève.</p>
          <div className="profil-liens">
            <LienEspace href="/enseignant" profil="Professeur">
              Maths
            </LienEspace>
            {/* Issue #231 : le français ouvre l'espace professeur (tableau de bord), pas l'atelier des dossiers. */}
            <LienEspace href="/enseignant/francais" profil="Professeur" secondaire>
              Français
            </LienEspace>
            <LienEspace href="/anglais" profil="Professeur" secondaire>
              Anglais
            </LienEspace>
          </div>
          <p className="doux profil-aide">Maths et français : un seul compte, la matière se choisit dans l'espace professeur.</p>
        </li>
      </ul>
    </section>
  );
}

// --- La méthode en bref -------------------------------------------------------------------------

/** Les cinq étapes en une ligne chacune ; le détail reste sur la page Méthode, facultative. */
function MethodeCourte({ marque }) {
  return (
    <section aria-labelledby="titre-methode" className="accueil-methode">
      <h2 id="titre-methode">La méthode en cinq étapes</h2>
      <ol className="methode-courte">
        {ETAPES.map((e) => (
          <li key={e.cle}>
            <strong>{e.titre}</strong>
            <span className="doux">{e.court}</span>
          </li>
        ))}
      </ol>
      <p>
        <a href="/methode">{marque.spirale ? "Découvrir la Méthode Spirale" : "Lire la méthode en détail"}</a>
      </p>
    </section>
  );
}

// --- Chiffres clés -----------------------------------------------------------------------------

// Espace insécable normale entre les milliers : l'espace fine de fr-FR est presque invisible à l'écran.
const nombre = (n) => n.toLocaleString("fr-FR").replace(/ /g, " ");

function Chiffres() {
  const chiffres = useDonneePublique("/domaines/chiffres", null, (c) => c && typeof c.questions === "number");
  const elements = [
    chiffres?.questions > 0 && { valeur: nombre(chiffres.questions), texte: "questions corrigées en maths" },
    chiffres?.chapitres > 0 && { valeur: nombre(chiffres.chapitres), texte: "chapitres du programme" },
    chiffres?.seances_anglais > 0 && { valeur: nombre(chiffres.seances_anglais), texte: "séances d'anglais de 90 minutes" },
    { valeur: "En autonomie", texte: "ou avec ses professeurs : des cours à travailler à son rythme" },
  ].filter(Boolean);
  return (
    <section aria-labelledby="titre-chiffres">
      <h2 id="titre-chiffres" className="visuellement-cache">
        En quelques chiffres
      </h2>
      <ul className="chiffres-cles">
        {elements.map((e) => (
          <li key={e.texte}>
            <strong>{e.valeur}</strong> <span>{e.texte}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// --- Comment ça marche --------------------------------------------------------------------------

function Etapes() {
  return (
    <section aria-labelledby="titre-etapes">
      <h2 id="titre-etapes">Comment ça marche</h2>
      <ol className="etapes-accueil">
        <li>
          <h3>Le professeur crée sa classe</h3>
          <p className="doux">Il choisit les chapitres ou les séances, et remet à chaque élève son code de connexion.</p>
        </li>
        <li>
          <h3>L'élève s'entraîne</h3>
          <p className="doux">Leçons, méthodes et exercices progressifs : chaque erreur est expliquée, chaque réussite compte.</p>
        </li>
        <li>
          <h3>Le parent suit les progrès</h3>
          <p className="doux">Il voit le travail fait, les notions acquises et celles à revoir, sans rien installer.</p>
        </li>
      </ol>
    </section>
  );
}

// --- Parcours prêts et en chantier ---------------------------------------------------------------

/** Titre d'un parcours : « Boussole Maths » (ou « PKP Maths »), puis le cycle. */
function TitreParcours({ domaine, prefixe }) {
  return (
    <h4>
      {prefixe} <em>{domaine.matiereLisible}</em> <span className="parcours-cycle">{domaine.cycleLisible}</span>
    </h4>
  );
}

/** Les parcours prêts puis les chantiers ; l'état suit les réglages des domaines, avec un repli statique hors ligne. */
function Parcours({ marque }) {
  const domaines = useDonneePublique("/domaines/publics", DOMAINES_PAR_DEFAUT, (l) => Array.isArray(l) && l.length > 0);
  const { prets, chantiers } = repartirParcours(domaines);

  return (
    <section aria-labelledby="titre-parcours" className="accueil-parcours">
      <h2 id="titre-parcours">Les parcours</h2>
      <p>
        <a href="/enseignements">Comment s'enseignent les maths, l'anglais et le français</a>
      </p>

      <h3 id="titre-prets">Prêts : ouverts aux élèves</h3>
      <ul className="matieres" aria-labelledby="titre-prets">
        {prets.map((d) => (
          <li key={d.code} className={`carte parcours-pret matiere-${d.matiere}`}>
            <div className="parcours-entete">
              <span className="badge">{d.niveauxLisibles}</span>
              <span className="etat-parcours etat-ouvert">
                <span className="point-etat" aria-hidden="true" />
                {ETATS.ouvert.libelle}
              </span>
            </div>
            <TitreParcours domaine={d} prefixe={marque.prefixeParcours} />
            {d.description && <p className="doux">{d.description}</p>}
          </li>
        ))}
      </ul>

      {chantiers.length > 0 && (
        <>
          <h3 id="titre-chantiers">En chantier</h3>
          <p className="doux parcours-intro">
            Ces parcours sont en construction. Ils ouvriront dès que leurs cours et exercices auront été rédigés et validés par des
            professeurs.
          </p>
          <ul className="matieres chantiers" aria-labelledby="titre-chantiers">
            {chantiers.map((d) => (
              <li key={d.code} className={`carte parcours-chantier matiere-${d.matiere}`}>
                <div className="parcours-entete">
                  <span className="badge neutre">{d.niveauxLisibles}</span>
                  <span className={`etat-parcours etat-${d.etat}`} title={ETATS[d.etat].detail}>
                    <span className="point-etat" aria-hidden="true" />
                    {ETATS[d.etat].libelle}
                  </span>
                </div>
                <TitreParcours domaine={d} prefixe={marque.prefixeParcours} />
                <p className="doux">{ETATS[d.etat].detail}.</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

// --- Questions fréquentes ------------------------------------------------------------------------

// `masquee` : réponse rédigée mais retirée de la page pour l'instant (choix du professeur, bêta).
const faq = (nom) => [
  {
    masquee: true,
    question: "Quelles données sont enregistrées sur mon enfant ?",
    reponse:
      "Uniquement son prénom et sa classe : ni nom de famille, ni adresse e-mail, ni date de naissance. Son code personnel est " +
      "enregistré sous une forme illisible (haché). Le site n'utilise aucun traceur publicitaire, et les comptes restés inactifs " +
      "longtemps sont supprimés automatiquement.",
  },
  {
    question: "Que voit le parent dans son espace ?",
    reponse:
      "Le travail de son enfant : les séances faites, les notions acquises, celles à revoir et le temps passé. Un parent ne voit " +
      "que ses propres enfants.",
  },
  {
    question: "Faut-il installer une application ?",
    reponse:
      `Non. ${nom} s'utilise dans le navigateur d'un téléphone, d'une tablette ou d'un ordinateur. Fermer l'onglet ` +
      "déconnecte, pratique sur un poste partagé.",
  },
  {
    masquee: true,
    question: "Qui prépare les cours et les exercices ?",
    reponse:
      "Des professeurs. Les questions sont relues et validées au fil de la bêta par l'équipe pédagogique, et les parcours " +
      "en chantier n'ouvrent qu'une fois leur contenu prêt.",
  },
];

function QuestionsFrequentes({ marque }) {
  return (
    <section aria-labelledby="titre-faq">
      <h2 id="titre-faq">Questions fréquentes</h2>
      <div className="faq">
        {faq(marque.nom).filter((f) => !f.masquee).map((f) => (
          <details key={f.question}>
            <summary>{f.question}</summary>
            <p>{f.reponse}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

// --- Page ---------------------------------------------------------------------------------------

/**
 * Page d'accueil publique, commune aux deux variantes (Boussole Maîtrise+, PKP Éducation) : une action principale (#306 : l'essai),
 * un aperçu de séance, l'essai sans compte, une entrée par profil, la méthode en bref, le fonctionnement, les parcours, la FAQ.
 * `marque` : textes et identité de la variante (voir marque.js) ; seule la présentation change.
 */
/** Issue #171 : entrée « Enseigner ou collaborer avec nous », affichée seulement quand la collecte est ouverte. */
function Collaborer() {
  const etat = useDonneePublique("/collaboration/etat", null, (e) => e && typeof e.ouvert === "boolean");
  if (!etat?.ouvert) return null;
  return (
    <section aria-labelledby="titre-collaborer" className="carte">
      <h2 id="titre-collaborer">Enseigner ou collaborer avec nous</h2>
      <p>Vous êtes professeur, ou vous représentez une école, un institut ou une association ? Présentez-vous.</p>
      <p>
        <a className="bouton secondaire" href="/collaborer">
          Enseigner ou collaborer avec nous
        </a>
      </p>
    </section>
  );
}

// --- Aperçu d'une séance (#306) ----------------------------------------------------------------

/**
 * Image d'une séance, construite en HTML pour rester nette et légère : données fictives, rien de cliquable.
 * Masquée aux lecteurs d'écran, qui lisent la légende. La question diffère de l'essai, pour ne pas en donner la réponse.
 */
function ApercuSeance() {
  return (
    <figure className="apercu-seance">
      <div className="apercu-fenetre" aria-hidden="true">
        <div className="apercu-barre">
          <div>
            <span className="apercu-chapitre">Calcul littéral</span>
            <strong>Développer une expression</strong>
          </div>
          <div className="apercu-avancement">
            <span>Question 3 sur 6</span>
            <span className="apercu-jauge">
              <span style={{ width: "50%" }} />
            </span>
          </div>
        </div>
        <ol className="apercu-rail">
          <li className="fait">Cours</li>
          <li className="fait">Exercice</li>
          <li className="actif">Retour</li>
          <li>Suite</li>
        </ol>
        <div className="apercu-corps">
          <p className="apercu-enonce">
            Développe <span className="apercu-formule">2(x − 5)</span>
          </p>
          <div className="apercu-option">
            <span className="apercu-lettre">A</span>
            <span className="apercu-formule">2x − 5</span>
          </div>
          <div className="apercu-option juste">
            <span className="apercu-lettre">B</span>
            <span className="apercu-formule">2x − 10</span>
            <span className="apercu-etiquette">✓ Bonne réponse</span>
          </div>
          <p className="apercu-verdict">Bien vu : le 2 multiplie chaque terme de la parenthèse.</p>
          <div className="apercu-maitrise">
            <span>Maîtrise de la notion</span>
            <strong>62 %</strong>
          </div>
          <span className="apercu-jauge">
            <span style={{ width: "62%" }} />
          </span>
        </div>
      </div>
      <figcaption>Aperçu d'une séance, avec des données fictives</figcaption>
    </figure>
  );
}

export default function Accueil({ marque = MARQUE }) {
  return (
    <div className="accueil">
      <section className="accueil-hero" aria-labelledby="titre-accueil">
        <div className="accueil-hero-texte">
          <span className="badge accent">{marque.badge}</span>
          <h1 id="titre-accueil">{marque.titre}</h1>
          <p>
            <strong>{marque.accroche}</strong>
          </p>
          <p>{marque.publics}</p>
          {marque.spirale && (
            <p className="spirale-definition">
              Avec la Méthode Spirale, <strong>on revient sur les notions jusqu'à ce qu'elles tiennent</strong> : c'est ça, viser
              la Maîtrise+.
            </p>
          )}
          {/* Issue #306 : l'action principale ouvre l'essai sans compte ; « Découvrir un cours » attend l'arbitrage de #158. */}
          <div className="actions">
            <a className="bouton bouton-principal" href="#titre-exemple">
              Essayer un exercice
            </a>
            <a className="bouton secondaire" href="/eleve">
              J'ai mon code élève
            </a>
            {/* Issue #327 : présentation des trois matières. */}
            <a className="bouton secondaire" href="/enseignements">
              Nos enseignements : maths, anglais, français
            </a>
          </div>
          <p className="doux petit">Sans compte : rien n'est envoyé ni enregistré. Élève d'une classe : utilise ton code.</p>
        </div>
        <ApercuSeance />
      </section>

      <section aria-labelledby="titre-exemple" className="accueil-exemple">
        <h2 id="titre-exemple">Essaie un exercice</h2>
        <p className="doux">Sans compte et sans rien enregistrer : choisis ta réponse, valide-la, puis lis la correction détaillée.</p>
        <Suspense fallback={<p className="doux">Chargement de l'exercice…</p>}>
          <ExempleQuestion />
        </Suspense>
      </section>

      <Profils />
      <MethodeCourte marque={marque} />
      <Chiffres />
      <Etapes />

      <Parcours marque={marque} />
      <QuestionsFrequentes marque={marque} />
      <Collaborer />

      <p className="accroche">
        {marque.conclusion.map((ligne, i) => (
          <span key={ligne}>
            {i > 0 && <br />}
            {ligne}
          </span>
        ))}
      </p>
    </div>
  );
}
