// PKP Math : résumés de cours, fiches d'exercices et corrigés par chapitre, à lire à l'écran ou à exporter
// en PDF. Même module pour l'élève, l'enfant d'une famille, le parent, le professeur et l'administrateur :
// l'API ne renvoie que ce que chacun a le droit de lire (voir api/app/routes/pkp_math.py).
//
// L'export passe par l'impression du navigateur (« Enregistrer au format PDF ») : les formules, rendues par
// KaTeX, gardent toute leur qualité. Tant qu'un contenu n'est pas validé, chaque page porte « NON VALIDÉ ».
//
// Issue #178 : un adulte choisit le PDF élève ou le PDF professeur. Le PDF élève est imprimé à partir du
// document demandé à l'API en version élève (`?version=eleve`) : aucune solution ni aucun corrigé n'arrive
// dans le navigateur pour ce PDF, et l'impression est refusée si l'API en renvoyait quand même.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../api.js";
import { Difficulte, Erreur, Onglets, solutionLisible } from "../composants.jsx";
import { Maths } from "../maths.jsx";
import { NIVEAUX, PARCOURS_PAR_NIVEAU } from "../parcours.js";
import { Modale } from "../ui/Cadre.jsx";

export const DOCUMENTS = [
  ["resume", "Résumé de cours"],
  ["cours", "Cours complet"],
  ["exercices", "Fiche d'exercices"],
  ["corrige", "Corrigé"],
];
const NOM_NIVEAU = Object.fromEntries(NIVEAUX);
const MARQUES = { maths: "Boussole Maths", francais: "Boussole Français" };
const marque = (doc) => MARQUES[doc.matiere] ?? "Boussole";
export const VERSIONS = [
  ["eleve", "PDF élève — sans aucun corrigé"],
  ["professeur", "PDF professeur — avec corrigés"],
];

/** Vrai si le document ne contient aucune solution ni aucun corrigé (contrôle avant d'imprimer le PDF élève). */
export function sansCorrige(doc) {
  return doc.version === "eleve" && doc.competences.every((c) => c.questions.every((q) => !q.solution && !q.correction));
}
// Rubriques des chapitres de français (#177) : indépendantes des niveaux.
export const RUBRIQUES = [
  ["conjugaison", "Conjugaison"],
  ["grammaire", "Grammaire"],
  ["redaction", "Rédaction"],
  ["mon_cours", "Mon cours"],
];

const MATIERES = [
  ["maths", "Maths"],
  ["francais", "Français"],
];

function rang(ch) {
  const niveaux = NIVEAUX.map(([v]) => v);
  return [niveaux.indexOf(ch.niveau), (PARCOURS_PAR_NIVEAU[ch.niveau] ?? []).indexOf(ch.parcours), ch.ordre];
}

