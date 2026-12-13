// Issue #288 — Choix de qui garder à la suppression d'une association, RGPD-5 bis (Claude)
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Structures from "../admin/Structures.jsx";
import { fausseApi } from "./setup.js";

const EN_QUARANTAINE = {
  code: "asso-b", nom: "Association B", type: "association", active: false, nb_membres: 3, nb_classes: 0,
  nb_groupes_anglais: 0, offre: [], quarantaine_le: "2026-12-12T10:00:00Z", suppression_possible_le: "2099-01-11T10:00:00Z",
};
const ONLINE = { code: "online", nom: "Boussole en ligne", type: "online", active: true, nb_membres: 0, nb_classes: 0, nb_groupes_anglais: 0, offre: [] };
const VIDE = { professeurs: [], enfants: [], eleves: [], eleves_anglais: [], parents: [] };
const CHOIX = {
  candidats: {
    ...VIDE,
    professeurs: [{ id: 4, libelle: "Prof B (prof-b@x.test)" }],
    enfants: [{ id: 7, libelle: "Bérénice (berenice, 2nde)" }],
    eleves: [{ id: 9, libelle: "Célia (2NDE-B)" }],
    parents: [{ id: 2, libelle: "famille-b@x.test" }],
  },
  gardes: VIDE,
};
const rendre = () => render(<Structures jeton="j" onExpire={vi.fn()} domaines={[]} />);

describe("qui garder à la suppression (RGPD-5 bis)", () => {
  it("par défaut personne n'est gardé ; tout garder, ou une partie, puis enregistrer", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [EN_QUARANTAINE] },
      "GET /admin/structures/asso-b/quarantaine/choix": { json: CHOIX },
      "PUT /admin/structures/asso-b/quarantaine/choix": (corps) => ({ json: { ...CHOIX, gardes: { ...VIDE, ...corps } } }),
    });
    rendre();
    await userEvent.click(await screen.findByRole("button", { name: "Choisir qui garder de Association B" }));
    const zone = await screen.findByRole("region", { name: "Qui garder à la suppression de Association B" });
    const eleves = within(zone).getByRole("group", { name: "Élèves (2)" });
    expect(within(eleves).getByRole("radio", { name: "Tout supprimer" })).toBeChecked();
    const profs = within(zone).getByRole("group", { name: "Professeurs et équipe (1)" });
    await userEvent.click(within(profs).getByRole("radio", { name: "Tout garder" }));
    await userEvent.click(within(eleves).getByRole("radio", { name: "Garder une partie" }));
    await userEvent.click(within(eleves).getByRole("checkbox", { name: "Garder Célia (2NDE-B)" })); // décoche Célia
    await userEvent.click(within(zone).getByRole("button", { name: "Enregistrer le choix" }));
    const envoi = appels.find((a) => a.cle === "PUT /admin/structures/asso-b/quarantaine/choix").corps;
    expect(envoi).toEqual({ professeurs: [4], enfants: [7], eleves: [], eleves_anglais: [], parents: [] });
    expect(await screen.findByText(/Choix enregistré pour « Association B »/)).toBeInTheDocument();
  });

  it("la structure « online » ne propose pas de quarantaine", async () => {
    fausseApi({ "GET /admin/structures": { json: [ONLINE] } });
    rendre();
    expect(await screen.findByText(/élèves sans professeur/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mettre Boussole en ligne en quarantaine" })).not.toBeInTheDocument();
  });
});
