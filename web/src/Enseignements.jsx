// Issue #327 — Page publique de présentation des enseignements (Claude)
// Comment s'enseignent les maths, l'anglais et le français dans l'application, pour un public qui découvre le
// projet (séminaire, famille, établissement). Commune aux deux variantes : seuls le nom et la méthode suivent
// `marque` (pas de « Spirale » ni de « Maîtrise+ » en PKP Éducation). L'état de chaque parcours vient de
// GET /domaines/publics, avec le repli statique de l'accueil : la page n'annonce rien qui ne soit ouvert.
import { MARQUE } from "./marque.js";
import { useDonneePublique } from "./Accueil.jsx";
import { ETAPES } from "./methodeEtapes.js";
import { DOMAINES_PAR_DEFAUT, ETATS, repartirParcours } from "./parcoursPublics.js";

/** Le fil de chaque matière : pour qui, comment on apprend, qui fait quoi. Textes fixes, relus avec l'équipe. */
const MATIERES = [
  {
    code: "maths",
    titre: "Mathématiques",
    resume: "Le programme chapitre par chapitre, avec un entraînement progressif et une correction détaillée de chaque exercice.",
    apprendre: [
      "Chaque chapitre suit les cinq étapes de la méthode : comprendre, mémoriser, s'entraîner, se dépasser, vérifier.",
      "Cinq niveaux de difficulté : les niveaux 1 à 3 pour appliquer une méthode, les niveaux 4 et 5 pour combiner plusieurs notions et chercher.",
      "Chaque erreur est expliquée pas à pas, avec la partie du cours à relire ; la correction n'apparaît qu'après la réponse de l'élève.",
      "Des parcours complémentaires : revoir les bases de l'année précédente, aller plus loin (excellence, olympiades), préparer les examens.",
    ],
    roles: {
      eleve: "Travaille les chapitres ouverts à sa classe, à son rythme, et voit sa maîtrise de chaque compétence.",
      professeur: "Ouvre les chapitres à sa classe, suit chaque élève et anime une séance en direct.",
      parent: "Voit les séances faites, les notions acquises et celles à revoir.",
    },
    exemple: "Sur la page d'accueil, « Essaie une question » montre une question corrigée, sans compte.",
  },
  {
    code: "anglais",
    titre: "Anglais",
    resume:
      "Des séances collectives de 90 minutes, prêtes à animer, pour des groupes de 8 à 10 collégiens de niveaux différents.",
    apprendre: [
      "Une séance par objectif du programme, avec la priorité à l'oral et à la communication, sans négliger la lecture et l'écriture.",
      "Des étapes minutées, des fiches d'activité et les erreurs fréquentes à anticiper, pour un groupe aux niveaux variés.",
      "Un pack animateur et un pack élève imprimables : un intervenant non spécialiste peut préparer et animer la séance.",
      "Un quiz corrigé tout de suite et une auto-évaluation « I can » ; une séance n'est proposée aux élèves qu'après sa validation par un professeur.",
    ],
    roles: {
      eleve: "Retrouve les séances validées de son niveau, fait le quiz et dit ce qu'il sait faire (« I can »).",
      professeur: "Prépare la séance, imprime les packs et suit, pour chaque élève, le score au quiz et l'auto-évaluation.",
      parent: "Suit la progression de son enfant en anglais.",
    },
    exemple: "Une séance type : mise en route orale, activités en petits groupes, puis bilan collectif.",
  },
  {
    code: "francais",
    titre: "Français",
    resume:
      "La langue, la lecture et l'écriture, travaillées par rubriques, avec une préparation au brevet en 3e. Parcours en construction avec des classes pilotes.",
    apprendre: [
      "Quatre rubriques : lire et comprendre, grammaire, conjugaison, rédaction.",
      "Des cours interactifs : leçon, exercices corrigés automatiquement et sujets de rédaction.",
      "Des dossiers d'entraînement au brevet : quiz corrigé, auto-évaluation « Je sais », réponses rédigées relues par le professeur.",
      "Le professeur ouvre lui-même chaque cours ou dossier à sa classe, une fois son contenu validé.",
    ],
    roles: {
      eleve: "Travaille les cours et dossiers que son professeur a ouverts à sa classe.",
      professeur: "Prépare, ouvre et suit : tableau de bord de la classe, réponses rédigées et retours.",
      parent: "Suit la progression de son enfant dès que le parcours est ouvert à sa classe.",
    },
    exemple: "Un dossier type : un texte à lire, des questions de compréhension, un point de langue, puis une rédaction.",
  },
];

const ROLES = [
  ["eleve", "L'élève"],
  ["professeur", "Le professeur"],
  ["parent", "Le parent"],
];

/** Ce que les trois matières partagent, et qui rassure un public qui découvre le projet. */
const COMMUN = [
  ["La correction après la réponse", "L'élève cherche d'abord : la solution ne lui est jamais envoyée avant qu'il ait répondu."],
  ["Le professeur garde la main", "Il relit les contenus, choisit ce qu'il ouvre à sa classe et suit chaque élève ; l'outil ne remplace pas la classe."],
  ["Des données réduites au minimum", "Pour un élève : son prénom et sa classe, sans nom de famille ni adresse e-mail."],
  ["Rien à installer", "Un navigateur suffit, sur téléphone, tablette ou ordinateur."],
];