function trier(chapitres) {
  return [...chapitres].sort((a, b) => {
    const [x, y] = [rang(a), rang(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}

/** Catalogue des chapitres puis document du chapitre choisi. `niveauParDefaut` : niveau de l'élève.
 * `matiere` (#329) : seulement les chapitres de cette matière (« maths » dans l'espace professeur et l'administration). */
export default function PkpMath({ jeton, onExpire, niveauParDefaut = null, intro = null, adulte = false, matiere = null }) {
  const [chapitres, setChapitres] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [niveau, setNiveau] = useState(niveauParDefaut ?? "");
  const [parcours, setParcours] = useState("");
  const [rubrique, setRubrique] = useState("");
  const [choixMatiere, setChoixMatiere] = useState("");
  const [ouvert, setOuvert] = useState(null);

  useEffect(() => {
    api(`/pkp-math/catalogue${matiere ? `?matiere=${matiere}` : ""}`, { jeton }).then(
      (liste) => {
        const tries = trier(liste);
        setChapitres(tries);
        // Le niveau proposé n'a pas de chapitre : on montre tout ce qui est permis.
        const niveaux = new Set(tries.map((c) => c.niveau));
        setNiveau((n) => (niveaux.has(n) ? n : niveaux.size === 1 ? [...niveaux][0] : ""));
      },
      (err) => (err.status === 401 && onExpire ? onExpire() : setErreur(err.message)),
    );
  }, [jeton, onExpire, matiere]);

  if (ouvert)
    return <DocumentChapitre id={ouvert} jeton={jeton} onExpire={onExpire} adulte={adulte} onRetour={() => setOuvert(null)} />;
  if (erreur) return <Erreur message={erreur} />;
  if (!chapitres) return <p className="doux">Chargement des chapitres…</p>;

  // Issue #329 : une seule matière à la fois. Sans `matiere` imposée (parent d'un enfant inscrit en maths et en
  // français), le lecteur choisit la matière ; les maths d'abord.
  const matiereDe = (c) => c.matiere ?? "maths";
  const matieresDispo = MATIERES.filter(([v]) => chapitres.some((c) => matiereDe(c) === v));
  const matiereVue =
    matiere ?? (matieresDispo.some(([v]) => v === choixMatiere) ? choixMatiere : matieresDispo[0]?.[0] ?? "maths");
  const deLaMatiere = chapitres.filter((c) => matiereDe(c) === matiereVue);
  const niveaux = [...new Set(deLaMatiere.map((c) => c.niveau))];
  const visibles = deLaMatiere.filter(
    (c) => (!niveau || c.niveau === niveau) && (!parcours || c.parcours === parcours) && (!rubrique || c.rubrique === rubrique),
  );
  const rubriquesDispo = RUBRIQUES.filter(([v]) => deLaMatiere.some((c) => c.rubrique === v));
  const parcoursDispo = [...new Map(deLaMatiere.filter((c) => !niveau || c.niveau === niveau).map((c) => [c.parcours, c.libelle_parcours]))];
  const changerMatiere = (m) => {
    setChoixMatiere(m);
    setRubrique("");
    setParcours("");
    const niveauxDe = new Set(chapitres.filter((c) => matiereDe(c) === m).map((c) => c.niveau));
    setNiveau(niveauParDefaut && niveauxDe.has(niveauParDefaut) ? niveauParDefaut : niveauxDe.size === 1 ? [...niveauxDe][0] : "");
  };
  const groupes = [];
  for (const ch of visibles) {
    const cle = `${ch.niveau} · ${ch.libelle_parcours}`;
    if (groupes.at(-1)?.cle !== cle) groupes.push({ cle, niveau: ch.niveau, libelle: ch.libelle_parcours, chapitres: [] });
    groupes.at(-1).chapitres.push(ch);
  }

  return (
    <section className="pkp-math" aria-labelledby="titre-pkp-math">
      <div className="pkp-math-entete">
        <h2 id="titre-pkp-math">{matiereVue === "francais" ? "Boussole Français" : "Boussole Maths"}</h2>
        <p className="doux">
          {intro ?? "Pour chaque chapitre : le résumé de cours, le cours complet, une fiche d'exercices et son corrigé, à lire ici ou à exporter en PDF."}
        </p>
      </div>
      {chapitres.length === 0 ? (
        <p className="doux">Aucun chapitre n'est encore disponible.</p>
      ) : (
        <>
          <div className="filtres-pkp">
            {!matiere && matieresDispo.length > 1 && (
              <label>
                Matière
                <select value={matiereVue} onChange={(e) => changerMatiere(e.target.value)}>
                  {matieresDispo.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            )}
            {rubriquesDispo.length > 0 && (
              <label>
                Rubrique
                <select value={rubrique} onChange={(e) => setRubrique(e.target.value)}>
                  <option value="">Toutes les rubriques</option>
                  {rubriquesDispo.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            )}
            {niveaux.length > 1 && (
              <label>
                Niveau
                <select value={niveau} onChange={(e) => { setNiveau(e.target.value); setParcours(""); }}>
                  <option value="">Tous les niveaux</option>
                  {niveaux.map((n) => <option key={n} value={n}>{NOM_NIVEAU[n] ?? n}</option>)}
                </select>
              </label>
            )}
            {parcoursDispo.length > 1 && (
              <label>
                Parcours
                <select value={parcours} onChange={(e) => setParcours(e.target.value)}>
                  <option value="">Tous les parcours</option>
                  {parcoursDispo.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            )}
          </div>
          {groupes.map((g) => (
            <div key={g.cle} className="groupe-chapitres">
              <h3>{NOM_NIVEAU[g.niveau] ?? g.niveau} — {g.libelle}</h3>
              <ul className="liste-chapitres-pkp">
                {g.chapitres.map((ch) => (
                  <li key={ch.id}>
                    <button className="chapitre-pkp" onClick={() => setOuvert(ch.id)}>
                      <span className="chapitre-pkp-titre">{ch.titre}</span>
                      <span className="doux">
                        {ch.nb_competences} compétence{ch.nb_competences > 1 ? "s" : ""} · {ch.nb_questions} exercice{ch.nb_questions > 1 ? "s" : ""}
                      </span>
                      {!ch.valide && <span className="badge alerte">Non validé</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

function DocumentChapitre({ id, jeton, onExpire, onRetour, adulte }) {
  const [doc, setDoc] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [onglet, setOnglet] = useState("resume");
  const [exporter, setExporter] = useState(false);
  const [impression, setImpression] = useState(null); // réglages de l'export en cours
  const [erreurExport, setErreurExport] = useState(null);
  const [preparation, setPreparation] = useState(false); // PDF élève en cours de préparation
  const dernierExport = useRef(0); // seule la réponse du dernier export lancé est imprimée

  useEffect(() => {
    api(`/pkp-math/chapitres/${id}`, { jeton }).then(setDoc, (err) =>
      err.status === 401 && onExpire ? onExpire() : setErreur(err.message),
    );
  }, [id, jeton, onExpire]);

  // Impression : le document choisi est rendu hors de l'application, puis la boîte d'impression s'ouvre.
  useEffect(() => {
    if (!impression) return undefined;
    const titre = document.title;
    // Nom de fichier proposé par le navigateur : la version y figure, pour ne pas confondre élève et corrigé.
    const suffixe = { eleve: " - élève", professeur: " - professeur (corrigé)" }[impression.version] ?? "";
    document.title = `${marque(impression.doc)} - ${impression.doc.titre}${suffixe}`;
    document.body.classList.add("pkp-imprime");
    const fin = () => setImpression(null);
    window.addEventListener("afterprint", fin);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", fin);
      document.body.classList.remove("pkp-imprime");
      document.title = titre;
    };
  }, [impression]);

  if (erreur) return <><button className="lien" onClick={onRetour}>← Tous les chapitres</button><Erreur message={erreur} /></>;
  if (!doc) return <p className="doux">Chargement du chapitre…</p>;

  return (
    <section className="pkp-math" aria-labelledby="titre-chapitre-pkp">
      <button className="lien" onClick={onRetour}>← Tous les chapitres</button>
      <div className="pkp-math-entete">
        <p className="doux">{NOM_NIVEAU[doc.niveau] ?? doc.niveau} — {doc.libelle_parcours}</p>
        <h2 id="titre-chapitre-pkp">{doc.titre}</h2>
        {!doc.valide && (
          <p className="bandeau-non-valide" role="note">
            <strong>Non validé.</strong> Ce chapitre contient des contenus en cours de relecture par l'équipe pédagogique.
          </p>
        )}
        <div className="actions">
          <button onClick={() => setExporter(true)} disabled={preparation}>
            {preparation ? "Préparation du PDF…" : "Exporter en PDF"}
          </button>
        </div>
      </div>
      {erreurExport && <Erreur message={erreurExport} />}
      <Onglets valeur={onglet} onChange={setOnglet} options={DOCUMENTS} />
      <ContenuDocument doc={doc} type={onglet} competences={doc.competences.map((c) => c.id)} difficultes={[1, 5]} ecran />
      {exporter && (
        <ReglagesExport
          doc={doc}
          ongletActuel={onglet}
          adulte={adulte}
          onAnnuler={() => setExporter(false)}
          onExporter={(reglages) => {
            setExporter(false);
            setErreurExport(null);
            const numero = ++dernierExport.current;
            if (reglages.version !== "eleve") return setImpression({ ...reglages, doc });
            // PDF élève : document redemandé sans corrigé ; rien n'est imprimé s'il en contient encore.
            const documents = reglages.documents.filter((d) => d !== "corrige");
            if (!documents.length) return setErreurExport("Choisissez au moins un document pour le PDF élève.");
            setPreparation(true);
            return api(`/pkp-math/chapitres/${id}?version=eleve`, { jeton })
              .then(
                (d) => {
                  if (numero !== dernierExport.current) return; // un autre export a été lancé entre-temps
                  if (sansCorrige(d)) setImpression({ ...reglages, documents, doc: d });
                  else setErreurExport("Le PDF élève n'a pas pu être préparé sans corrigé : export annulé.");
                },
                (err) => {
                  if (numero !== dernierExport.current) return;
                  if (err.status === 401 && onExpire) onExpire();
                  else setErreurExport(err.message);
                },
              )
              .finally(() => numero === dernierExport.current && setPreparation(false));
          }}
        />
      )}
      {impression &&
        createPortal(
          <div id="pkp-impression" className="pkp-impression">
            {!impression.doc.valide && <div className="filigrane" aria-hidden="true">NON VALIDÉ</div>}
            {impression.documents.map((type, i) => (
              <div key={type} className={i > 0 ? "saut-page" : undefined}>
                <EntetePdf doc={impression.doc} type={type} version={impression.version} />
                <ContenuDocument
                  doc={impression.doc}
                  type={type}
                  competences={impression.competences}
                  difficultes={impression.difficultes}
                />
              </div>
            ))}
          </div>,
          document.body,
        )}
    </section>
  );
}

function ReglagesExport({ doc, ongletActuel, adulte, onAnnuler, onExporter }) {
  // Adulte : PDF élève par défaut, pour ne jamais distribuer un corrigé par mégarde.
  const [version, setVersion] = useState(adulte ? "eleve" : null);
  const [documents, setDocuments] = useState(adulte && ongletActuel === "corrige" ? ["exercices"] : [ongletActuel]);
  const [competences, setCompetences] = useState(doc.competences.map((c) => c.id));
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(5);
  const basculer = (liste, setListe, v) => setListe(liste.includes(v) ? liste.filter((x) => x !== v) : [...liste, v]);
  const avecExercices = documents.some((d) => d === "exercices" || d === "corrige");
  const proposes = version === "eleve" ? DOCUMENTS.filter(([v]) => v !== "corrige") : DOCUMENTS;
  const choisir = (v) => {
    setVersion(v);
    if (v === "eleve")
      setDocuments((d) => {
        const sans = d.filter((x) => x !== "corrige");
        return sans.length ? sans : ["exercices"];
      });
  };

  return (
    <Modale titre="Exporter en PDF" onFermer={onAnnuler}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const ordre = DOCUMENTS.map(([v]) => v);
          onExporter({ version, documents: [...documents].sort((a, b) => ordre.indexOf(a) - ordre.indexOf(b)), competences, difficultes: [min, max] });
        }}
      >
        {adulte && (
          <fieldset>
            <legend>Version</legend>
            {VERSIONS.map(([v, l]) => (
              <label key={v} className="case">
                <input type="radio" name="version-pdf" value={v} checked={version === v} onChange={() => choisir(v)} /> {l}
              </label>
            ))}
          </fieldset>
        )}
        <fieldset>
          <legend>Documents</legend>
          {proposes.map(([v, l]) => (
            <label key={v} className="case">
              <input type="checkbox" checked={documents.includes(v)} onChange={() => basculer(documents, setDocuments, v)} /> {l}
            </label>
          ))}
        </fieldset>
        {doc.competences.length > 1 && (
          <fieldset>
            <legend>Compétences</legend>
            {doc.competences.map((c) => (
              <label key={c.id} className="case">
                <input type="checkbox" checked={competences.includes(c.id)} onChange={() => basculer(competences, setCompetences, c.id)} /> {c.libelle}
              </label>
            ))}
          </fieldset>
        )}
        {avecExercices && (
          <fieldset>
            <legend>Difficulté des exercices</legend>
            <div className="ligne-champs">
              <label>
                de
                <select value={min} onChange={(e) => { const v = Number(e.target.value); setMin(v); if (v > max) setMax(v); }}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <label>
                à
                <select value={max} onChange={(e) => { const v = Number(e.target.value); setMax(v); if (v < min) setMin(v); }}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
          </fieldset>
        )}
        <p className="aide">
          La fenêtre d'impression s'ouvre : choisissez « Enregistrer au format PDF » comme imprimante.
          {!doc.valide && " Chaque page portera la mention NON VALIDÉ."}
        </p>
        <div className="actions">
          <button type="button" className="secondaire" onClick={onAnnuler}>Annuler</button>
          <button type="submit" disabled={!documents.length || !competences.length}>Exporter</button>
        </div>
      </form>
    </Modale>
  );
}

function EntetePdf({ doc, type, version }) {
  const libelle = Object.fromEntries(DOCUMENTS)[type];
  const mention = { eleve: " · Version élève", professeur: " · Version professeur" }[version] ?? "";
  return (
    <header className="entete-pdf">
      <p>{marque(doc)} · {NOM_NIVEAU[doc.niveau] ?? doc.niveau} — {doc.libelle_parcours}</p>
      <h1>{doc.titre}</h1>
      <p className="type-pdf">{libelle}{mention}{!doc.valide && " · NON VALIDÉ"}</p>
    </header>
  );
}

/** Un document du chapitre (résumé, cours, exercices ou corrigé), pour l'écran comme pour l'impression. */
export function ContenuDocument({ doc, type, competences, difficultes, ecran = false }) {
  const choisies = doc.competences.filter((c) => competences.includes(c.id));
  // Numérotation continue des exercices, la même dans la fiche et dans le corrigé.
  const numeros = useMemo(() => {
    const n = new Map();
    let i = 0;
    for (const c of choisies)
      for (const q of c.questions) if (q.difficulte >= difficultes[0] && q.difficulte <= difficultes[1]) n.set(q.id, ++i);
    return n;
  }, [choisies, difficultes]);

  if (type === "exercices" || type === "corrige") {
    if (!numeros.size)
      return (
        <p className="doux">
          {doc.competences.some((c) => c.questions.length)
            ? "Aucun exercice pour ces réglages (compétences ou difficultés choisies)."
            : "Les exercices de ce chapitre ne sont pas encore disponibles : ils apparaîtront ici dès qu'ils auront été relus par l'équipe pédagogique."}
        </p>
      );
    return (
      <div className={`document-pkp ${type}`}>
        {choisies.map((c) => {
          const questions = c.questions.filter((q) => numeros.has(q.id));
          if (!questions.length) return null;
          return (
            <section key={c.id} className="competence-pkp">
              <h3>{c.libelle}</h3>
              <ol className="exercices-pkp">
                {questions.map((q) => (
                  <li key={q.id} value={numeros.get(q.id)} className="exercice-pkp">
                    <div className="exercice-entete">
                      <strong>Exercice {numeros.get(q.id)}</strong> <Difficulte niveau={q.difficulte} />
                      {ecran && !q.validee && <span className="badge alerte">Non validé</span>}
                    </div>
                    {type === "exercices" ? (
                      <>
                        <Maths texte={q.enonce} />
                        {!ecran && <div className="zone-reponse" aria-hidden="true" />}
                      </>
                    ) : (
                      <Corrige q={q} />
                    )}
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`document-pkp ${type}`}>
      {choisies.map((c) => (
        <section key={c.id} className="competence-pkp">
          <h3>{c.libelle}</h3>
          {c.objectifs.length > 0 && (
            <div className="encadre objectifs">
              <strong>Objectifs</strong>
              <ul>{c.objectifs.map((o) => <li key={o}><Maths texte={o} enLigne /></li>)}</ul>
            </div>
          )}
          {type === "cours" ? (
            c.cours ? <Maths texte={c.cours} /> : <p className="doux">Pas encore de cours pour cette compétence.</p>
          ) : (
            <>
              {c.resume ? <div className="resume"><Maths texte={c.resume} /></div> : <p className="doux">Pas encore de résumé.</p>}
              {c.methodes.map((m) => (
                <div key={m.titre} className="encadre methode">
                  <strong>Méthode : {m.titre}</strong>
                  <ol>{(m.etapes ?? []).map((e, i) => <li key={i}><Maths texte={e} enLigne /></li>)}</ol>
                  {m.exemple && (
                    <div className="exemple">
                      <p><strong>Exemple.</strong> <Maths texte={m.exemple.enonce} enLigne /></p>
                      <ol>{(m.exemple.resolution ?? []).map((e, i) => <li key={i}><Maths texte={e} enLigne /></li>)}</ol>
                      {m.exemple.resultat && <p><strong>Résultat :</strong> <Maths texte={m.exemple.resultat} enLigne /></p>}
                    </div>
                  )}
                </div>
              ))}
              {c.erreurs_frequentes.length > 0 && (
                <div className="encadre attention">
                  <strong>Attention à…</strong>
                  <ul>
                    {c.erreurs_frequentes.map((e) => (
                      <li key={e.erreur}><strong><Maths texte={e.erreur} enLigne /></strong> <Maths texte={e.explication} enLigne /></li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function Corrige({ q }) {
  const c = q.correction;
  // Élève : le corrigé d'une question n'est servi qu'après sa réponse en séance (ARCH-4).
  if (q.corrige_visible === false)
    return (
      <div className="corrige-pkp">
        <p className="doux"><Maths texte={q.enonce} enLigne /></p>
        <p className="doux">Le corrigé s'affichera ici après ta réponse à cet exercice en séance.</p>
      </div>
    );
  return (
    <div className="corrige-pkp">
      <p className="doux"><Maths texte={q.enonce} enLigne /></p>
      {c?.rappel && <p><strong>Rappel :</strong> <Maths texte={c.rappel} enLigne /></p>}
      {c?.formule && <p><strong>Formule :</strong> <Maths texte={c.formule} enLigne />{c.conditions && <> ({<Maths texte={c.conditions} enLigne />})</>}</p>}
      {c?.methode && <p><strong>Méthode :</strong> <Maths texte={c.methode} enLigne /></p>}
      {c?.etapes?.length > 0 && <ol>{c.etapes.map((e, i) => <li key={i}><Maths texte={e} enLigne /></li>)}</ol>}
      {c?.verification && <p><strong>Vérification :</strong> <Maths texte={c.verification} enLigne /></p>}
      {c?.autre_methode && <p><strong>Autre méthode :</strong> <Maths texte={c.autre_methode} enLigne /></p>}
      <p><strong>Réponse :</strong> <Maths texte={c?.resultat ?? (q.type === "qcm" ? q.solution : q.type === "texte" ? solutionLisible("texte", q.solution) : `$${q.solution}$`)} enLigne /></p>
      {c?.erreurs_frequentes?.length > 0 && (
        <div className="erreurs-corrige">
          <strong>Erreurs fréquentes :</strong>
          <ul>{c.erreurs_frequentes.map((e, i) => <li key={i}><Maths texte={e} enLigne /></li>)}</ul>
        </div>
      )}
    </div>
  );
}
