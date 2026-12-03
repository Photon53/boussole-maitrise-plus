// Issue #288 — Écran des administrateurs d'association et des gestionnaires (Claude)
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { avecDomaine, fixerAssociation } from "../admin/BandeauAdmin.jsx";
import { estRestreint, pagesPermises } from "../admin/EspaceAdmin.jsx";
import MonAssociation from "../admin/MonAssociation.jsx";
import Structures from "../admin/Structures.jsx";
import { fausseApi } from "./setup.js";

const ASSO_B = { code: "asso-b", nom: "Association B", active: true, nb_membres: 3, nb_classes: 1, nb_groupes_anglais: 0, offre: [] };
const CLASSE = { id: 7, code: "2NDE-B-1", enseignant: "Mme Prof", nb_eleves: 1 };
const ROUTES = {
  "GET /admin/structures": { json: [ASSO_B] },
  "GET /admin/classes": { json: [CLASSE] },
  "GET /admin/classes/7/eleves": { json: [{ id: 41, prenom: "Bérénice", identifiant: "Berenice3", a_un_code: true }] },
  "GET /admin/parents": { json: { total: 0, elements: [] } },
};
const rendre = (permissions) => render(<MonAssociation jeton="j" onExpire={vi.fn()} permissions={permissions} />);

afterEach(() => fixerAssociation(""));

describe("pages de l'administration selon le rôle (#288)", () => {
  const libelles = (permissions) => pagesPermises(permissions).map((p) => p.libelle);

  it("un gestionnaire ou un administrateur d'association n'a que « Mon association »", () => {
    expect(estRestreint(["association.eleves"])).toBe(true);
    expect(libelles(["association.eleves"])).toEqual(["Mon association"]);
    expect(libelles(["association.gerer", "association.eleves"])).toEqual(["Mon association"]);
    // Aussi professeurs : leurs droits de lecture du contenu ne leur ouvrent pas les écrans du super administrateur.
    expect(libelles(["association.eleves", "contenu.lire", "contenu.soumettre", "pilotage.domaine"])).toEqual(["Mon association"]);
  });

  it("le super administrateur garde les écrans complets, sans « Mon association »", () => {
    const tout = ["configuration", "comptes.gerer", "parents.gerer", "pilotage.global", "association.gerer", "association.eleves"];
    expect(estRestreint(tout)).toBe(false);
    expect(libelles(tout)).not.toContain("Mon association");
    expect(libelles(tout)).toContain("Associations et établissements");
    expect(libelles(null)).not.toContain("Mon association");
  });
});

describe("sélecteur « Association » (#288)", () => {
  it("ajoute l'association choisie à chaque liste, avec ou sans domaine", () => {
    expect(avecDomaine("/admin/classes", "")).toBe("/admin/classes");
    fixerAssociation("asso-b");
    expect(avecDomaine("/admin/classes", "")).toBe("/admin/classes?structure=asso-b");
    expect(avecDomaine("/admin/classes?etat=actives", "maths-lycee")).toBe("/admin/classes?etat=actives&structure=asso-b&domaine=maths-lycee");
  });
});

