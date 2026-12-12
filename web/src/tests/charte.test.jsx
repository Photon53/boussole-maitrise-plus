// Issue #183 — Page « Charte et confidentialité » et acceptation à la première connexion (Claude)
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import Charte, { completer } from "../Charte.jsx";
import EspaceParent from "../parent/EspaceParent.jsx";
import { fausseApi } from "./setup.js";

const EN_VIGUEUR = { version: "2027-01", responsable: "Responsable fictif", contact: "contact@exemple.test", hebergement: "UE" };

describe("page publique de la charte", () => {
  it("affiche la version et les valeurs du serveur", async () => {
    fausseApi({ "GET /charte": { json: EN_VIGUEUR } });
    render(<Charte />);
    expect(await screen.findByText(/Version en vigueur : 2027-01/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Charte d'utilisation de Boussole Maîtrise+" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Notice de confidentialité" })).toBeInTheDocument();
    expect(screen.getAllByText(/contact@exemple\.test/).length).toBeGreaterThan(0);
  });

  it("signale un document en préparation sans version", async () => {
    fausseApi({ "GET /charte": { json: { version: null, responsable: "", contact: "", hebergement: "" } } });
    render(<Charte />);
    expect(await screen.findByText(/Document en préparation/)).toBeInTheDocument();
  });

  it("échappe les valeurs de la configuration", () => {
    expect(completer("Contact : {{contact}}", { contact: "<b>x</b>" })).toBe("Contact : &lt;b&gt;x&lt;/b&gt;");
    expect(completer("{{responsable}}", {})).toBe("à préciser");
  });
});

describe("acceptation par le parent", () => {
  it("bloque l'espace jusqu'à l'acceptation, puis l'ouvre", async () => {
    sessionStorage.setItem(
      "pkp.parent",
      JSON.stringify({ jeton: "j", email: "parent@exemple.fr", mdp_provisoire: false, charte_a_accepter: true }),
    );
    const appels = fausseApi({
      "GET /charte": { json: EN_VIGUEUR },
      "POST /parents/charte": { json: { jeton: "j", email: "parent@exemple.fr", mdp_provisoire: false, charte_a_accepter: false } },
      "GET /parents/famille": { json: [] },
      "GET /parents/enfants": { json: [] },
    });
    render(<EspaceParent />);
    expect(await screen.findByRole("heading", { name: "Charte d'utilisation" })).toBeInTheDocument();
    const bouton = screen.getByRole("button", { name: "Accepter et continuer" });
    expect(bouton).toBeDisabled();
    await userEvent.click(await screen.findByLabelText(/pour moi et pour mes enfants/));
    await userEvent.click(bouton);
    expect(appels.find((a) => a.cle === "POST /parents/charte").corps).toEqual({ version: "2027-01" });
    expect(await screen.findByText(/Aucun enfant|enfant/i)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Charte d'utilisation" })).not.toBeInTheDocument();
  });
});

describe("session ouverte avant une nouvelle version", () => {
  it("se ferme au premier refus « charte », pour montrer l'acceptation à la reconnexion", async () => {
    sessionStorage.setItem("pkp.parent", JSON.stringify({ jeton: "j", email: "parent@exemple.fr", mdp_provisoire: false }));
    const refus = { status: 403, json: { detail: "Acceptez d'abord la charte d'utilisation." } };
    fausseApi({ "GET /parents/famille": refus, "GET /parents/enfants": refus });
    render(<EspaceParent />);
    expect(await screen.findByRole("button", { name: "Se connecter" })).toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem("pkp.parent"))).toBeNull();
  });
});
