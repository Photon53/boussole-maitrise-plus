// Issue #294 — Écran de création et de gestion des structures (Claude)
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { pagesPermises } from "../admin/EspaceAdmin.jsx";
import Structures, { codeDepuisNom } from "../admin/Structures.jsx";
import { fausseApi } from "./setup.js";

const DOMAINES = [
  { code: "maths-college", matiere: "maths", libelle: "Maths collège", niveaux: ["6e", "5e", "4e", "3e"], actif: false },
  { code: "maths-lycee", matiere: "maths", libelle: "Maths lycée", niveaux: ["2nde", "1re", "Tle"], actif: true },
  { code: "anglais-college", matiere: "anglais", libelle: "Anglais collège", niveaux: ["6e", "5e", "4e", "3e"], actif: true },
  // Une matière ajoutée plus tard : elle se propose sans changement de code (#296).
  { code: "physique-lycee", matiere: "physique", libelle: "Physique lycée", niveaux: ["2nde"], actif: false },
];
const tout = (code) => DOMAINES.find((d) => d.code === code).niveaux.map((niveau) => ({ domaine: code, niveau, nb: 0 }));
const PRINCIPALE = {
  code: "principale", nom: "Association principale", active: true, nb_membres: 4, nb_classes: 3, nb_groupes_anglais: 1,
  offre: [...tout("maths-lycee").map((o) => (o.niveau === "2nde" ? { ...o, nb: 3 } : o)), ...tout("anglais-college")],
};
const COLLEGE = {
  code: "college-jean-moulin", nom: "Collège Jean-Moulin", active: true, nb_membres: 0, nb_classes: 0, nb_groupes_anglais: 0,
  offre: [{ domaine: "maths-college", niveau: "6e", nb: 0 }, { domaine: "anglais-college", niveau: "4e", nb: 1 }],
};
const rendre = () => render(<Structures jeton="j" onExpire={vi.fn()} domaines={DOMAINES} />);
const nom = () => screen.getByRole("textbox", { name: "Nom" });

