// Issue #347 — Espaces facultatifs du site (Claude)
// Le tronc commun ne nomme aucun espace facultatif : il charge les manifestes `src/<dossier>/extension.js` présents
// dans le code construit (ARCH-11). Un dossier absent (retiré d'un transfert) ne laisse aucune trace.
// Manifeste : export default { prefixe: "/chemin", Espace: composant React (paresseux), marques: ["boussole"] }.
import { MARQUE } from "./marque.js";

const manifestes = import.meta.glob("./*/extension.js", { eager: true });

export const EXTENSIONS = Object.values(manifestes)
  .map((m) => m.default)
  .filter((e) => e?.prefixe && e.Espace && (!e.marques || e.marques.includes(MARQUE.code)));

/** Espace facultatif qui sert ce chemin, ou null. */
export function extensionPour(chemin) {
  return EXTENSIONS.find((e) => chemin === e.prefixe || chemin.startsWith(`${e.prefixe}/`)) ?? null;
}
