// Issue #183 — Page publique « Charte et confidentialité » (Claude)
import DOMPurify from "dompurify";
import { marked } from "marked";
import { useEffect, useState } from "react";
import { api } from "./api.js";
import texteCharte from "./charte/charte.md?raw";
import texteConfidentialite from "./charte/confidentialite.md?raw";

const A_PRECISER = "à préciser";
const html = (texte, valeurs) => DOMPurify.sanitize(marked.parse(completer(texte, valeurs)));

function echapper(valeur) {
  return valeur.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Remplace {{responsable}}, {{contact}}, {{hebergement}} par les valeurs du serveur, échappées (texte seul). */
export function completer(texte, valeurs) {
  return texte.replace(/\{\{(responsable|contact|hebergement)\}\}/g, (_, cle) => echapper(valeurs?.[cle] || A_PRECISER));
}

/** Charte d'utilisation et notice de confidentialité : textes versionnés dans `src/charte/`, lisibles sans compte. */
export default function Charte() {
  const [valeurs, setValeurs] = useState(null);

  useEffect(() => {
    api("/charte")
      .then(setValeurs)
      .catch(() => setValeurs({}));
  }, []);

  if (valeurs === null) return <p className="doux">Chargement…</p>;
  return (
    <article className="charte">
      <p className="aide">
        {valeurs.version ? `Version en vigueur : ${valeurs.version}.` : "Document en préparation : aucune version n'est encore en vigueur."}{" "}
        <a href="#confidentialite">Aller à la notice de confidentialité</a>
      </p>
      <section id="charte" dangerouslySetInnerHTML={{ __html: html(texteCharte, valeurs) }} />
      <section id="confidentialite" dangerouslySetInnerHTML={{ __html: html(texteConfidentialite, valeurs) }} />
    </article>
  );
}
