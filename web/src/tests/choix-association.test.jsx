// Issue #303 — Choisir l'association à la création d'une classe ou d'un groupe (Claude)
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { NouveauGroupe } from "../admin/AnglaisAdmin.jsx";
import GroupesAnglais from "../anglais/GroupesAnglais.jsx";
import Classes from "../enseignant/Classes.jsx";
import { associationsDuProfesseur, domaineDe } from "../ui/ChoixAssociation.jsx";
import { fausseApi } from "./setup.js";

const niveaux = (domaine, liste) => liste.map((niveau) => ({ domaine, niveau }));
const PRINCIPALE = { code: "principale", nom: "Association principale", offre: niveaux("maths-lycee", ["2nde", "1re", "Tle"]) };
const COLLEGE = {
  code: "college-x", nom: "Collège X",
  offre: [...niveaux("maths-college", ["6e", "5e"]), ...niveaux("maths-lycee", ["2nde"]), ...niveaux("anglais-college", ["4e"])],
};
const creerClasse = () => screen.getByRole("button", { name: "Créer une classe" });

describe("choix de l'association (#303)", () => {
  it("calcule le domaine comme l'API", () => {
    expect(domaineDe("maths", "5e")).toBe("maths-college");
    expect(domaineDe("francais", "1re")).toBe("francais-lycee");
    expect(domaineDe("anglais", "Tle")).toBe("anglais-lycee");
  });

  it("professeur de deux associations : ne propose que celles du niveau, et envoie le choix", async () => {
    const appels = fausseApi({
      "GET /enseignants/classes": { json: [] },
      "GET /enseignants/associations": { json: [PRINCIPALE, COLLEGE] },
      "POST /enseignants/classes": (corps) => ({ status: 201, json: { id: 9, code: "2NDE-ABCDE", ...corps, nb_eleves: 0 } }),
      "GET /enseignants/classes/9/eleves": { json: [] },
    });
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    // Seconde : proposée par les deux associations, il faut choisir.
    const choix = await screen.findByLabelText("Association");
    expect([...choix.options].map((o) => o.textContent)).toEqual(["Choisir…", "Association principale", "Collège X"]);
    expect(creerClasse()).toBeDisabled();
    await userEvent.selectOptions(choix, "college-x");
    await userEvent.click(creerClasse());
    expect(await screen.findByRole("status")).toHaveTextContent("2NDE-ABCDE");
    expect(appels.find((a) => a.cle === "POST /enseignants/classes").corps).toMatchObject({ niveau: "2nde", structure: "college-x" });
  });

  it("une seule association possible : prise d'office ; aucune : explication et création bloquée", async () => {
    const appels = fausseApi({
      "GET /enseignants/classes": { json: [] },
      "GET /enseignants/associations": { json: [PRINCIPALE, COLLEGE] },
      "POST /enseignants/classes": (corps) => ({ status: 201, json: { id: 9, code: "5E-ABCDE", ...corps, nb_eleves: 0 } }),
      "GET /enseignants/classes/9/eleves": { json: [] },
    });
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await screen.findByLabelText("Association");
    await userEvent.selectOptions(screen.getByLabelText("Niveau de la nouvelle classe"), "4e");
    expect(screen.getByRole("alert")).toHaveTextContent("Aucune association ne propose Maths collège en 4e");
    expect(creerClasse()).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("Niveau de la nouvelle classe"), "5e");
    expect(screen.queryByLabelText("Association")).not.toBeInTheDocument();
    expect(screen.getByText("Collège X")).toBeInTheDocument(); // association prise d'office, affichée
    await userEvent.click(creerClasse());
    await screen.findByRole("status");
    expect(appels.find((a) => a.cle === "POST /enseignants/classes").corps.structure).toBe("college-x");
  });

  it("professeur d'une seule association : rien à choisir, rien d'affiché", async () => {
    const appels = fausseApi({
      "GET /enseignants/classes": { json: [] },
      "GET /enseignants/associations": { json: [PRINCIPALE] },
      "POST /enseignants/classes": (corps) => ({ status: 201, json: { id: 9, code: "2NDE-ABCDE", ...corps, nb_eleves: 0 } }),
      "GET /enseignants/classes/9/eleves": { json: [] },
    });
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await vi.waitFor(() => expect(creerClasse()).toBeEnabled());
    expect(screen.queryByLabelText("Association")).not.toBeInTheDocument();
    expect(screen.queryByText("Association principale")).not.toBeInTheDocument();
    await userEvent.click(creerClasse());
    await screen.findByRole("status");
    expect(appels.find((a) => a.cle === "POST /enseignants/classes").corps.structure).toBe("principale");
  });

  it("groupe d'anglais du professeur : association de l'offre d'anglais", async () => {
    const appels = fausseApi({
      "GET /anglais/groupes": { json: [] },
      "GET /enseignants/associations": { json: [PRINCIPALE, COLLEGE] },
      "POST /anglais/groupes": (corps) => ({ status: 201, json: { id: 3, nb_eleves: 0, ...corps } }),
      "GET /anglais/groupes/3/eleves": { json: [] },
    });
    render(<GroupesAnglais jeton="j" onExpire={vi.fn()} />);
    await userEvent.type(await screen.findByLabelText("Nom du nouveau groupe"), "4e B");
    await vi.waitFor(() => expect(screen.getByText("Collège X")).toBeInTheDocument()); // seule à proposer l'anglais en 4e
    await userEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    await vi.waitFor(() => expect(appels.some((a) => a.cle === "POST /anglais/groupes")).toBe(true));
    expect(appels.find((a) => a.cle === "POST /anglais/groupes").corps).toEqual({ nom: "4e B", niveau: "4e", structure: "college-x" });
  });

  it("administration : associations actives du professeur choisi", async () => {
    const structures = [{ ...PRINCIPALE, active: true }, { ...COLLEGE, active: true }, { ...COLLEGE, code: "fermee", nom: "Fermée", active: false }];
    const prof = { id: 4, nom: "Mme Anglais", email: "a@x.test", appartenances: [
      { structure: "principale", role: "professeur" }, { structure: "college-x", role: "professeur" }, { structure: "fermee", role: "professeur" },
    ] };
    expect(associationsDuProfesseur(structures, prof).map((s) => s.code)).toEqual(["principale", "college-x"]);
    expect(associationsDuProfesseur(structures, { ...prof, appartenances: [{ structure: "college-x", role: "gestionnaire" }] })).toEqual([]);

    const appels = fausseApi({
      "GET /admin/structures": { json: structures },
      "POST /admin/anglais/groupes": (corps) => ({ status: 201, json: { id: 5, ...corps } }),
    });
    const onCree = vi.fn();
    render(<NouveauGroupe profs={[prof]} appeler={(chemin, o = {}) => import("../api.js").then(({ api }) => api(chemin, { ...o, jeton: "j" }))} onFermer={vi.fn()} onCree={onCree} />);
    await userEvent.type(screen.getByLabelText("Nom du groupe"), "4e C");
    const dialogue = screen.getByRole("dialog");
    await vi.waitFor(() => expect(within(dialogue).getByText("Collège X")).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText("Niveau"), "6e");
    expect(within(dialogue).getByRole("alert")).toHaveTextContent("ajoutez-le dans « Associations et établissements »");
    expect(screen.getByRole("button", { name: "Créer le groupe" })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("Niveau"), "4e");
    await userEvent.click(screen.getByRole("button", { name: "Créer le groupe" }));
    await vi.waitFor(() => expect(onCree).toHaveBeenCalled());
    expect(appels.find((a) => a.cle === "POST /admin/anglais/groupes").corps).toEqual({ nom: "4e C", niveau: "4e", enseignant_id: 4, structure: "college-x" });
  });
});
