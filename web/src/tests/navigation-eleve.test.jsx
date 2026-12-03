// Issue #306 — Navigation commune de l'espace élève (UX-D3) : cinq entrées, retirées pendant une question (Claude)
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import EspaceEleve from "../eleve/EspaceEleve.jsx";
import { entreeNav, entreesNav, fausseApi } from "./setup.js";

const QUESTION = { id: 7, competence_id: 4, enonce: "Développer (x + 3)².", type: "expression", difficulte: 2 };
const session = () =>
  sessionStorage.setItem(
    "pkp.eleve",
    JSON.stringify({ jeton: "j", eleve: { id: 1, prenom: "Lina", code_classe: "2NDE-A", niveau: "seconde", matiere: "maths" } }),
  );
const navigation = () => screen.queryByRole("navigation", { name: "Espace élève" });

describe("navigation de l'élève en maths (#306)", () => {
  afterEach(() => sessionStorage.clear());

  it("Accueil : démarrage direct et résumé, sans la liste des chapitres ; « Choisir mes chapitres » mène à S'entraîner", async () => {
    session();
    fausseApi({});
    render(<EspaceEleve />);
    expect(await screen.findByRole("button", { name: "Commencer à travailler" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Chapitres à travailler" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Choisir mes chapitres" }));
    expect(entreeNav("S'entraîner")).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("group", { name: "Chapitres à travailler" })).toBeInTheDocument();
  });

  it("pendant une question : navigation retirée ; « Quitter la séance » garde la séance et revient à l'accueil", async () => {
    session();
    const appels = fausseApi({
      "POST /seances": { status: 201, json: { id: 3 } },
      "GET /seances/3/question": { json: QUESTION },
    });
    render(<EspaceEleve />);
    await userEvent.click(await screen.findByRole("button", { name: "Commencer à travailler" }));
    expect(await screen.findByText("Développer (x + 3)².")).toBeInTheDocument();
    expect(navigation()).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "← Quitter la séance" }));
    expect(navigation()).not.toBeNull();
    expect(entreeNav("Accueil")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("heading", { name: "Ta séance t'attend" })).toBeVisible();
    expect(sessionStorage.getItem("pkp.seance")).toBe("3");
    expect(appels.some((a) => a.cle === "POST /seances/3/fin")).toBe(false); // la séance n'est pas close
  });

  it("« Plus » regroupe les pages secondaires ; le diagnostic n'y figure que s'il est ouvert", async () => {
    session();
    fausseApi({ "GET /eleves/moi/diagnostic": { json: { statut: "a-commencer" } } });
    render(<EspaceEleve />);
    expect(entreesNav()).toEqual(["Accueil", "Cours", "S'entraîner", "Ma progression", "Plus"]);
    await userEvent.click(entreeNav("Plus"));
    expect(entreeNav("Plus")).toHaveAttribute("aria-current", "page");
    const menu = screen.getAllByRole("list").find((l) => !l.closest("nav"));
    expect(within(menu).getAllByRole("button").map((b) => b.querySelector("strong").textContent)).toEqual([
      "Diagnostic",
      "Fiches et PDF",
      "Mon historique",
      "Remarques",
    ]);
    await userEvent.click(within(menu).getByRole("button", { name: /Remarques/ }));
    expect(entreeNav("Plus")).toHaveAttribute("aria-current", "page"); // la page reste rattachée à « Plus »
  });
});