describe("Mon association (#288)", () => {
  it("le gestionnaire voit ses classes et donne un nouveau code, sans onglet Équipe", async () => {
    const appels = fausseApi({ ...ROUTES, "POST /admin/eleves/41/code": { json: { id: 41, prenom: "Bérénice", code: "KQ7-M2P", identifiant: "Berenice3" } } });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    rendre(["association.eleves"]);
    expect(await screen.findByRole("heading", { name: "Association B" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Équipe" })).not.toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText("Classe"), "7");
    await userEvent.click(await screen.findByRole("button", { name: "Nouveau code pour Bérénice" }));
    expect(await screen.findByText(/Nouveau code de Bérénice : KQ7-M2P/)).toBeInTheDocument();
    expect(appels.map((a) => a.cle)).toContain("POST /admin/eleves/41/code");
  });

  it("ouvre une famille puis inscrit ses enfants dans une classe de l'association", async () => {
    const appels = fausseApi({
      ...ROUTES,
      "POST /admin/familles": {
        status: 201,
        json: { parent_id: 5, email: "famille@x.test", mot_de_passe_provisoire: "Provisoire-12", cartes: [{ id: 9, prenom: "Basile", niveau: "2nde", identifiant: "Basile1", code: "ABC-123" }] },
      },
      "POST /admin/classes/7/enfants": { json: { ajoutes: ["Basile"], refus: [] } },
    });
    rendre(["association.eleves"]);
    await userEvent.click(await screen.findByRole("tab", { name: "Familles" }));
    await userEvent.type(screen.getByLabelText("Adresse e-mail du responsable"), "famille@x.test");
    await userEvent.type(screen.getByLabelText("Prénom de l'enfant 1"), "Basile");
    await userEvent.selectOptions(screen.getByLabelText("Niveau de l'enfant 1"), "2nde");
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir la famille" }));
    expect(await screen.findByText(/Basile : identifiant Basile1, code ABC-123/)).toBeInTheDocument();
    expect(appels.find((a) => a.cle === "POST /admin/familles").corps).toEqual({
      email: "famille@x.test", enfants: [{ prenom: "Basile", niveau: "2nde" }],
    });
    await userEvent.selectOptions(screen.getByLabelText("Inscrire ces enfants dans la classe"), "7");
    await userEvent.click(screen.getByRole("button", { name: "Inscrire" }));
    expect(await screen.findByText("Inscrits : Basile.")).toBeInTheDocument();
    expect(appels.find((a) => a.cle === "POST /admin/classes/7/enfants").corps).toEqual({ enfant_ids: [9] });
  });

  it("l'administrateur d'association crée un professeur dans son association", async () => {
    const appels = fausseApi({
      ...ROUTES,
      "GET /admin/enseignants": { json: [{ id: 3, nom: "Mme Prof", email: "prof@x.test", actif: true, appartenances: [{ structure: "asso-b", role: "professeur" }] }] },
      "POST /admin/enseignants": { status: 201, json: { enseignant: { id: 4, nom: "M. Nouveau" }, mot_de_passe_provisoire: "Provisoire-34" } },
    });
    rendre(["association.gerer", "association.eleves"]);
    await userEvent.click(await screen.findByRole("tab", { name: "Équipe" }));
    expect(await screen.findByRole("button", { name: "Désactiver Mme Prof" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nom"), "M. Nouveau");
    await userEvent.type(screen.getByLabelText("Adresse e-mail"), "nouveau@x.test");
    await userEvent.click(screen.getByRole("button", { name: "Créer le compte" }));
    expect(await screen.findByText(/Mot de passe provisoire de M. Nouveau : Provisoire-34/)).toBeInTheDocument();
    expect(appels.find((a) => a.cle === "POST /admin/enseignants").corps).toEqual({
      nom: "M. Nouveau", email: "nouveau@x.test", structures: ["asso-b"],
    });
  });

  it("ne propose aucune action sur un membre qui a un autre rôle", async () => {
    fausseApi({
      ...ROUTES,
      "GET /admin/enseignants": { json: [{ id: 6, nom: "Mme Gestion", email: "g@x.test", actif: true, appartenances: [{ structure: "asso-b", role: "professeur" }, { structure: "asso-b", role: "gestionnaire" }] }] },
    });
    rendre(["association.gerer", "association.eleves"]);
    await userEvent.click(await screen.findByRole("tab", { name: "Équipe" }));
    const ligne = (await screen.findByText("Mme Gestion")).closest("tr");
    expect(ligne).toHaveTextContent("Professeur, Gestionnaire");
    expect(within(ligne).queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("responsables d'une structure (#288)", () => {
  it("le super administrateur nomme puis retire un gestionnaire", async () => {
    const membre = { id: 6, nom: "Mme Gestion", appartenances: [{ structure: "asso-b", role: "professeur" }] };
    let nomme = false;
    const appels = fausseApi({
      "GET /admin/structures": { json: [ASSO_B] },
      "GET /admin/enseignants?structure=asso-b": () => ({
        json: [{ ...membre, appartenances: [...membre.appartenances, ...(nomme ? [{ structure: "asso-b", role: "gestionnaire" }] : [])] }],
      }),
      "POST /admin/structures/asso-b/roles": () => {
        nomme = true;
        return { json: { ...membre } };
      },
      "DELETE /admin/structures/asso-b/roles/6/gestionnaire": () => {
        nomme = false;
        return { json: { ...membre } };
      },
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<Structures jeton="j" onExpire={vi.fn()} domaines={[]} />);
    await userEvent.click(await screen.findByRole("button", { name: "Responsables de Association B" }));
    expect(await screen.findByText("Aucun responsable : vous seul gérez cette structure.")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Membre de la structure"), "6");
    await userEvent.click(screen.getByRole("button", { name: "Nommer" }));
    expect(await screen.findByRole("button", { name: "Retirer Mme Gestion (Gestionnaire)" })).toBeInTheDocument();
    expect(appels.find((a) => a.cle === "POST /admin/structures/asso-b/roles").corps).toEqual({ enseignant_id: 6, role: "gestionnaire" });
    await userEvent.click(screen.getByRole("button", { name: "Retirer Mme Gestion (Gestionnaire)" }));
    expect(await screen.findByText("Aucun responsable : vous seul gérez cette structure.")).toBeInTheDocument();
  });
});
