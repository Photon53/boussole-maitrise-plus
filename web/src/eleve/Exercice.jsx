import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { BarreMaitrise, Difficulte, Erreur, LIBELLES_TYPE, solutionLisible } from "../composants.jsx";
import { Maths } from "../maths.jsx";
import { AideExercice } from "./Comprehension.jsx";
import { Correction } from "../ui/Pedagogie.jsx";
import { ecrire, lire } from "../stockage.js";
import { CONSEILS } from "../methodeEtapes.js";
import ConseilsTravail from "./ConseilsTravail.jsx";
import TravailRecent from "./TravailRecent.jsx";
import { ClavierAccents, CorrectionFrancais, EnonceFrancais } from "./ExerciceFrancais.jsx";

export const CLE_SEANCE = "pkp.seance";
export const CLE_BILAN = "pkp.bilan";
export const CLE_CIBLE = "pkp.cible";
const BILAN_VIDE = { reponses: 0, reussies: 0 };

const AIDE = {
  numerique: "Écris 1/2, 0,5 ou -3, ou une valeur exacte comme ln(5), e^2, sqrt(2).",
  expression: "Écris x^2 ou x², 2x pour 2×x, sqrt(…), ln(x), e^x. Parenthèses conseillées : ln(2x).",
  qcm: "Écris la lettre de la bonne réponse.",
  texte: "Écris ta réponse en toutes lettres : les accents comptent, pas les majuscules.",
};

// « … ? A) positif  B) négatif » → intitulé + options cliquables.
export function decouperQcm(enonce) {
  const options = [...enonce.matchAll(/\b([A-F])\)\s*(.*?)(?=\s+[A-F]\)|$)/g)];
  if (options.length < 2) return { intitule: enonce, options: null };
  return {
    intitule: enonce.slice(0, options[0].index).trim(),
    options: options.map((m) => ({ lettre: m[1], texte: m[2].trim() })),
  };
}

/**
 * État d'une proposition de QCM (#306) : sélectionnée avant l'envoi ; après la réponse, la bonne réponse et la
 * réponse de l'élève sont marquées par un libellé et une icône, les autres sont estompées. `resultat` vaut null
 * tant que l'élève n'a pas répondu : la solution n'est connue qu'avec lui (ARCH-4).
 */
export function etatOption(lettre, selection, resultat) {
  if (!resultat) return { classe: selection === lettre ? "choisie" : undefined };
  const bonne = String(resultat.solution ?? "").trim().toUpperCase() === lettre;
  const sienne = selection === lettre;
  if (bonne) return { classe: "juste", icone: "✓", etiquette: sienne ? "Ta réponse, juste" : "Bonne réponse" };
  if (sienne) return { classe: "fausse", icone: "✗", etiquette: "Ta réponse" };
  return { classe: "estompee" };
}

/**
 * Déroulé d'une séance : accueil → question → résultat → question… → bilan.
 * La séance en cours est mémorisée : au retour, « Reprendre ma séance » rouvre la même séance et la même
 * question, sans en créer une nouvelle (#148).
 */
/** `francais` (#231, FR-UI-D5) : présentation propre au français (phrase étudiée, clavier d'accents, correction
 * expliquée) ; le tirage, la correction et la maîtrise sont les mêmes pour toutes les matières. */
/** Issue #306 (UX-D3) : `vue` — « accueil » (reprise, travail récent, démarrage direct), « choix » (choix des
 * chapitres) ou « complet » (les deux, par défaut). `onQuitter` : quitter la séance sans la clore, pour la reprendre
 * plus tard ; `onEnSeance(vrai)` signale une question à l'écran (la navigation se retire). */
