// Issue #294 — Écran de création et de gestion des structures (Claude)
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { pagesPermises } from "../admin/EspaceAdmin.jsx";
import Structures, { codeDepuisNom } from "../admin/Structures.jsx";
import { fausseApi } from "./setup.js";

const PRINCIPALE = { code: "principale", nom: "Association principale", active: true, nb_membres: 4, nb_classes: 3, nb_groupes_anglais: 1 };
const COLLEGE = { code: "college-jean-moulin", nom: "Collège Jean-Moulin", active: true, nb_membres: 0, nb_classes: 0, nb_groupes_anglais: 0 };

describe("associations et établissements (#294)", () => {
  it("propose un code technique à partir du nom", () => {
    expect(codeDepuisNom("Collège Jean-Moulin")).toBe("college-jean-moulin");
    expect(codeDepuisNom("  Lycée d'Été  ")).toBe("lycee-d-ete");
    expect(codeDepuisNom("x".repeat(40))).toHaveLength(30);
  });

  it("liste les structures et en crée une nouvelle", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [PRINCIPALE] },
      "POST /admin/structures": { status: 201, json: COLLEGE },
    });
    render(<Structures jeton="j" onExpire={vi.fn()} />);
    const ligne = (await screen.findByText("Association principale")).closest("tr");
    expect(ligne).toHaveTextContent("principale");
    await userEvent.type(screen.getByLabelText("Nom"), "Collège Jean-Moulin");
    expect(screen.getByLabelText("Code")).toHaveValue("college-jean-moulin");
    await userEvent.click(screen.getByRole("button", { name: "Créer la structure" }));
    expect(await screen.findByRole("status")).toHaveTextContent("« Collège Jean-Moulin » est créée (code college-jean-moulin).");
    expect(appels.find((a) => a.cle === "POST /admin/structures").corps).toEqual({ code: "college-jean-moulin", nom: "Collège Jean-Moulin" });
    expect(screen.getByText("Collège Jean-Moulin").closest("tr")).toBeInTheDocument();
    expect(screen.getByLabelText("Nom")).toHaveValue("");
  });

  it("garde le code saisi à la main et affiche le refus d'un code déjà pris", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [PRINCIPALE] },
      "POST /admin/structures": { status: 409, json: { detail: "Une association a déjà le code principale." } },
    });
    render(<Structures jeton="j" onExpire={vi.fn()} />);
    await screen.findByText("Association principale");
    await userEvent.type(screen.getByLabelText("Nom"), "Autre");
    const code = screen.getByLabelText("Code");
    await userEvent.clear(code);
    await userEvent.type(code, "principale");
    await userEvent.type(screen.getByLabelText("Nom"), " nom");
    expect(code).toHaveValue("principale");
    await userEvent.click(screen.getByRole("button", { name: "Créer la structure" }));
    expect(await screen.findByText("Une association a déjà le code principale.")).toBeInTheDocument();
    expect(appels.find((a) => a.cle === "POST /admin/structures").corps.code).toBe("principale");
  });

  it("refuse un code invalide sans appeler l'API", async () => {
    fausseApi({ "GET /admin/structures": { json: [] } });
    render(<Structures jeton="j" onExpire={vi.fn()} />);
    expect(await screen.findByText("Aucune structure.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nom"), "É");
    expect(screen.getByLabelText("Code")).toHaveValue("e");
    expect(screen.getByRole("button", { name: "Créer la structure" })).toBeDisabled();
  });

  it("désactive après confirmation, puis réactive, et renomme", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [COLLEGE] },
      "PATCH /admin/structures/college-jean-moulin": (corps) => ({ json: { ...COLLEGE, ...corps } }),
    });
    const confirmer = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Structures jeton="j" onExpire={vi.fn()} />);
    const ligne = (await screen.findByText("Collège Jean-Moulin")).closest("tr");
    await userEvent.click(within(ligne).getByRole("button", { name: "Désactiver Collège Jean-Moulin" }));
    expect(appels.some((a) => a.cle.startsWith("PATCH"))).toBe(false); // confirmation refusée : rien n'est envoyé
    await userEvent.click(within(ligne).getByRole("button", { name: "Désactiver Collège Jean-Moulin" }));
    expect(await screen.findByRole("status")).toHaveTextContent("« Collège Jean-Moulin » est désactivée.");
    expect(ligne).toHaveTextContent("Désactivée");
    await userEvent.click(within(ligne).getByRole("button", { name: "Réactiver Collège Jean-Moulin" }));
    expect(await screen.findByRole("status")).toHaveTextContent("est réactivée");
    expect(confirmer).toHaveBeenCalledTimes(2); // pas de confirmation pour réactiver

    vi.spyOn(window, "prompt").mockReturnValueOnce("Collège Jean Moulin (Lyon)");
    await userEvent.click(within(ligne).getByRole("button", { name: "Renommer Collège Jean-Moulin" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Renommée en « Collège Jean Moulin (Lyon) ».");
    expect(appels.filter((a) => a.cle.startsWith("PATCH")).map((a) => a.corps)).toEqual([
      { active: false }, { active: true }, { nom: "Collège Jean Moulin (Lyon)" },
    ]);
  });

  it("se range dans « Comptes », après « Élèves et classes », pour le seul super administrateur", () => {
    const comptes = pagesPermises(null).filter((p) => p.groupe === "Comptes").map((p) => p.libelle);
    expect(comptes).toEqual(["Équipe", "Familles", "Élèves et classes", "Associations et établissements"]);
    const vers = (permissions) => pagesPermises(permissions).map((p) => p.vers);
    expect(vers(["configuration"])).toContain("/admin/structures");
    expect(vers(["association.gerer", "association.eleves", "comptes.gerer"])).not.toContain("/admin/structures");
  });
});
