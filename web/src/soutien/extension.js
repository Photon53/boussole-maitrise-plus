// Issue #347 — Manifeste de l'espace Boussole Soutien Scolaire (Claude)
// Lu par src/extensions.js ; jamais importé par le tronc commun (ARCH-11). Marque Boussole seulement.
import { lazy } from "react";

export default {
  prefixe: "/soutien",
  marques: ["boussole"],
  Espace: lazy(() => import("./Espace.jsx")),
};