describe("structures (#294) : matières et niveaux (#296)", () => {
  it("propose un code technique à partir du nom", () => {
    expect(codeDepuisNom("Collège Jean-Moulin")).toBe("college-jean-moulin");
    expect(codeDepuisNom("  Lycée d'Été  ")).toBe("lycee-d-ete");
    expect(codeDepuisNom("x".repeat(40))).toHaveLength(30);
  });

  it("résume l'offre par matière, avec ses classes, et le total des classes et groupes", async () => {
    fausseApi({ "GET /admin/structures": { json: [PRINCIPALE] } });
    rendre();
    const ligne = (await screen.findByText("Association principale")).closest("tr");
    expect(ligne).toHaveTextContent("Maths lycée : tous les niveaux (3 classes)");
    expect(ligne).toHaveTextContent("Anglais collège : tous les niveaux");
    expect(within(ligne).getAllByRole("cell")[3]).toHaveTextContent("4");
  });

  it("crée une structure avec ses matières et ses niveaux, y compris une matière nouvelle", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [PRINCIPALE] },
      "POST /admin/structures": { status: 201, json: COLLEGE },
    });
    rendre();
    await screen.findByText("Association principale");
    await userEvent.type(nom(), "Collège Jean-Moulin");
    expect(screen.getByLabelText("Code")).toHaveValue("college-jean-moulin");
    const creer = screen.getByRole("button", { name: "Créer la structure" });
    expect(creer).toBeDisabled(); // aucune matière cochée
    await userEvent.click(screen.getByLabelText("Maths collège : tous les niveaux"));
    await userEvent.click(screen.getByLabelText("Maths collège 3e")); // on retire la 3e
    await userEvent.click(screen.getByLabelText("Anglais collège 4e"));
    await userEvent.click(screen.getByLabelText("Physique lycée 2nde"));
    expect(screen.getByLabelText("Maths collège : tous les niveaux")).not.toBeChecked();
    await userEvent.click(creer);
    expect(await screen.findByRole("status")).toHaveTextContent("« Collège Jean-Moulin » est créée (code college-jean-moulin).");
    const corps = appels.find((a) => a.cle === "POST /admin/structures").corps;
    expect(corps.code).toBe("college-jean-moulin");
    expect(new Set(corps.offre.map((o) => `${o.domaine} ${o.niveau}`))).toEqual(
      new Set(["maths-college 6e", "maths-college 5e", "maths-college 4e", "anglais-college 4e", "physique-lycee 2nde"]),
    );
    expect(nom()).toHaveValue("");
    expect(screen.getByLabelText("Anglais collège 4e")).not.toBeChecked();
  });

  it("affiche le refus d'un code déjà pris", async () => {
    fausseApi({
      "GET /admin/structures": { json: [PRINCIPALE] },
      "POST /admin/structures": { status: 409, json: { detail: "Une association a déjà le code principale." } },
    });
    rendre();
    await screen.findByText("Association principale");
    await userEvent.type(nom(), "Autre");
    const code = screen.getByLabelText("Code");
    await userEvent.clear(code);
    await userEvent.type(code, "principale");
    await userEvent.type(nom(), " nom");
    expect(code).toHaveValue("principale"); // le code saisi à la main n'est plus recalculé
    await userEvent.click(screen.getByLabelText("Maths lycée 2nde"));
    await userEvent.click(screen.getByRole("button", { name: "Créer la structure" }));
    expect(await screen.findByText("Une association a déjà le code principale.")).toBeInTheDocument();
  });

  it("modifie les matières et niveaux sans pouvoir décocher un niveau occupé", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [COLLEGE] },
      "PATCH /admin/structures/college-jean-moulin": (corps) => ({ json: { ...COLLEGE, offre: corps.offre.map((o) => ({ ...o, nb: 0 })) } }),
    });
    rendre();
    const ligne = (await screen.findByText("Collège Jean-Moulin")).closest("tr");
    await userEvent.click(within(ligne).getByRole("button", { name: "Matières et niveaux de Collège Jean-Moulin" }));
    const grille = screen.getByRole("group", { name: "Matières et niveaux de Collège Jean-Moulin" });
    expect(within(grille).getByLabelText("Anglais collège 4e")).toBeDisabled(); // un groupe actif y est rattaché
    await userEvent.click(within(grille).getByLabelText("Maths collège 5e"));
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Matières et niveaux de « Collège Jean-Moulin » enregistrés.");
    expect(new Set(appels.find((a) => a.cle.startsWith("PATCH")).corps.offre.map((o) => `${o.domaine} ${o.niveau}`))).toEqual(
      new Set(["maths-college 6e", "maths-college 5e", "anglais-college 4e"]),
    );
    expect(screen.queryByRole("button", { name: "Enregistrer" })).not.toBeInTheDocument();
  });

  it("désactive après confirmation, puis réactive, et renomme", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [COLLEGE] },
      "PATCH /admin/structures/college-jean-moulin": (corps) => ({ json: { ...COLLEGE, ...corps } }),
    });
    const confirmer = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    rendre();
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
  });

  it("se range dans « Comptes », après « Élèves et classes », pour le seul super administrateur", () => {
    const comptes = pagesPermises(null).filter((p) => p.groupe === "Comptes").map((p) => p.libelle);
    expect(comptes).toEqual(["Équipe", "Familles", "Élèves et classes", "Associations et établissements"]);
    const vers = (permissions) => pagesPermises(permissions).map((p) => p.vers);
    expect(vers(["configuration"])).toContain("/admin/structures");
    expect(vers(["association.gerer", "association.eleves", "comptes.gerer"])).not.toContain("/admin/structures");
  });
});

