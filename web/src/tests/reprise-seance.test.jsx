// Issue #306 — Reprise de séance, accueil de l'élève en maths : travail récent et notions à revoir (Claude)
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Exercice from "../eleve/Exercice.jsx";
import { resumerTravail } from "../eleve/TravailRecent.jsx";
import { fausseApi } from "./setup.js";

const reponse = (seance_id, competence_id, competence, correcte, repondu_le = "2026-12-01T10:00:00Z") => ({
  id: Math.random(), repondu_le, seance_id, question_id: 1, competence_id, competence, chapitre: "Calcul littéral",
  enonce: "…", type: "expression", difficulte: 1, reponse_donnee: "x", correcte, solution: "y", duree_s: 10,
});
const HISTORIQUE = {
  total: 4,
  erreurs: 2,
  elements: [
    reponse(3, 10, "Développer une expression", true),
    reponse(3, 10, "Développer une expression", false),
    reponse(3, 11, "Factoriser une expression", true),
    reponse(2, 12, "Utiliser la fonction carré", false, "2026-11-28T10:00:00Z"),
  ],
};
const PROGRESSION = [
  { competence_id: 10, code: "A", libelle: "Développer une expression", chapitre: "Calcul littéral", nb_reponses: 6, maitrise: 0.42, maitrisee: false },
  { competence_id: 11, code: "B", libelle: "Factoriser une expression", chapitre: "Calcul littéral", nb_reponses: 3, maitrise: 0.71, maitrisee: false },
  { competence_id: 12, code: "C", libelle: "Utiliser la fonction carré", chapitre: "Fonctions de référence", nb_reponses: 4, maitrise: 0.34, maitrisee: false },
  { competence_id: 13, code: "D", libelle: "Jamais travaillée", chapitre: "Vecteurs", nb_reponses: 0, maitrise: 0, maitrisee: false },
];

describe("résumé du travail (données déjà fournies par l'API)", () => {
  it("résume la séance en cours, par notion, et liste les notions faibles déjà travaillées", () => {
    const r = resumerTravail(HISTORIQUE, PROGRESSION, "3");
    expect(r.enCours).toBe(true);
    expect([r.reponses, r.reussies]).toEqual([3, 2]);
    expect(r.notions.map((n) => [n.libelle, n.reussies, n.total])).toEqual([
      ["Développer une expression", 1, 2],
      ["Factoriser une expression", 1, 1],
    ]);
    // Seules les notions déjà travaillées et sous 50 % sont « à revoir », la plus faible d'abord.
    expect(r.aRevoir.map((p) => p.libelle)).toEqual(["Utiliser la fonction carré", "Développer une expression"]);
  });

  it("sans séance en cours, ou sans réponse dans la séance, prend la dernière séance", () => {
    expect(resumerTravail(HISTORIQUE, PROGRESSION, null).enCours).toBe(false);
    expect(resumerTravail(HISTORIQUE, PROGRESSION, null).reponses).toBe(3);
    expect(resumerTravail(HISTORIQUE, PROGRESSION, 99).enCours).toBe(false);
  });

  it("sans historique : rien à résumer", () => {
    const r = resumerTravail({ total: 0, erreurs: 0, elements: [] }, [], null);
    expect([r.reponses, r.notions.length, r.aRevoir.length]).toEqual([0, 0, 0]);
  });
});

describe("accueil de séance en maths", () => {
  const routes = {
    "GET /eleves/moi/historique": { json: HISTORIQUE },
    "GET /eleves/moi/progression": { json: PROGRESSION },
  };

  it("avec une séance en cours : reprise, travail de cette séance et notions à revoir", async () => {
    sessionStorage.setItem("pkp.seance", "3");
    fausseApi(routes);
    const onVoirCours = vi.fn();
    render(<Exercice jeton="j" onExpire={vi.fn()} onVoirCours={onVoirCours} />);
    expect(screen.getByRole("button", { name: "Reprendre ma séance" })).toBeInTheDocument();
    const travail = (await screen.findByRole("heading", { name: /Dans cette séance/ })).closest("section");
    expect(within(travail).getByText("3 réponses, 2 réussies")).toBeInTheDocument();
    expect(within(travail).getByRole("progressbar", { name: "Développer une expression" })).toHaveAttribute("aria-valuenow", "42");
    const aRevoir = screen.getByRole("heading", { name: "À revoir" }).closest("section");
    expect(within(aRevoir).getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(within(aRevoir).getByRole("button", { name: "Relire le cours : Utiliser la fonction carré" }));
    expect(onVoirCours).toHaveBeenCalledWith(12);
  });

  it("sans séance en cours : la dernière séance, puis le choix des chapitres", async () => {
    fausseApi(routes);
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: /Ta dernière séance/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Commencer à travailler" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Chapitres à travailler" })).toBeInTheDocument();
  });

  it("premier passage, ou résumé indisponible : l'écran reste celui du choix, sans bloc vide", async () => {
    fausseApi({ "GET /eleves/moi/historique": { json: { total: 0, erreurs: 0, elements: [] } }, "GET /eleves/moi/progression": { json: [] } });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    expect(await screen.findByRole("group", { name: "Chapitres à travailler" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /dernière séance|À revoir/ })).toBeNull();
  });

  it("en français : pas de résumé des maths", async () => {
    const appels = fausseApi(routes);
    render(<Exercice jeton="j" onExpire={vi.fn()} francais />);
    await screen.findByRole("group", { name: "Chapitres à travailler" });
    expect(appels.some((a) => a.cle === "GET /eleves/moi/historique")).toBe(false);
  });
});
