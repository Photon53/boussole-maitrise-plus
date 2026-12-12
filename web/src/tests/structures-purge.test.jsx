// Issue #288 — Purge d'une association en deux temps, RGPD-5 (Claude)
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import Structures from "../admin/Structures.jsx";
import { fausseApi } from "./setup.js";

const ASSO_B = { code: "asso-b", nom: "Association B", active: true, nb_membres: 3, nb_classes: 1, nb_groupes_anglais: 0, offre: [] };
const rendre = () => render(<Structures jeton="j" onExpire={vi.fn()} domaines={[]} />);

afterEach(() => vi.restoreAllMocks());

describe("purge en deux temps (RGPD-5)", () => {
  it("met en quarantaine après ressaisie du code", async () => {
    const enQuarantaine = {
      ...ASSO_B, active: false, quarantaine_le: "2026-12-12T10:00:00Z", suppression_possible_le: "2099-01-11T10:00:00Z",
    };
    const appels = fausseApi({
      "GET /admin/structures": { json: [ASSO_B] },
      "POST /admin/structures/asso-b/quarantaine": { json: enQuarantaine },
    });
    vi.spyOn(window, "prompt").mockReturnValue("asso-b");
    rendre();
    await userEvent.click(await screen.findByRole("button", { name: "Mettre Association B en quarantaine" }));
    expect(appels.find((a) => a.cle === "POST /admin/structures/asso-b/quarantaine").corps).toEqual({ confirmation: "asso-b" });
    expect(await screen.findByText(/En quarantaine : suppression possible/)).toBeInTheDocument();
    // Suppression définitive impossible avant la fin de la quarantaine ; plus de réactivation directe.
    expect(screen.getByRole("button", { name: "Supprimer définitivement les données de Association B" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Réactiver Association B" })).not.toBeInTheDocument();
  });

  it("n'envoie rien si la confirmation est annulée", async () => {
    const appels = fausseApi({ "GET /admin/structures": { json: [ASSO_B] } });
    vi.spyOn(window, "prompt").mockReturnValue(null);
    rendre();
    await userEvent.click(await screen.findByRole("button", { name: "Mettre Association B en quarantaine" }));
    expect(appels.map((a) => a.cle)).toEqual(["GET /admin/structures"]);
  });

  it("valide la suppression définitive une fois la quarantaine écoulée", async () => {
    const echue = { ...ASSO_B, active: false, quarantaine_le: "2026-10-01T10:00:00Z", suppression_possible_le: "2026-10-31T10:00:00Z" };
    const purgee = { ...ASSO_B, active: false, purgee_le: "2026-12-12T10:00:00Z", nb_membres: 0, nb_classes: 0 };
    let premier = true;
    const appels = fausseApi({
      "GET /admin/structures": () => {
        const json = premier ? [echue] : [purgee];
        premier = false;
        return { json };
      },
      "POST /admin/structures/asso-b/purge": { json: { classes: 1 } },
    });
    vi.spyOn(window, "prompt").mockReturnValue("asso-b");
    rendre();
    await userEvent.click(await screen.findByRole("button", { name: "Supprimer définitivement les données de Association B" }));
    expect(appels.map((a) => a.cle)).toContain("POST /admin/structures/asso-b/purge");
    expect(await screen.findByText(/Données supprimées le/)).toBeInTheDocument();
  });
});
