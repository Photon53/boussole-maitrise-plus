// Issue #156 — Perte d'accès en mode pilote accompagné : on dit à qui s'adresser, sans lien libre (Claude)
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import EspaceEleve from "../eleve/EspaceEleve.jsx";
import EspaceParent from "../parent/EspaceParent.jsx";
import { fausseApi } from "./setup.js";

// Pas d'inscription libre ni de « mot de passe oublié » automatique tant que ce mode n'est pas ouvert (RGPD-6).
const LIBRE = /s'inscrire|inscription|créer un compte|réinitialiser|mot de passe oublié/i;

function sansLienLibre() {
  for (const element of [...screen.queryAllByRole("link"), ...screen.queryAllByRole("button")]) {
    expect(element.textContent).not.toMatch(LIBRE);
  }
}

describe("perte d'accès (#156)", () => {
  it("l'élève sait à qui demander un nouveau code", () => {
    fausseApi({});
    render(<EspaceEleve />);
    expect(screen.getByText(/Code oublié ou carte perdue : demande un nouveau code à ton\s+professeur \(ou à tes parents si tu as une carte de famille\)/)).toBeInTheDocument();
    sansLienLibre();
  });

  it("le parent sait à qui demander un nouveau mot de passe", () => {
    fausseApi({});
    render(<EspaceParent />);
    expect(screen.getByText(/demandez-en un nouveau au professeur de votre enfant ou\s+à l'administrateur/)).toBeInTheDocument();
    sansLienLibre();
  });
});
