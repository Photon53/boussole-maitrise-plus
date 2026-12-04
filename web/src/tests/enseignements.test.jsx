// Issue #327 — Page publique de présentation des enseignements (Claude)
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Accueil from "../Accueil.jsx";
import Enseignements from "../Enseignements.jsx";
import { marqueDe } from "../marque.js";
import { DOMAINES_PAR_DEFAUT } from "../parcoursPublics.js";
import { fausseApi } from "./setup.js";

const ROUTES = ["/eleve", "/", "/methode", "#enseignement-maths", "#enseignement-anglais", "#enseignement-francais"];

describe.each([
  ["boussole", /\bPKP\b/],
  ["pkp", /Boussole|Spirale|Maîtrise\+/],
])("page des enseignements %s", (code, absent) => {
  const marque = marqueDe(code);

  it("présente les trois matières, avec un sommaire, sans tarif ni lien mort", () => {
    fausseApi({});
    render(<Enseignements marque={marque} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`Les enseignements de ${marque.nom} ${marque.suffixe}`);
    for (const titre of ["Mathématiques", "Anglais", "Français"]) {
      expect(screen.getByRole("heading", { level: 2, name: titre })).toBeInTheDocument();
    }
    const sommaire = screen.getByRole("navigation", { name: "Sommaire des matières" });
    expect(within(sommaire).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      "#enseignement-maths",
      "#enseignement-anglais",
      "#enseignement-francais",
    ]);
    expect(document.body.textContent).not.toMatch(absent);
    expect(document.body.textContent).not.toMatch(/€|tarif|abonnement|\bprix\b/i);
    for (const lien of screen.getAllByRole("link")) expect(ROUTES).toContain(lien.getAttribute("href"));
  });
});

describe("état des parcours", () => {
  it("suit les réglages des domaines : un parcours fermé n'est jamais annoncé ouvert", async () => {
    const domaines = DOMAINES_PAR_DEFAUT.map((d) => ({ ...d, etat: d.code === "francais-college" ? "ouvert" : "en_chantier" }));
    fausseApi({ "GET /domaines/publics": { json: domaines } });
    render(<Enseignements marque={marqueDe("pkp")} />);
    const francais = screen.getByRole("heading", { level: 2, name: "Français" }).closest("section");
    expect(await within(francais).findByText(/Collège : Ouvert/)).toBeInTheDocument();
    const maths = screen.getByRole("heading", { level: 2, name: "Mathématiques" }).closest("section");
    expect(within(maths).queryByText(/: Ouvert/)).not.toBeInTheDocument();
    expect(within(maths).getByText(/Lycée : En construction/)).toBeInTheDocument();
  });

  it("garde l'état connu si l'API ne répond pas", () => {
    fausseApi({});
    render(<Enseignements marque={marqueDe("pkp")} />);
    const anglais = screen.getByRole("heading", { level: 2, name: "Anglais" }).closest("section");
    expect(within(anglais).getByText(/Collège : Ouvert/)).toBeInTheDocument();
    expect(within(anglais).getByText(/Lycée : En construction/)).toBeInTheDocument();
  });
});

describe("accès depuis l'accueil", () => {
  it.each(["boussole", "pkp"])("l'accueil %s mène à la page des enseignements", (code) => {
    fausseApi({});
    render(<Accueil marque={marqueDe(code)} />);
    const parcours = screen.getByRole("heading", { level: 2, name: "Les parcours" }).closest("section");
    expect(within(parcours).getByRole("link", { name: /Nos enseignements/ })).toHaveAttribute("href", "/enseignements");
  });
});
