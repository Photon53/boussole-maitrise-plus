import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Classes from "../enseignant/Classes.jsx";
import Questions from "../enseignant/Questions.jsx";
import { fausseApi } from "./setup.js";

const CLASSES = [{ id: 1, code: "2NDE-A-DEMO", niveau: "2nde", parcours: "tronc-commun", nb_eleves: 2 }];
const ELEVES = [
  { id: 1, prenom: "Lina", a_un_code: true, nb_reponses: 5, taux_reussite: 0.6, competences_maitrisees: 1, competences_total: 4 },
  { id: 2, prenom: "Yanis", a_un_code: true, nb_reponses: 0, taux_reussite: null, competences_maitrisees: 0, competences_total: 4 },
];

describe("classes et élèves", () => {
  it("affiche le tableau de bord d'une classe", async () => {
    fausseApi({
      "GET /enseignants/classes": { json: CLASSES },
      "GET /enseignants/classes/1/eleves": { json: ELEVES },
    });
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /2NDE-A-DEMO/ }));
    const lina = (await screen.findByText("Lina")).closest("tr");
    expect(within(lina).getByText("60 %")).toBeInTheDocument();
    expect(within(lina).getByText("1 / 4")).toBeInTheDocument();
    expect(within(screen.getByText("Yanis").closest("tr")).getByText("—")).toBeInTheDocument();
  });

  it("demande confirmation avant l'effacement RGPD", async () => {
    const appels = fausseApi({
      "GET /enseignants/classes": { json: CLASSES },
      "GET /enseignants/classes/1/eleves": { json: ELEVES },
      "DELETE /enseignants/eleves/1": { status: 204 },
    });
    const confirmer = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /2NDE-A-DEMO/ }));
    const bouton = await screen.findByRole("button", { name: "Supprimer Lina" });

    await userEvent.click(bouton);
    expect(appels.some((a) => a.cle.startsWith("DELETE"))).toBe(false);

    await userEvent.click(bouton);
    expect(confirmer).toHaveBeenCalledTimes(2);
    expect(confirmer.mock.calls[0][0]).toContain("irréversible");
    expect(await screen.findByRole("status")).toHaveTextContent("Lina a été supprimé·e");
    expect(appels.some((a) => a.cle === "DELETE /enseignants/eleves/1")).toBe(true);
  });

  it("supprime une classe entière après confirmation", async () => {
    let classes = CLASSES;
    const appels = fausseApi({
      "GET /enseignants/classes": () => ({ json: classes }),
      "GET /enseignants/classes/1/eleves": { json: ELEVES },
      "DELETE /enseignants/classes/1": () => {
        classes = [];
        return { status: 204 };
      },
    });
    const confirmer = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /2NDE-A-DEMO/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Supprimer la classe/ }));
    expect(confirmer.mock.calls[0][0]).toContain("2 élève(s)");
    expect(await screen.findByRole("status")).toHaveTextContent("La classe 2NDE-A-DEMO a été supprimée");
    expect(appels.some((a) => a.cle === "DELETE /enseignants/classes/1")).toBe(true);
    expect(screen.queryByText("Lina")).not.toBeInTheDocument();
  });

  it("exporte les données d'un élève en JSON", async () => {
    fausseApi({
      "GET /enseignants/classes": { json: CLASSES },
      "GET /enseignants/classes/1/eleves": { json: ELEVES },
      "GET /enseignants/eleves/1/export": { json: { eleve: { prenom: "Lina", classe: "2NDE-A-DEMO" }, seances: [] } },
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /2NDE-A-DEMO/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Exporter les données de Lina" }));
    await vi.waitFor(() => expect(clic).toHaveBeenCalled());
    expect(clic.mock.contexts[0].download).toBe("pkp-2NDE-A-DEMO-Lina.json");
  });

  it("crée une classe et affiche son code", async () => {
    let classes = [];
    fausseApi({
      "GET /enseignants/classes": () => ({ json: classes }),
      "POST /enseignants/classes": (corps) => {
        classes = [{ id: 9, code: "1RE-7KQ4M", niveau: corps.niveau, nb_eleves: 0 }];
        return { status: 201, json: classes[0] };
      },
      "GET /enseignants/classes/9/eleves": { json: [] },
    });
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await userEvent.selectOptions(await screen.findByLabelText("Niveau de la nouvelle classe"), "1re");
    await userEvent.click(screen.getByRole("button", { name: "Créer une classe" }));
    expect(await screen.findByRole("status")).toHaveTextContent("1RE-7KQ4M");
    expect(await screen.findByText("Aucun élève inscrit pour l'instant.")).toBeInTheDocument();
  });
});

describe("spécialité des classes", () => {
  it("propose les parcours du niveau choisi, et les envoie à la création", async () => {
    const appels = fausseApi({
      "GET /enseignants/classes": { json: CLASSES },
      "POST /enseignants/classes": (corps) => ({ status: 201, json: { id: 9, code: "TLE-ABCDE", ...corps, nb_eleves: 0 } }),
      "GET /enseignants/classes/9/eleves": { json: [] },
    });
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    expect(await screen.findByText(/Seconde · Tronc commun · 2 élèves/)).toBeInTheDocument();
    // Seconde : tronc commun, voie professionnelle (ticket #25), mise à niveau ou excellence ;
    // la voie technologique n'existe qu'en 1re et Tle.
    const options = [...screen.getByLabelText("Parcours de la nouvelle classe").options].map((o) => o.value);
    expect(options).toEqual(["tronc-commun", "professionnel", "mise-a-niveau", "excellence"]);
    await userEvent.selectOptions(screen.getByLabelText("Niveau de la nouvelle classe"), "Tle");
    await userEvent.selectOptions(screen.getByLabelText("Parcours de la nouvelle classe"), "expertes");
    await userEvent.click(screen.getByRole("button", { name: "Créer une classe" }));
    expect(appels.find((a) => a.cle === "POST /enseignants/classes").corps).toEqual({ niveau: "Tle", parcours: "expertes" });
  });
});

