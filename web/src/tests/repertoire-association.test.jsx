// Issue #315 — Répertoire des élèves filtré par l'association du bandeau (Claude)
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixerAssociation } from "../admin/BandeauAdmin.jsx";
import Repertoire from "../admin/Repertoire.jsx";

afterEach(() => fixerAssociation(""));

describe("répertoire et association du bandeau (#315)", () => {
  it("demande les élèves de l'association choisie", async () => {
    fixerAssociation("college-x");
    const appeler = vi.fn((chemin) => Promise.resolve(chemin.startsWith("/admin/repertoire") ? { total: 0, elements: [] } : []));
    render(<Repertoire appeler={appeler} jeton="j" onExpire={vi.fn()} />);
    await vi.waitFor(() =>
      expect(appeler.mock.calls.some(([c]) => c.startsWith("/admin/repertoire?") && c.includes("structure=college-x"))).toBe(true),
    );
  });
});
