// Issue #39 — Pagination de la banque d'exercices : taille 10/20/30, filtres conservés, retour en page 1 (Claude)
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Exercices, { TAILLES_PAGE, resume } from "../admin/Exercices.jsx";
import { fausseApi } from "./setup.js";

const question = (id) => ({
  id, code: `Q-${id}`, competence_id: 3, competence: "Moyenne", chapitre: "Statistiques", niveau: "2nde",
  enonce: `Énoncé ${id}`, type: "numerique", solution: "10", difficulte: 1, archivee: false, forme: null,
  source: "PKP Math", source_url: null, licence_source: null, adaptation: "originale", statut_validation: "a-valider",
  valide_par: null, valide_le: null, auteur: "Auteur", nb_reponses: 0, taux_reussite: null, peut_valider: true,
});

/** Fausse banque de 45 questions : l'API répond selon `page`, `taille` et `niveau`, comme le serveur. */
function banque(base = "/admin") {
  const toutes = Array.from({ length: 45 }, (_, i) => question(i + 1));
  const routes = { [`GET ${base}/contenu`]: { json: [] } };
  const reponse = (params) => {
    const taille = Number(params.get("taille"));
    const page = Number(params.get("page"));
    const filtrees = params.get("niveau") === "1re" ? toutes.slice(0, 12) : toutes;
    return { json: { total: filtrees.length, page, taille, elements: filtrees.slice((page - 1) * taille, page * taille) } };
  };
  fausseApi(routes);
  const autres = globalThis.fetch;
  const listes = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, options) => {
      const chemin = url.replace(/^\/api/, "");
      if (!chemin.startsWith(`${base}/questions?`)) return autres(url, options);
      const params = new URLSearchParams(chemin.split("?")[1]);
      listes.push(params);
      const { json } = reponse(params);
      return { ok: true, status: 200, json: async () => json };
    }),
  );
  return { listes: () => listes };
}

describe("pagination de la banque d'exercices (#39)", () => {
  it("propose 10, 20 ou 30 par page, 20 par défaut, et ne demande que la page affichée", async () => {
    const { listes } = banque();
    render(<Exercices jeton="j" onExpire={vi.fn()} />);
    expect(await screen.findByText(/^Q-1 ·/)).toBeInTheDocument();
    const selecteur = screen.getByLabelText("Par page");
    expect([...selecteur.options].map((o) => Number(o.value))).toEqual(TAILLES_PAGE);
    expect(selecteur).toHaveValue("20");
    expect(listes().at(-1).get("taille")).toBe("20");
    expect(screen.getAllByRole("row")).toHaveLength(1 + 20);
    expect(screen.getByText("45 questions · 1 à 20")).toBeInTheDocument();
    expect(screen.getByText(/\/ 3/)).toBeInTheDocument();
  });

  it("changer de taille revient à la première page et garde les filtres", async () => {
    const { listes } = banque();
    render(<Exercices jeton="j" onExpire={vi.fn()} />);
    await screen.findByText(/^Q-1 ·/);
    await userEvent.selectOptions(screen.getByLabelText("Niveau"), "1re");
    await screen.findByText("12 questions · 1 à 12");
    await userEvent.selectOptions(screen.getByLabelText("Par page"), "10");
    await screen.findByText("12 questions · 1 à 10");
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    await screen.findByText("12 questions · 11 à 12");
    const derniere = listes().at(-1);
    expect(Object.fromEntries(derniere)).toMatchObject({ page: "2", taille: "10", niveau: "1re", archivees: "false" });
    // Modifier un filtre ramène en page 1, avec la taille choisie.
    await userEvent.selectOptions(screen.getByLabelText("Niveau"), "");
    await screen.findByText("45 questions · 1 à 10");
    expect(Object.fromEntries(listes().at(-1))).toMatchObject({ page: "1", taille: "10" });
  });

  it("choix direct d'une page, en gardant la recherche", async () => {
    const { listes } = banque("/enseignants/validation");
    render(<Exercices jeton="j" onExpire={vi.fn()} base="/enseignants/validation" />);
    await screen.findByText(/^Q-1 ·/);
    await userEvent.type(screen.getByLabelText("Code ou énoncé"), "moyenne de");
    await screen.findByText("45 questions · 1 à 20");
    await userEvent.selectOptions(screen.getByLabelText("Aller à la page"), "3");
    await screen.findByText("45 questions · 41 à 45");
    expect(Object.fromEntries(listes().at(-1))).toMatchObject({ page: "3", taille: "20", q: "moyenne de" });
    expect(screen.getByRole("button", { name: "Suivant" })).toBeDisabled();
  });

  it("résumé des résultats", () => {
    expect(resume(0, 1, 20)).toBe("0 question");
    expect(resume(1, 1, 20)).toBe("1 question · 1 à 1");
    expect(resume(45, 2, 20)).toBe("45 questions · 21 à 40");
  });
});