export default function Exercice({
  jeton,
  onExpire,
  onVoirCours,
  cible,
  francais = false,
  vue = "complet",
  onChoisirChapitres,
  onQuitter,
  onEnSeance,
}) {
  const [seanceId, setSeanceId] = useState(() => lire(CLE_SEANCE));
  const [etape, setEtape] = useState(seanceId ? "reprise" : "accueil");
  // Message d'information sur l'écran d'accueil (séance précédente close entre-temps).
  const [info, setInfo] = useState(null);
  const [question, setQuestion] = useState(null);
  const [saisie, setSaisie] = useState("");
  const [resultat, setResultat] = useState(null);
  const [bilan, setBilan] = useState(() => lire(CLE_BILAN) ?? BILAN_VIDE);
  const [erreur, setErreur] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  // Compétence visée par la séance en cours (séance lancée depuis une leçon ou l'historique).
  const [competenceVisee, setCompetenceVisee] = useState(() => lire(CLE_CIBLE));
  // Ticket #26 : révision demandée par l'élève (les questions déjà réussies reviennent) et motif d'épuisement.
  const [revision, setRevision] = useState(false);
  const [epuisement, setEpuisement] = useState(null);
  const champ = useRef(null);
  const choix = useRef(null);
  // Issue #306 (UX-D2) : au QCM, l'élève choisit puis valide ; la garde empêche qu'une double activation envoie deux réponses.
  const [selection, setSelection] = useState(null);
  const envoiEnCours = useRef(false);
  // Libellé et chapitre de chaque notion, pour situer la question (maths) : lus dans la progression déjà fournie.
  const [notions, setNotions] = useState(null);

  function changerSeance(id, visee = null) {
    ecrire(CLE_SEANCE, id);
    ecrire(CLE_CIBLE, visee);
    setSeanceId(id);
    setCompetenceVisee(visee);
    setRevision(false);
  }

  async function appeler(chemin, options) {
    setErreur(null);
    setEnvoi(true);
    try {
      return await api(chemin, { ...options, jeton });
    } catch (err) {
      if (err.status === 401) onExpire();
      throw err;
    } finally {
      setEnvoi(false);
    }
  }

  async function chargerQuestion(id, enRevision = revision) {
    try {
      const q = await appeler(`/seances/${id}/question${enRevision ? "?revision=true" : ""}`);
      setResultat(null);
      setSaisie("");
      setSelection(null);
      if (q === null) {
        setEpuisement(await appeler(`/seances/${id}/epuisement`).catch(() => null));
        setEtape("epuise");
      } else {
        setQuestion(q);
        setEtape("question");
      }
    } catch (err) {
      if (err.status === 404 || err.status === 409) {
        // Séance terminée ou introuvable (autre appareil, purge…) : on repart de zéro.
        changerSeance(null);
        setInfo("Ta séance précédente est terminée : choisis tes chapitres pour en commencer une nouvelle.");
        setEtape("accueil");
      } else if (err.status !== 401) {
        setErreur(err.message);
      }
    }
  }

  /** Même exercice, autres nombres : surtout utile après une erreur, pour refaire tout de suite. */
  async function refaireAvecDAutresNombres() {
    try {
      const q = await appeler(`/seances/${seanceId}/variante`, { methode: "POST", corps: { question_id: question.id } });
      setResultat(null);
      setSaisie("");
      setSelection(null);
      setQuestion(q);
      setEtape("question");
    } catch (err) {
      if (err.status !== 401) setErreur(err.message);
    }
  }

  /** Reprise de la séance mémorisée : même séance, même question en cours (l'API la garde). */
  function reprendre() {
    setInfo(null);
    chargerQuestion(seanceId); // l'écran reste affiché, bouton désactivé, jusqu'à la question
  }

  useEffect(() => {
    if (etape === "question") champ.current?.focus();
    // Issue #154 : en français, le focus va au premier choix d'un QCM (au clavier, plus besoin de traverser la page).
    if (etape === "question" && francais) choix.current?.querySelector("button")?.focus();
  }, [etape, question]);

  useEffect(() => {
    if (francais || etape !== "question" || notions) return;
    let actif = true;
    api("/eleves/moi/progression", { jeton }).then(
      (liste) => actif && setNotions(new Map(liste.map((n) => [n.competence_id, n]))),
      () => {}, // sans la notion, la question reste utilisable
    );
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etape, francais]);

  const questionALEcran = etape === "question" || etape === "resultat";
  useEffect(() => {
    onEnSeance?.(questionALEcran);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questionALEcran]);

  /** Quitter sans clore : la séance reste en cours et se reprend depuis l'accueil (#306). */
  function quitterSeance() {
    setEtape("reprise");
    onQuitter?.();
  }

  // Le compteur suit la séance mémorisée : un rechargement ne le remet pas à zéro.
  useEffect(() => {
    ecrire(CLE_BILAN, bilan);
  }, [bilan]);

  // Chapitres ouverts par le professeur ; par défaut, tous ceux qui ont des questions sont cochés.
  const [chapitres, setChapitres] = useState(null);
  const [coches, setCoches] = useState(new Set());

  useEffect(() => {
    if (etape !== "accueil" && etape !== "bilan") return;
    let actif = true;
    api("/eleves/moi/chapitres", { jeton }).then(
      (liste) => {
        if (!actif) return;
        setChapitres(liste);
        setCoches(new Set(liste.filter((c) => c.nb_questions > 0).map((c) => c.id)));
      },
      (err) => actif && (err.status === 401 ? onExpire() : setErreur(err.message)),
    );
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etape, jeton]);

  function basculer(id) {
    setCoches((avant) => {
      const apres = new Set(avant);
      apres.has(id) ? apres.delete(id) : apres.add(id);
      return apres;
    });
  }

  async function demarrer(corps = { chapitre_ids: [...coches] }, visee = null) {
    try {
      // « Choisir un autre chapitre » alors qu'une séance était en cours : elle est close (ses réponses restent
      // dans l'historique) avant d'en ouvrir une autre, comme pour un entrainement ciblé.
      if (seanceId && !visee) await api(`/seances/${seanceId}/fin`, { methode: "POST", jeton }).catch(() => {});
      setInfo(null);
      const seance = await appeler("/seances", { methode: "POST", corps });
      changerSeance(seance.id, visee);
      setBilan(BILAN_VIDE);
      await chargerQuestion(seance.id);
    } catch (err) {
      if (err.status !== 401) setErreur(err.message);
    }
  }

  // « S'entraîner sur cette compétence » : la séance en cours est close (ses réponses restent
  // dans l'historique), puis une séance ciblée démarre.
  useEffect(() => {
    if (!cible) return;
    (async () => {
      if (seanceId) await api(`/seances/${seanceId}/fin`, { methode: "POST", jeton }).catch(() => {});
      const niveaux = cible.niveaux ? { difficulte_min: cible.niveaux.min, difficulte_max: cible.niveaux.max } : {};
      await demarrer({ competence_ids: [cible.id], ...niveaux }, { id: cible.id, libelle: cible.libelle, niveaux: cible.niveaux });
    })();
    // Uniquement quand une nouvelle demande arrive (cible.n change).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cible?.n]);

  async function repondre(valeur) {
    if (envoiEnCours.current) return;
    envoiEnCours.current = true;
    try {
      const r = await appeler(`/seances/${seanceId}/reponses`, {
        methode: "POST",
        corps: { question_id: question.id, reponse_donnee: valeur },
      });
      setSaisie(valeur);
      setResultat(r);
      setBilan((b) => ({ reponses: b.reponses + 1, reussies: b.reussies + (r.correcte ? 1 : 0) }));
      setEtape("resultat");
    } catch (err) {
      if (err.status === 409) await chargerQuestion(seanceId);
      else if (err.status !== 401) setErreur(err.message);
    } finally {
      envoiEnCours.current = false;
    }
  }

  async function terminer() {
    try {
      await appeler(`/seances/${seanceId}/fin`, { methode: "POST" });
    } catch (err) {
      if (err.status === 401) return;
      // 404/409 : déjà terminée ailleurs, on affiche quand même le bilan.
    }
    changerSeance(null);
    setEtape("bilan");
  }

  if (etape === "reprise") {
    return (
      <section className="carte accueil-seance" aria-labelledby="titre-reprise">
        <h2 id="titre-reprise">Ta séance t'attend</h2>
        <p className="doux">
          {bilan.reponses > 0
            ? `Tu as déjà répondu à ${bilan.reponses} question${bilan.reponses > 1 ? "s" : ""} dans cette séance. `
            : ""}
          Tu reprends exactement là où tu t'étais arrêté·e.
          {competenceVisee && (
            <>
              {" "}
              Entraînement ciblé : <strong>{competenceVisee.libelle}</strong>.
            </>
          )}
        </p>
        <Erreur message={erreur} />
        <div className="actions">
          <button onClick={reprendre} disabled={envoi}>
            Reprendre ma séance
          </button>
          <button
            className="secondaire"
            onClick={() => {
              setEtape("accueil");
              onChoisirChapitres?.();
            }}
            disabled={envoi}
          >
            Choisir un autre chapitre
          </button>
        </div>
        {/* Issue #306 (UX-D3) : la reprise est l'accueil de l'élève en maths, avec ce qui a été travaillé. */}
        {!francais && vue !== "choix" && <TravailRecent jeton={jeton} seanceId={seanceId} onVoirCours={onVoirCours} />}
        <ConseilsTravail />
      </section>
    );
  }

  if (etape === "accueil" || etape === "bilan") {
    return (
      <section className="carte accueil-seance">
        {etape === "bilan" ? (
          <>
            <h2>Séance terminée</h2>
            <p>
              {bilan.reponses === 0
                ? "Aucune réponse cette fois-ci."
                : `${bilan.reussies} bonne${bilan.reussies > 1 ? "s" : ""} réponse${bilan.reussies > 1 ? "s" : ""} sur ${bilan.reponses}.`}
            </p>
          </>
        ) : (
          <>
            <h2>Prêt·e à t'entraîner ?</h2>
            {vue === "accueil" ? (
              <p className="doux">
                Tu peux commencer tout de suite sur les chapitres ouverts par ton professeur, ou choisir tes chapitres. Les
                questions s'adaptent à ton niveau : on travaille d'abord ce qui est le moins maîtrisé.
              </p>
            ) : (
              <p className="doux">
                Les chapitres ouverts par ton professeur sont déjà cochés : tu peux commencer tout de suite, ou n'en garder que
                certains. Les questions s'adaptent à ton niveau : on travaille d'abord ce qui est le moins maîtrisé.
              </p>
            )}
          </>
        )}
        {info && <p className="info petit">{info}</p>}
        <Erreur message={erreur} />
        <div className="actions">
          <button onClick={() => demarrer()} disabled={envoi || coches.size === 0}>
            {etape === "bilan" ? "Nouvelle séance" : "Commencer à travailler"}
          </button>
          {seanceId && etape === "accueil" && (
            <button className="secondaire" onClick={reprendre} disabled={envoi}>
              Reprendre ma séance
            </button>
          )}
          {vue === "accueil" && onChoisirChapitres && (
            <button className="lien" onClick={onChoisirChapitres}>
              Choisir mes chapitres
            </button>
          )}
        </div>
        {/* Sans séance en cours : la dernière séance et les notions à revoir, avant le choix des chapitres (#306). */}
        {!francais && vue !== "choix" && <TravailRecent jeton={jeton} seanceId={null} onVoirCours={onVoirCours} />}
        {vue === "accueil" ? (
          chapitres?.length === 0 && <p className="doux">Ton professeur n'a pas encore ouvert de chapitre.</p>
        ) : chapitres === null ? (
          <p className="doux">Chargement des chapitres…</p>
        ) : chapitres.length === 0 ? (
          <p className="doux">Ton professeur n'a pas encore ouvert de chapitre.</p>
        ) : (
          <fieldset className="choix-chapitres">
            <legend>Chapitres à travailler</legend>
            {chapitres.map((c) => (
              <label key={c.id} className="case">
                <input
                  type="checkbox"
                  checked={coches.has(c.id)}
                  onChange={() => basculer(c.id)}
                  disabled={c.nb_questions === 0}
                />
                {c.titre}
                <span className="doux">
                  {c.nb_questions === 0 ? " (bientôt disponible)" : ` (${c.nb_questions} question${c.nb_questions > 1 ? "s" : ""})`}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <ConseilsTravail />
      </section>
    );
  }

  if (etape === "chargement") return <p className="doux">Chargement…</p>;

  const enCours = (
    <div className="bilan" aria-live="polite">
      <span>
        Réponses : <strong>{bilan.reponses}</strong>
      </span>
      <span>
        Réussies : <strong>{bilan.reussies}</strong>
      </span>
    </div>
  );
  // Issue #306 : la notion travaillée reste affichée pendant la question et la correction (maths).
  const notion = !francais && question ? notions?.get(question.competence_id) : null;

  if (etape === "epuise") {
    return (
      <section className="carte">
        <h2>Plus de question disponible</h2>
        {epuisement?.motif === "toutes-reussies" ? (
          <p className="doux">
            Tu as réussi toutes les questions de cette séance : elles ne reviendront pas tout de suite. Tu peux les réviser
            maintenant, ou terminer la séance et choisir d'autres chapitres.
          </p>
        ) : (
          <p className="doux">Ton professeur n'a pas encore ajouté de questions pour ton niveau.</p>
        )}
        <Erreur message={erreur} />
        <div className="actions">
          {epuisement?.motif === "toutes-reussies" && (
            <button
              className="secondaire"
              onClick={() => {
                setRevision(true);
                chargerQuestion(seanceId, true);
              }}
            >
              Réviser les questions réussies
            </button>
          )}
          <button onClick={terminer}>Terminer la séance</button>
        </div>
      </section>
    );
  }

  const { intitule, options } = question.type === "qcm" ? decouperQcm(question.enonce) : { intitule: question.enonce, options: null };
  const repondue = etape === "resultat";

  return (
    <>
      {onQuitter && (
        <div className="barre-quitter">
          <button className="lien" onClick={quitterSeance}>
            ← Quitter la séance
          </button>
          <span className="doux petit">Tu pourras la reprendre depuis l'accueil.</span>
        </div>
      )}
      {enCours}
      {competenceVisee && (
        <p className="info petit">
          Entraînement ciblé : <strong>{competenceVisee.libelle}</strong>
          {competenceVisee.niveaux &&
            ` · niveaux ${competenceVisee.niveaux.min} ${competenceVisee.niveaux.max - competenceVisee.niveaux.min > 1 ? "à" : "et"} ${competenceVisee.niveaux.max}`}
        </p>
      )}
      <article className={francais ? "carte exercice-fr" : "carte"}>
        {notion && (
          <p className="notion-question">
            <span className="doux">{notion.chapitre}</span> <strong>{notion.libelle}</strong>
          </p>
        )}
        <div className="meta">
          <span className="badge">{LIBELLES_TYPE[question.type]}</span>
          <Difficulte niveau={question.difficulte} />
          {question.en_relecture && (
            <span className="badge alerte" title="Cette question n'a pas encore été relue par un professeur : en cas de doute, signale-la à ton professeur.">
              En relecture
            </span>
          )}
        </div>
        {francais ? (
          <EnonceFrancais intitule={intitule} />
        ) : (
          <p className="enonce">
            <Maths enLigne texte={intitule} />
          </p>
        )}

        {options ? (
          <>
            {/* Issue #306 (UX-D2) : choisir puis valider. Une sélection seule n'envoie rien ; après la réponse,
                « Ta réponse » et « Bonne réponse » sont marquées par une icône et un libellé (ARCH-4 : la solution
                n'arrive qu'avec le résultat). */}
            <div className="options" ref={choix} role="group" aria-label="Propositions">
              {options.map((o) => {
                // En français, la correction expliquée liste déjà « Ta réponse » et « Bonne réponse » (#231).
                const etat = etatOption(o.lettre, selection, repondue && !francais ? resultat : null);
                return (
                  <button
                    key={o.lettre}
                    type="button"
                    className={etat.classe}
                    aria-pressed={!repondue ? selection === o.lettre : undefined}
                    onClick={() => setSelection(o.lettre)}
                    disabled={envoi || repondue}
                  >
                    <span className="lettre">{o.lettre}</span>
                    <Maths enLigne texte={o.texte} />
                    {etat.etiquette && (
                      <span className="etiquette-option">
                        <span aria-hidden="true">{etat.icone}</span> {etat.etiquette}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {!repondue && (
              <div className="actions">
                <button type="button" onClick={() => repondre(selection)} disabled={envoi || selection === null}>
                  Valider ma réponse
                </button>
                <span className="aide">{selection === null ? "Choisis une proposition." : "Tu peux encore changer d'avis."}</span>
              </div>
            )}
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (saisie.trim()) repondre(saisie);
            }}
          >
            <label htmlFor="saisie">Ta réponse</label>
            <input
              id="saisie"
              ref={champ}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              readOnly={repondue}
              autoComplete="off"
              spellCheck={false}
              maxLength={200}
            />
            {francais && !repondue && <ClavierAccents champ={champ} valeur={saisie} onChange={setSaisie} desactive={envoi} />}
            <p className="aide">{AIDE[question.type]}</p>
            {!repondue && (
              <div className="actions">
                <button type="submit" disabled={envoi || !saisie.trim()}>
                  Valider
                </button>
              </div>
            )}
          </form>
        )}
        <Erreur message={erreur} />
        {!repondue && (
          <p className="aide conseil">
            {CONSEILS.essayer}
            {onVoirCours && (
              <>
                {" "}
                <button className="lien" onClick={() => onVoirCours(question.competence_id)}>
                  Relire le cours de cette notion
                </button>
              </>
            )}
          </p>
        )}
      </article>

      {repondue && (
        <article className={`carte resultat ${resultat.correcte ? "ok" : "ko"}${francais ? " exercice-fr" : ""}`} role="status">
          {francais ? (
            <>
              <CorrectionFrancais
                question={question}
                options={options}
                donnee={saisie}
                resultat={resultat}
                onVoirMethode={onVoirCours && (() => onVoirCours(question.competence_id, { ancre: "lecon-cours" }))}
              />
              {resultat.remarque && <p className="avertissement">{resultat.remarque}</p>}
            </>
          ) : (
            <>
              <p className="verdict">
                <span className="pastille-verdict" aria-hidden="true">
                  {resultat.correcte ? "✓" : "✗"}
                </span>
                {resultat.correcte ? "Bonne réponse !" : "Pas tout à fait."}
              </p>
              {resultat.remarque && <p className="avertissement">{resultat.remarque}</p>}
              {!resultat.correcte && <p className="aide conseil">{CONSEILS.erreur}</p>}
              {/* Au QCM, la bonne réponse est déjà marquée sur les propositions (#306). */}
              {!resultat.correcte && !options && (
                <p>
                  Réponse attendue : <code>{solutionLisible(question.type, resultat.solution)}</code>
                </p>
              )}
              <Correction
                correction={resultat.correction}
                references={
                  onVoirCours && {
                    competence: resultat.competence,
                    methodes: resultat.methodes,
                    onVoir: (ancre) => onVoirCours(question.competence_id, { ancre }),
                  }
                }
              />
            </>
          )}
          <AideExercice
            key={question.id}
            seanceId={seanceId}
            questionId={question.id}
            jeton={jeton}
            avecCorrection={Boolean(resultat.correction)}
          />
          {!resultat.correction && resultat.rappel && (
            <details className="correction" open={!resultat.correcte}>
              <summary>Partie du cours à utiliser : {resultat.competence}</summary>
              <p className="doux petit">
                La correction pas à pas de cette question n'est pas encore rédigée. Voici l'essentiel du cours à appliquer :
              </p>
              <section className="resume">
                <Maths texte={resultat.rappel} />
              </section>
            </details>
          )}
          <BarreMaitrise valeur={resultat.maitrise} maitrisee={resultat.maitrisee} libelle="Maîtrise de cette compétence" />
          {/* Issue #306 (UX-D2) : « Question suivante » est toujours l'action principale. La question similaire n'est
              proposée que si le parcours sait en servir une : même exercice, autres nombres (question variable). */}
          <div className="actions">
            <button autoFocus onClick={() => chargerQuestion(seanceId)} disabled={envoi}>
              Question suivante
            </button>
            {question.variable && (
              <button className="secondaire" onClick={refaireAvecDAutresNombres} disabled={envoi}>
                Essayer une question similaire
              </button>
            )}
            {onVoirCours && (
              <button className="secondaire" onClick={() => onVoirCours(question.competence_id)}>
                Revoir le cours
              </button>
            )}
            <button className="lien" onClick={terminer} disabled={envoi}>
              Terminer la séance
            </button>
          </div>
        </article>
      )}

      {!repondue && (
        <div className="actions">
          <button className="lien" onClick={terminer} disabled={envoi}>
            Terminer la séance
          </button>
        </div>
      )}
    </>
  );
}
