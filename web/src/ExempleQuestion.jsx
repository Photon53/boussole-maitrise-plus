import { useState } from "react";
import { Maths } from "./maths.jsx";

// Question d'essai de la page d'accueil : tout se passe dans le navigateur, rien n'est envoyé ni enregistré.
const QUESTION = {
  niveau: "Seconde",
  enonce: "Développe l'expression $(x + 3)^2$.",
  choix: ["$x^2 + 9$", "$x^2 + 6x + 9$", "$x^2 + 3x + 9$", "$2x + 6$"],
  // Nom accessible de chaque proposition (#306) : le libellé ne contient que la formule KaTeX, sans nom calculable (axe « label »).
  choixLus: ["x au carré plus 9", "x au carré plus 6x plus 9", "x au carré plus 3x plus 9", "2x plus 6"],
  bonne: 1,
  correction:
    "On applique l'identité remarquable $(a + b)^2 = a^2 + 2ab + b^2$ avec $a = x$ et $b = 3$ :\n\n" +
    "$$(x + 3)^2 = x^2 + 2 \\times x \\times 3 + 3^2 = x^2 + 6x + 9$$",
  // Issue #306 : l'explication de l'erreur suit la réponse choisie (avant : toujours le piège « x² + 9 »).
  pieges: {
    0: "Piège classique : $x^2 + 9$ oublie le double produit $2ab = 6x$. Le carré d'une somme n'est pas la somme des carrés.",
    2: "Le double produit vaut $2 \\times x \\times 3 = 6x$, pas $3x$ : il ne faut pas oublier le facteur 2.",
    3: "$(x + 3)^2$ n'est pas $2 \\times (x + 3)$ : le carré multiplie l'expression par elle-même, $(x + 3)(x + 3)$.",
  },
  // Réponse juste : le piège le plus fréquent, pour s'en souvenir.
  aEviter: "À éviter : $x^2 + 9$, qui oublie le double produit $2ab$.",
};

export default function ExempleQuestion() {
  const [choix, setChoix] = useState(null);
  const [verifie, setVerifie] = useState(false);
  const juste = choix === QUESTION.bonne;

  function verifier(e) {
    e.preventDefault();
    if (choix !== null) setVerifie(true);
  }

  function recommencer() {
    setChoix(null);
    setVerifie(false);
  }

  return (
    <form className="carte exemple-question" onSubmit={verifier}>
      <fieldset>
        <legend>
          <span className="badge">{QUESTION.niveau}</span> <Maths texte={QUESTION.enonce} enLigne />
        </legend>
        <div className="exemple-choix">
          {QUESTION.choix.map((texte, i) => {
            // Issue #306 : après validation, la réponse choisie et la bonne réponse restent repérables, sans dépendre de la couleur.
            const bonne = verifie && i === QUESTION.bonne;
            const fausse = verifie && i === choix && !juste;
            return (
              <label key={texte} className={bonne ? "exemple-bonne" : fausse ? "exemple-fausse" : undefined}>
                <input
                  type="radio"
                  name="exemple"
                  value={i}
                  checked={choix === i}
                  disabled={verifie}
                  aria-label={[QUESTION.choixLus[i], bonne && (choix === i ? "ta réponse, juste" : "bonne réponse"), fausse && "ta réponse"]
                    .filter(Boolean)
                    .join(", ")}
                  onChange={() => setChoix(i)}
                />
                <Maths texte={texte} enLigne />
                {bonne && (
                  <span className="exemple-etiquette">
                    <span aria-hidden="true">✓</span> {choix === i ? "Ta réponse, juste" : "Bonne réponse"}
                  </span>
                )}
                {fausse && (
                  <span className="exemple-etiquette">
                    <span aria-hidden="true">✗</span> Ta réponse
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div aria-live="polite">
        {verifie && (
          <div className={`exemple-retour ${juste ? "juste" : "faux"}`}>
            <p>
              <strong>{juste ? "Bravo, c'est juste !" : "Pas tout à fait."}</strong>{" "}
              {juste ? "Voici la correction détaillée :" : "Regarde la correction pas à pas :"}
            </p>
            {!juste && QUESTION.pieges[choix] && (
              <p className="exemple-piege">
                <Maths texte={QUESTION.pieges[choix]} enLigne />
              </p>
            )}
            <Maths texte={QUESTION.correction} />
            {juste && (
              <p className="doux">
                <Maths texte={QUESTION.aEviter} enLigne />
              </p>
            )}
          </div>
        )}
      </div>

      {verifie && (
        <p className="exemple-suite">
          Pour t'entraîner sur tout le programme et garder ta progression, connecte-toi avec le code remis par ton professeur.
        </p>
      )}
      <div className="actions">
        {verifie ? (
          <>
            <a className="bouton" href="/eleve">
              J'ai mon code élève
            </a>
            <button type="button" className="secondaire" onClick={recommencer}>
              Réessayer
            </button>
          </>
        ) : (
          <button type="submit" disabled={choix === null}>
            Vérifier ma réponse
          </button>
        )}
      </div>
    </form>
  );
}