// Issue #313 — Nommer un administrateur d'association ou un gestionnaire depuis l'écran (Claude)
describe("équipe et rôles d'une structure (#313)", () => {
  const membre = (id, nom, roles, extra = {}) => ({
    id, nom, email: `${id}@x.test`, role: "enseignant", actif: true,
    appartenances: roles.map((role) => ({ structure: "college-jean-moulin", role })), ...extra,
  });
  const EQUIPE = [
    membre(1, "Mme Admin", ["professeur"], { role: "admin" }),
    membre(2, "M. Prof", ["professeur"]),
    membre(3, "Mme Gest", ["professeur", "gestionnaire"]),
    membre(4, "M. Parti", ["professeur"], { actif: false }),
  ];
  const ouvrir = async () => {
    const ligne = (await screen.findByText("Collège Jean-Moulin")).closest("tr");
    await userEvent.click(within(ligne).getByRole("button", { name: "Équipe et rôles de Collège Jean-Moulin" }));
    return screen.findByRole("group", { name: "Équipe et rôles de Collège Jean-Moulin" });
  };

  it("nomme un administrateur d'association, retire un gestionnaire après confirmation", async () => {
    const appels = fausseApi({
      "GET /admin/structures": { json: [COLLEGE] },
      "GET /admin/enseignants?structure=college-jean-moulin": { json: EQUIPE },
      "POST /admin/structures/college-jean-moulin/roles": (corps) => ({ json: { ...EQUIPE[1], appartenances: [...EQUIPE[1].appartenances, { structure: "college-jean-moulin", role: corps.role }] } }),
      "DELETE /admin/structures/college-jean-moulin/roles/3/gestionnaire": { json: membre(3, "Mme Gest", ["professeur"]) },
    });
    const confirmer = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    rendre();
    const panneau = await ouvrir();
    expect(within(panneau).getByText("Super administrateur : tous les droits")).toBeInTheDocument();
    expect(within(panneau).queryByLabelText("Mme Admin : Gestionnaire")).not.toBeInTheDocument();
    expect(within(panneau).getByLabelText("M. Parti : Gestionnaire")).toBeDisabled(); // compte désactivé

    await userEvent.click(within(panneau).getByLabelText("M. Prof : Administrateur d'association"));
    expect(await screen.findByRole("status")).toHaveTextContent("M. Prof est maintenant administrateur d'association de « Collège Jean-Moulin ».");
    expect(within(panneau).getByLabelText("M. Prof : Administrateur d'association")).toBeChecked();
    expect(appels.find((a) => a.cle.startsWith("POST")).corps).toEqual({ enseignant_id: 2, role: "admin" });

    const gest = within(panneau).getByLabelText("Mme Gest : Gestionnaire");
    expect(gest).toBeChecked();
    await userEvent.click(gest);
    expect(appels.some((a) => a.cle.startsWith("DELETE"))).toBe(false); // confirmation refusée
    await userEvent.click(gest);
    expect(await screen.findByRole("status")).toHaveTextContent("Mme Gest n'est plus gestionnaire de « Collège Jean-Moulin ».");
    expect(gest).not.toBeChecked();
    expect(confirmer).toHaveBeenCalledTimes(2);
  });

  it("affiche le refus de l'API", async () => {
    fausseApi({
      "GET /admin/structures": { json: [COLLEGE] },
      "GET /admin/enseignants?structure=college-jean-moulin": { json: [EQUIPE[1]] },
      "POST /admin/structures/college-jean-moulin/roles": { status: 422, json: { detail: "M. Prof n'est pas membre de l'association « Collège Jean-Moulin » : rattachez-le d'abord." } },
    });
    rendre();
    const panneau = await ouvrir();
    await userEvent.click(within(panneau).getByLabelText("M. Prof : Gestionnaire"));
    expect(await screen.findByText(/n'est pas membre de l'association/)).toBeInTheDocument();
    expect(within(panneau).getByLabelText("M. Prof : Gestionnaire")).not.toBeChecked();
  });

  it("structure sans membre : renvoie vers « Équipe »", async () => {
    fausseApi({
      "GET /admin/structures": { json: [COLLEGE] },
      "GET /admin/enseignants?structure=college-jean-moulin": { json: [] },
    });
    rendre();
    const panneau = await ouvrir();
    expect(within(panneau).getByText(/Personne n'est encore rattaché/)).toBeInTheDocument();
  });
});