describe("codes personnels des élèves", () => {
  it("ajoute à la classe des élèves créés par l'administrateur avec leur famille", async () => {
    let eleves = ELEVES;
    const appels = fausseApi({
      "GET /enseignants/classes": { json: CLASSES },
      "GET /enseignants/classes/1/eleves": () => ({ json: eleves }),
      "GET /enseignants/classes/1/enfants?q=no": {
        json: [
          { id: 5, nom: "Noé Martin", niveau: "2nde", identifiant: "noe-k7m4", deja_inscrit: false },
          { id: 6, nom: "Noé Durand", niveau: "2nde", identifiant: "noe-p2q3", deja_inscrit: true },
        ],
      },
      "POST /enseignants/classes/1/enfants": () => {
        eleves = [...ELEVES, { ...ELEVES[1], id: 3, prenom: "Noé" }];
        return { json: { ajoutes: ["Noé Martin"], refus: [] } };
      },
    });
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /2NDE-A-DEMO/ }));
    await userEvent.type(await screen.findByLabelText("Ajouter des élèves"), "no");
    expect(await screen.findByText("Déjà inscrit")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Choisir" }));
    await userEvent.click(screen.getByRole("button", { name: "Ajouter l'élève" }));
    expect(appels.find((a) => a.cle === "POST /enseignants/classes/1/enfants").corps).toEqual({ enfant_ids: [5] });
    expect(await screen.findByText("Ajouté(s) : Noé Martin.")).toBeInTheDocument();
    expect(await screen.findByText("Noé")).toBeInTheDocument();
  });

  it("nouveau code après confirmation, et codes manquants pour les élèves d'avant", async () => {
    let eleves = [ELEVES[0], { ...ELEVES[1], a_un_code: false }];
    const appels = fausseApi({
      "GET /enseignants/classes": { json: CLASSES },
      "GET /enseignants/classes/1/eleves": () => ({ json: eleves }),
      "POST /enseignants/eleves/1/code": { json: { id: 1, prenom: "Lina", code: "NEW234" } },
      "POST /enseignants/classes/1/codes-manquants": () => {
        eleves = ELEVES;
        return { json: [{ id: 2, prenom: "Yanis", code: "YAN234" }] };
      },
    });
    const confirmer = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Classes jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: /2NDE-A-DEMO/ }));
    expect(await screen.findByText("sans code")).toBeInTheDocument();

    const bouton = screen.getByRole("button", { name: "Nouveau code pour Lina" });
    await userEvent.click(bouton);
    expect(appels.some((a) => a.cle === "POST /enseignants/eleves/1/code")).toBe(false);
    await userEvent.click(bouton);
    expect(confirmer.mock.calls[1][0]).toContain("L'ancien code ne fonctionnera plus");
    expect(await screen.findByText("NEW234")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Générer les codes manquants" }));
    expect(await screen.findByText("YAN234")).toBeInTheDocument();
    expect(screen.queryByText("sans code")).not.toBeInTheDocument();
  });
});

describe("banque de questions", () => {
  const question = (id) => ({
    id, competence_id: 3, enonce: `Développer $(x+${id})^2$.`, type: "expression", solution: `solution-${id}`, difficulte: 2,
    archivee: false, statut_validation: "validee", adaptation: "originale", source: "PKP Math",
  });

  it("est en lecture seule pour le professeur", async () => {
    fausseApi({
      "GET /enseignants/competences?matiere=maths": { json: [{ id: 3, code: "2NDE-DEV", libelle: "Développer", chapitre: "Calcul littéral", niveau: "2nde" }] },
      "GET /enseignants/banque?matiere=maths&archivees=false&page=1": {
        json: { total: 1, page: 1, taille: 50, elements: [{ ...question(1), solution: "x^2+2x+1" }] },
      },
    });
    render(<Questions jeton="j" onExpire={vi.fn()} />);
    expect(await screen.findByText("x^2+2x+1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ajouter" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Archiver" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
  });

  it("se lit page par page, en maths seulement (#329)", async () => {
    const appels = fausseApi({
      "GET /enseignants/competences?matiere=maths": { json: [] },
      "GET /enseignants/banque?matiere=maths&archivees=false&page=1": { json: { total: 120, page: 1, taille: 50, elements: [question(1)] } },
      "GET /enseignants/banque?matiere=maths&archivees=false&page=2": { json: { total: 120, page: 2, taille: 50, elements: [question(51)] } },
    });
    render(<Questions jeton="j" onExpire={vi.fn()} />);
    expect(await screen.findByText("solution-1")).toBeInTheDocument();
    expect(screen.getByText("120 questions")).toBeInTheDocument();
    const pagination = screen.getByRole("navigation", { name: "Pagination" });
    await userEvent.click(within(pagination).getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText("solution-51")).toBeInTheDocument();
    expect(screen.queryByText("solution-1")).not.toBeInTheDocument();
    expect(appels.every((a) => !a.cle.startsWith("GET /enseignants/questions"))).toBe(true);
  });
});
