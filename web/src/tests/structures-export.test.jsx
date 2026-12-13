// Issue #288 — Export et simulation de purge par association (Claude)
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Structures from "../admin/Structures.jsx";
import { fausseApi } from "./setup.js";

const ASSO_B = { code: "asso-b", nom: "Association B", active: true, nb_membres: 3, nb_classes: 1, nb_groupes_anglais: 0, offre: [] };
const RAPPORT = {
  simulation: true,
  association: { code: "asso-b", nom: "Association B" },
  supprimes: { classes: 1, groupes_anglais: 0, inscriptions_eleves: 2, seances: 5, enfants_inscrits_seulement_ici: 1, familles_seulement_ici: 1 },
  detaches: { enfants_aussi_ailleurs: 1, familles_aussi_ailleurs: 1, membres_aussi_ailleurs: 0 },
  a_decider: { membres_seulement_ici: 3, professeurs_seulement_ici: 3 },
  conserve: ["journal des actions (traçabilité)", "contenus pédagogiques communs"],
  choix: { professeurs: { gardes: 1, supprimes: 2 }, eleves: { gardes: 0, supprimes: 1 }, parents: { gardes: 0, supprimes: 1 } },
};
const rendre = () => render(<Structures jeton="j" onExpire={vi.fn()} domaines={[]} />);

describe("export et simulation de purge d'une structure (#288)", () => {
  it("affiche la simulation de purge sans rien supprimer", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [ASSO_B] },
      "GET /admin/structures/asso-b/purge/simulation": { json: RAPPORT },
    });
    rendre();
    await userEvent.click(await screen.findByRole("button", { name: "Simuler la purge de Association B" }));
    const rapport = await screen.findByRole("region", { name: "Simulation de purge de Association B" });
    expect(rapport).toHaveTextContent("Simulation : rien n'a été supprimé.");
    expect(rapport).toHaveTextContent("2 inscriptions d'élèves");
    expect(rapport).toHaveTextContent("1 familles présentes aussi ailleurs");
    // RGPD-5 bis : la simulation tient compte du choix « Qui garder ? ».
    expect(rapport).toHaveTextContent("Professeurs et équipe : 1 gardé, 2 supprimés");
    expect(appels.map((a) => a.cle)).not.toContain("DELETE /admin/structures/asso-b");
  });

  it("télécharge l'export JSON de la structure", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [ASSO_B] },
      "GET /admin/structures/asso-b/export": { json: { association: { code: "asso-b" } } },
    });
    vi.stubGlobal("URL", { ...URL, createObjectURL: vi.fn(() => "blob:x"), revokeObjectURL: vi.fn() });
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    rendre();
    await userEvent.click(await screen.findByRole("button", { name: "Exporter les données de Association B" }));
    expect(await screen.findByText("Données de « Association B » exportées.")).toBeInTheDocument();
    expect(appels.map((a) => a.cle)).toContain("GET /admin/structures/asso-b/export");
    expect(clic).toHaveBeenCalled();
  });
});