/** État des parcours d'une matière : « Ouvert » ou « En construction », par cycle, en toutes lettres. */
function EtatsMatiere({ domaines }) {
  return (
    <ul className="etats-matiere" aria-label="État des parcours">
      {domaines.map((d) => (
        <li key={d.code}>
          <span className={`etat-parcours etat-${d.etat}`} title={ETATS[d.etat]?.detail}>
            <span className="point-etat" aria-hidden="true" />
            {d.cycleLisible[0].toUpperCase() + d.cycleLisible.slice(1)} : {ETATS[d.etat]?.libelle ?? d.etat}
          </span>
          <span className="doux petit"> ({d.niveauxLisibles})</span>
        </li>
      ))}
    </ul>
  );
}

function Matiere({ matiere, domaines }) {
  const id = `enseignement-${matiere.code}`;
  return (
    <section aria-labelledby={id} className={`carte enseignement matiere-${matiere.code}`}>
      <h2 id={id}>
        <em>{matiere.titre}</em>
      </h2>
      <p>
        <strong>{matiere.resume}</strong>
      </p>
      {domaines.length > 0 && <EtatsMatiere domaines={domaines} />}
      <h3>Comment on apprend</h3>
      <ul>
        {matiere.apprendre.map((ligne) => (
          <li key={ligne}>{ligne}</li>
        ))}
      </ul>
      <h3>Qui fait quoi</h3>
      <dl className="roles-matiere">
        {ROLES.map(([cle, libelle]) => (
          <div key={cle}>
            <dt>{libelle}</dt>
            <dd>{matiere.roles[cle]}</dd>
          </div>
        ))}
      </dl>
      <p className="exemple-geste">{matiere.exemple}</p>
    </section>
  );
}

export default function Enseignements({ marque = MARQUE }) {
  const liste = useDonneePublique("/domaines/publics", DOMAINES_PAR_DEFAUT, (l) => Array.isArray(l) && l.length > 0);
  const { prets, chantiers } = repartirParcours(liste);
  const tous = [...prets, ...chantiers];
  const domainesDe = (code) => tous.filter((d) => d.matiere === code).sort((a, b) => a.cycle.localeCompare(b.cycle));

  return (
    <div className="enseignements">
      <section className="accueil-hero" aria-labelledby="titre-enseignements">
        <span className="badge accent">{marque.badge}</span>
        <h1 id="titre-enseignements">Les enseignements de {marque.nom} {marque.suffixe}</h1>
        <p>
          <strong>Mathématiques, anglais et français : trois matières, une même exigence.</strong> Des cours clairs, un
          entraînement corrigé et des professeurs qui gardent la main sur ce que travaillent leurs élèves.
        </p>
        <nav aria-label="Sommaire des matières" className="actions">
          {MATIERES.map((m) => (
            <a key={m.code} className="bouton secondaire" href={`#enseignement-${m.code}`}>
              {m.titre}
            </a>
          ))}
        </nav>
      </section>

      <section aria-labelledby="titre-coup-oeil" className="carte">
        <h2 id="titre-coup-oeil">En un coup d'œil</h2>
        <div className="tableau-defilant" tabIndex={0} role="region" aria-label="Tableau des trois matières, défilable">
          <table>
            <caption className="visuellement-cache">Les trois matières comparées</caption>
            <thead>
              <tr>
                <th scope="col">Matière</th>
                <th scope="col">Format</th>
                <th scope="col">Parcours ouverts</th>
              </tr>
            </thead>
            <tbody>
              {MATIERES.map((m) => {
                const ouverts = domainesDe(m.code).filter((d) => d.etat === "ouvert");
                return (
                  <tr key={m.code}>
                    <th scope="row">{m.titre}</th>
                    <td>{m.resume}</td>
                    <td>{ouverts.length ? ouverts.map((d) => `${d.cycleLisible[0].toUpperCase()}${d.cycleLisible.slice(1)} (${d.niveauxLisibles})`).join(" ; ") : "En construction"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {MATIERES.map((m) => (
        <Matiere key={m.code} matiere={m} domaines={domainesDe(m.code)} />
      ))}

      <section aria-labelledby="titre-methode-commune" className="carte">
        <h2 id="titre-methode-commune">Une méthode commune en cinq étapes</h2>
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

      <section aria-labelledby="titre-commun" className="carte">
        <h2 id="titre-commun">Ce qui vaut pour les trois matières</h2>
        <ul className="parcours-methode">
          {COMMUN.map(([titre, texte]) => (
            <li key={titre}>
              <strong>{titre}</strong>
              <p>{texte}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="actions">
        <a className="bouton" href="/eleve">
          Commencer à travailler
        </a>
        <a className="bouton secondaire" href="/">
          Retour à l'accueil
        </a>
      </div>
    </div>
  );
}
