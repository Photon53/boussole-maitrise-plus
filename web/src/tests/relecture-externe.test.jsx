// Issue #73 — Relecture externe : export du lot, aperçu du classeur rempli, application (Claude)
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import RelectureExterne from "../admin/RelectureExterne.jsx";
import { fausseApi } from "./setup.js";

const RAPPORT = {
  lot: "REL-12-ABCDEF01", applicables: 1, inchangees: 0, refusees: 1, conflits: 1, sans_decision: 4, appliquees: 0,
  lignes: [
    { ligne: 2, code: "1RE-SUI-TERME-01", decision: "Validée", etat: "applicable", motif: null },
    { ligne: 3, code: "1RE-SUI-TERME-02", decision: "Non validée", etat: "refusee", motif: "remarque obligatoire pour « Non validée »" },
    { ligne: 4, code: "1RE-SUI-TERME-03", decision: "Validée", etat: "conflit", motif: "question modifiée depuis l'export" },
  ],
};

describe("relecture externe (#73)", () => {
  it("exporte la sélection, montre l'aperçu sans écrire, puis applique les seules décisions sûres", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const onApplique = vi.fn();
    const appels = fausseApi({
      "POST /admin/relecture/lots": { json: {} },
      "POST /admin/relecture/import?simulation=true": { json: RAPPORT },
      "POST /admin/relecture/import?simulation=false": { json: { ...RAPPORT, appliquees: 1 } },
    });
    render(<RelectureExterne jeton="j" onExpire={vi.fn()} filtres={{ domaine: "maths-lycee", q: "SUI" }} onFermer={vi.fn()} onApplique={onApplique} />);

    await userEvent.click(screen.getByRole("button", { name: /Exporter le lot/ }));
    expect(appels.find((a) => a.cle === "POST /admin/relecture/lots").corps).toEqual({ domaine: "maths-lycee", q: "SUI" });

    const fichier = new File(["x"], "rempli.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    await userEvent.upload(screen.getByLabelText(/Classeur rempli/), fichier);
    await userEvent.click(screen.getByRole("button", { name: "Analyser le classeur" }));
    expect(await screen.findByText(/1 décision\(s\) applicable\(s\)/)).toBeInTheDocument();
    expect(screen.getByText("remarque obligatoire pour « Non validée »")).toBeInTheDocument();
    expect(appels.some((a) => a.cle === "POST /admin/relecture/import?simulation=false")).toBe(false);

    await userEvent.click(screen.getByRole("button", { name: "Appliquer 1 décision(s)" }));
    expect(await screen.findByText(/1 décision\(s\) enregistrée\(s\)/)).toBeInTheDocument();
    expect(onApplique).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Appliquer 1 décision(s)" })).toBeDisabled();
  });
});
