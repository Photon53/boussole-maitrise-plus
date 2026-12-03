// Issue #315 — Sélecteur « Association » dans le bandeau de l'administration (Claude)
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import BandeauAdmin, { avecDomaine } from "../admin/BandeauAdmin.jsx";
import Familles from "../admin/Familles.jsx";
import Professeurs from "../admin/Professeurs.jsx";
import { fausseApi } from "./setup.js";

const STRUCTURES = [
  { code: "principale", nom: "Association principale", active: true },
  { code: "college-x", nom: "Collège X", active: false },
];
const bandeau = (props) => render(<BandeauAdmin jeton="j" onExpire={vi.fn()} domaines={[]} domaine="" onDomaine={vi.fn()} onOuvrir={vi.fn()} {...props} />);

describe("sélecteur d'association du bandeau (#315)", () => {
  it("ajoute domaine et association aux chemins d'API", () => {
    expect(avecDomaine("/admin/classes", "", "")).toBe("/admin/classes");
    expect(avecDomaine("/admin/classes", "maths-lycee")).toBe("/admin/classes?domaine=maths-lycee");
    expect(avecDomaine("/admin/classes?etat=actives", "maths-lycee", "college-x")).toBe(
      "/admin/classes?etat=actives&domaine=maths-lycee&structure=college-x",
    );
    expect(avecDomaine("/admin/classes", "", "college-x")).toBe("/admin/classes?structure=college-x");
  });

  it("propose les associations du compte et transmet le choix", async () => {
    const onStructure = vi.fn();
    bandeau({ structures: STRUCTURES, structure: "", onStructure });
    const choix = screen.getByLabelText("Association");
    expect([...choix.options].map((o) => o.textContent)).toEqual([
      "Toutes les associations", "Association principale", "Collège X (désactivée)",
    ]);
    await userEvent.selectOptions(choix, "college-x");
    expect(onStructure).toHaveBeenCalledWith("college-x");
  });

  it("est masqué quand le compte ne voit qu'une association", () => {
    bandeau({ structures: STRUCTURES.slice(0, 1) });
    expect(screen.queryByLabelText("Association")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Domaine")).toBeInTheDocument();
  });

  it("filtre l'équipe et les familles sur l'association choisie", async () => {
    const appels = fausseApi({
      "GET /admin/domaines": { json: [] },
      "GET /admin/enseignants?structure=college-x": { json: [] },
      "GET /admin/classes?structure=college-x": { json: [] },
      "GET /admin/parents?page=1&structure=college-x": { json: { total: 0, elements: [] } },
    });
    const { unmount } = render(<Professeurs jeton="j" onExpire={vi.fn()} structure="college-x" />);
    await vi.waitFor(() => expect(appels.some((a) => a.cle === "GET /admin/enseignants?structure=college-x")).toBe(true));
    unmount();
    render(<Familles jeton="j" onExpire={vi.fn()} structure="college-x" />);
    await vi.waitFor(() => expect(appels.some((a) => a.cle === "GET /admin/parents?page=1&structure=college-x")).toBe(true));
    expect(appels.some((a) => a.cle === "GET /admin/classes?structure=college-x")).toBe(true);
  });
});
