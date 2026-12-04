import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import EspaceEleve, { lireCarte } from "../eleve/EspaceEleve.jsx";
import Exercice, { decouperQcm } from "../eleve/Exercice.jsx";
import { entreeNav, fausseApi } from "./setup.js";

const QUESTION = { id: 7, enonce: "Développer (x + 3)².", type: "expression", difficulte: 2 };

describe("decouperQcm", () => {
  it("sépare l'intitulé des options", () => {
    expect(decouperQcm("Quel est le signe de (−3)⁷ ? A) positif  B) négatif")).toEqual({
      intitule: "Quel est le signe de (−3)⁷ ?",
      options: [
        { lettre: "A", texte: "positif" },
        { lettre: "B", texte: "négatif" },
      ],
    });
  });

  it("laisse l'énoncé intact sans options", () => {
    expect(decouperQcm("Calculer f(2).").options).toBeNull();
  });
});

describe("connexion élève", () => {
  it("affiche un message clair si un des trois éléments est faux, et efface le code personnel", async () => {
    fausseApi({
      "POST /eleves/connexion": { status: 401, json: { detail: "Prénom, code classe ou code personnel incorrect." } },
    });
    render(<EspaceEleve />);
    await userEvent.click(screen.getByRole("button", { name: /Je n'ai pas de carte/ }));
    await userEvent.type(screen.getByLabelText("Prénom"), "Lina");
    await userEvent.type(screen.getByLabelText("Code classe"), "nope");
    await userEvent.type(screen.getByLabelText("Code personnel"), "faux12");
    await userEvent.click(screen.getByRole("button", { name: "Commencer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Prénom, code classe ou code personnel incorrect");
    expect(screen.getByLabelText("Code personnel")).toHaveValue("");
  });

  it("exige le code personnel, masqué à la saisie", async () => {
    render(<EspaceEleve />);
    await userEvent.click(screen.getByRole("button", { name: /Je n'ai pas de carte/ }));
    await userEvent.type(screen.getByLabelText("Prénom"), "Lina");
    await userEvent.type(screen.getByLabelText("Code classe"), "2NDE-A-DEMO");
    expect(screen.getByRole("button", { name: "Commencer" })).toBeDisabled();
    expect(screen.getByLabelText("Code personnel")).toHaveAttribute("type", "password");
  });

  it("met les codes en majuscules et ouvre l'espace élève", async () => {
    const appels = fausseApi({
      "POST /eleves/connexion": {
        json: { jeton: "j", eleve: { id: 1, prenom: "Lina", code_classe: "2NDE-A-DEMO", niveau: "2nde" } },
      },
    });
    render(<EspaceEleve />);
    await userEvent.click(screen.getByRole("button", { name: /Je n'ai pas de carte/ }));
    await userEvent.type(screen.getByLabelText("Prénom"), "lina");
    await userEvent.type(screen.getByLabelText("Code classe"), "2nde-a-demo");
    await userEvent.type(screen.getByLabelText("Code personnel"), "pkp222");
    await userEvent.click(screen.getByRole("button", { name: "Commencer" }));
    expect(appels[0].corps).toEqual({ prenom: "lina", code_classe: "2NDE-A-DEMO", code_personnel: "PKP222" });
    expect(await screen.findByText("Lina")).toBeInTheDocument();
    expect(entreeNav("Accueil")).toHaveAttribute("aria-current", "page"); // #306 : l'accueil de séance d'abord
  });
});

describe("connexion par carte (identifiant + code)", () => {
  const REPONSE = { json: { type: "eleve", jeton: "j", eleve: { id: 1, prenom: "Lina", code_classe: "2NDE-A-DEMO", niveau: "2nde" } } };

  it("se connecte avec l'identifiant et le code, sans prénom ni code classe", async () => {
    const appels = fausseApi({ "POST /enfants/connexion": REPONSE });
    render(<EspaceEleve />);
    await userEvent.type(screen.getByLabelText("Identifiant"), "Lina-Demo");
    await userEvent.type(screen.getByLabelText("Code personnel"), "pkp222");
    await userEvent.click(screen.getByRole("button", { name: "Commencer" }));
    expect(appels[0].corps).toEqual({ identifiant: "lina-demo", code_personnel: "PKP222", rester_connecte: false });
    expect(await screen.findByText("Lina")).toBeInTheDocument();
    expect(sessionStorage.getItem("pkp.eleve")).not.toBeNull();
    expect(localStorage.getItem("pkp.eleve")).toBeNull();
  });

  it("« rester connecté » garde la session après fermeture du navigateur", async () => {
    const appels = fausseApi({ "POST /enfants/connexion": REPONSE });
    render(<EspaceEleve />);
    await userEvent.type(screen.getByLabelText("Identifiant"), "lina-demo");
    await userEvent.type(screen.getByLabelText("Code personnel"), "PKP222");
    await userEvent.click(screen.getByRole("checkbox", { name: /Rester connecté/ }));
    await userEvent.click(screen.getByRole("button", { name: "Commencer" }));
    expect(appels[0].corps.rester_connecte).toBe(true);
    await screen.findByText("Lina");
    expect(localStorage.getItem("pkp.eleve")).not.toBeNull();
    localStorage.clear();
  });

  it("se connecte directement depuis le QR code et efface le code de l'adresse", async () => {
    window.history.replaceState(null, "", "/eleve#carte=lina-demo.PKP222");
    const appels = fausseApi({ "POST /enfants/connexion": REPONSE });
    render(<EspaceEleve />);
    expect(await screen.findByText("Lina")).toBeInTheDocument();
    expect(appels[0].corps).toEqual({ identifiant: "lina-demo", code_personnel: "PKP222", rester_connecte: true });
    expect(window.location.hash).toBe("");
    localStorage.clear();
  });

  it("la carte scannée passe avant la session d'un autre élève sur le même appareil", async () => {
    sessionStorage.setItem("pkp.eleve", JSON.stringify({ jeton: "ancien", eleve: { ...REPONSE.json.eleve, prenom: "Yanis" } }));
    window.history.replaceState(null, "", "/eleve#carte=lina-demo.PKP222");
    const appels = fausseApi({ "POST /enfants/connexion": REPONSE });
    render(<EspaceEleve />);
    expect(await screen.findByText("Lina")).toBeInTheDocument();
    expect(screen.queryByText("Yanis")).not.toBeInTheDocument();
    expect(appels[0].cle).toBe("POST /enfants/connexion");
    localStorage.clear();
  });
});

describe("enfant d'une famille : une carte, puis la matière", () => {
  const ESPACE = {
    id: 7, prenom: "Inès", niveau: "2nde", identifiant: "ines-k7m4",
    matieres: [
      { code: "maths", libelle: "Boussole Maths", disponible: true },
      { code: "anglais", libelle: "Boussole Anglais", disponible: true },
      { code: "francais", libelle: "Boussole Français", disponible: false },
    ],
    maths: [
      { eleve_id: 11, code_classe: "2NDE-TC-AAAAA", niveau: "2nde", parcours: "tronc-commun", libelle_parcours: "Tronc commun", enseignant: "M. Prof" },
      { eleve_id: 12, code_classe: "2NDE-EXC-BBBBB", niveau: "2nde", parcours: "excellence", libelle_parcours: "Excellence et olympiades", enseignant: "M. Prof" },
    ],
    anglais: [],
  };

  it("choisit Boussole Maths puis un parcours ; le français est annoncé", async () => {
    const appels = fausseApi({
      "POST /enfants/connexion": { json: { type: "enfant", jeton: "je", enfant: ESPACE } },
      "GET /enfants/moi": { json: ESPACE },
      "GET /pkp-math/catalogue": { json: [] },
      "POST /enfants/moi/maths/12": {
        json: { jeton: "jm", eleve: { id: 12, prenom: "Inès Martin", code_classe: "2NDE-EXC-BBBBB", niveau: "2nde", parcours: "excellence" } },
      },
      "GET /eleves/moi/parcours": { json: [] },
    });
    render(<EspaceEleve />);
    await userEvent.type(screen.getByLabelText("Identifiant"), "ines-k7m4");
    await userEvent.type(screen.getByLabelText("Code personnel"), "ABC234");
    await userEvent.click(screen.getByRole("button", { name: "Commencer" }));
    expect(await screen.findByText("Que veux-tu travailler ?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Boussole Français/ })).toBeDisabled();
    expect(screen.getByText("Bientôt disponible")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Boussole Maths/ }));
    const boutons = await screen.findAllByRole("button", { name: "S'entraîner" });
    expect(boutons).toHaveLength(2);
    await userEvent.click(boutons[1]);
    expect(await screen.findByRole("button", { name: "← Mes matières" })).toBeInTheDocument();
    expect(appels.some((a) => a.cle === "POST /enfants/moi/maths/12")).toBe(true);
    await userEvent.click(entreeNav("Plus")); // #306 : pages secondaires sous « Plus »
    expect(screen.getByRole("button", { name: /Fiches et PDF/ })).toBeInTheDocument();
  });
});

describe("séance d'exercices", () => {
  it("déroule question → réponse fausse → solution → question suivante", async () => {
    let servie = 0;
    const appels = fausseApi({
      "POST /seances": { status: 201, json: { id: 3, debut: "", fin: null } },
      "GET /seances/3/question": () => ({ json: { ...QUESTION, id: QUESTION.id + servie++ } }),
      "POST /seances/3/reponses": { json: { correcte: false, solution: "x^2 + 6x + 9", maitrise: 0.31, maitrisee: false } },
    });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    expect(await screen.findByText("Développer (x + 3)².")).toBeInTheDocument();
    expect(screen.getByLabelText("Ta réponse")).toHaveFocus();

    await userEvent.type(screen.getByLabelText("Ta réponse"), "x²+9{Enter}");
    expect(appels.at(-1).corps).toEqual({ question_id: 7, reponse_donnee: "x²+9" });
    expect(await screen.findByText("Pas tout à fait.")).toBeInTheDocument();
    expect(screen.getByText("x^2 + 6x + 9")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "31");

    await userEvent.click(screen.getByRole("button", { name: "Question suivante" }));
    expect(await screen.findByLabelText("Ta réponse")).toHaveValue("");
    expect(screen.queryByText("Pas tout à fait.")).not.toBeInTheDocument();
  });

  it("question variable : propose une question similaire (mêmes calculs, autres nombres), en second choix", async () => {
    const variable = { id: 9, enonce: "Résoudre $3x + 1 = 7$.", type: "numerique", difficulte: 2, variable: true };
    const appels = fausseApi({
      "POST /seances": { status: 201, json: { id: 3 } },
      "GET /seances/3/question": { json: variable },
      "POST /seances/3/reponses": { json: { correcte: false, solution: "2", maitrise: 0.2, maitrisee: false } },
      "POST /seances/3/variante": { json: { ...variable, enonce: "Résoudre $5x - 2 = 8$." } },
    });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    await userEvent.type(await screen.findByLabelText("Ta réponse"), "3{Enter}");
    // #306 (UX-D2) : « Question suivante » reste l'action principale et prend le focus.
    expect(await screen.findByRole("button", { name: "Question suivante" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Essayer une question similaire" }));
    expect(appels.filter((a) => a.cle === "POST /seances/3/variante").at(-1).corps).toEqual({ question_id: 9 });
    expect(await screen.findByLabelText("Ta réponse")).toHaveValue("");
    expect(screen.queryByText("Pas tout à fait.")).not.toBeInTheDocument();
  });

  it("signale une question en relecture et une réponse juste mais pas sous la forme demandée", async () => {
    const remarque = "Ta réponse a la bonne valeur, mais elle n'est pas sous forme développée.";
    fausseApi({
      "POST /seances": { status: 201, json: { id: 3 } },
      "GET /seances/3/question": { json: { ...QUESTION, en_relecture: true } },
      "POST /seances/3/reponses": { json: { correcte: false, solution: "x^2 + 6x + 9", maitrise: 0.2, maitrisee: false, remarque } },
    });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    expect(await screen.findByText("En relecture")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Ta réponse"), "(x+3)^2{Enter}");
    expect(await screen.findByText(remarque)).toBeInTheDocument();
  });

  it("ne propose pas de variante pour un exercice à valeurs fixes", async () => {
    fausseApi({
      "POST /seances": { status: 201, json: { id: 3 } },
      "GET /seances/3/question": { json: QUESTION },
      "POST /seances/3/reponses": { json: { correcte: false, solution: "x^2 + 6x + 9", maitrise: 0.2, maitrisee: false } },
    });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    await userEvent.type(await screen.findByLabelText("Ta réponse"), "x{Enter}");
    await screen.findByText("Pas tout à fait.");
    expect(screen.queryByRole("button", { name: /autres nombres/ })).toBeNull();
  });

  // Issue #306 (UX-D2) : choisir, puis valider. Une sélection seule n'envoie rien ; l'élève peut changer d'avis.
  it("QCM : choisir puis valider, la réponse et la bonne réponse marquées ensuite", async () => {
    const appels = fausseApi({
      "POST /seances": { status: 201, json: { id: 3 } },
      "GET /seances/3/question": { json: { id: 5, competence_id: 4, enonce: "Signe ? A) positif  B) négatif", type: "qcm", difficulte: 2 } },
      "POST /seances/3/reponses": { json: { correcte: false, solution: "B", maitrise: 0.5, maitrisee: false } },
      "GET /eleves/moi/progression": { json: [{ competence_id: 4, code: "C4", libelle: "Étudier le signe", chapitre: "Fonctions affines", nb_reponses: 2, maitrise: 0.4, maitrisee: false }] },
    });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    const valider = await screen.findByRole("button", { name: "Valider ma réponse" });
    expect(valider).toBeDisabled();
    expect(await screen.findByText("Étudier le signe")).toBeInTheDocument(); // la notion situe la question

    await userEvent.click(screen.getByRole("button", { name: /négatif/ }));
    await userEvent.click(screen.getByRole("button", { name: /positif/ }));
    expect(screen.getByRole("button", { name: /positif/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /négatif/ })).toHaveAttribute("aria-pressed", "false");
    expect(appels.some((a) => a.cle === "POST /seances/3/reponses")).toBe(false);

    // Double activation avant le rendu suivant : la garde n'envoie qu'une réponse.
    fireEvent.click(valider);
    fireEvent.click(valider);
    expect(await screen.findByText("Pas tout à fait.")).toBeInTheDocument();
    const envois = appels.filter((a) => a.cle === "POST /seances/3/reponses");
    expect(envois).toHaveLength(1);
    expect(envois[0].corps).toEqual({ question_id: 5, reponse_donnee: "A" });
    expect(screen.getByRole("button", { name: /positif/ })).toHaveTextContent("Ta réponse");
    expect(screen.getByRole("button", { name: /négatif/ })).toHaveTextContent("Bonne réponse");
    expect(screen.getByRole("button", { name: "Question suivante" })).toHaveFocus();
  });

  it("QCM au clavier : Entrée ou Espace sur une proposition la choisit sans l'envoyer", async () => {
    const appels = fausseApi({
      "POST /seances": { status: 201, json: { id: 3 } },
      "GET /seances/3/question": { json: { id: 5, competence_id: 4, enonce: "Signe ? A) positif  B) négatif", type: "qcm", difficulte: 2 } },
      "POST /seances/3/reponses": { json: { correcte: true, solution: "B", maitrise: 0.5, maitrisee: false } },
      "GET /eleves/moi/progression": { json: [] },
    });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    (await screen.findByRole("button", { name: /négatif/ })).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(screen.getByRole("button", { name: /négatif/ })).toHaveAttribute("aria-pressed", "true");
    expect(appels.some((a) => a.cle === "POST /seances/3/reponses")).toBe(false);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Valider ma réponse" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText("Bonne réponse !")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /négatif/ })).toHaveTextContent("Ta réponse, juste");
  });

  it("reprend la séance et son compteur après un rechargement", async () => {
    sessionStorage.setItem("pkp.seance", "3");
    sessionStorage.setItem("pkp.bilan", JSON.stringify({ reponses: 4, reussies: 3 }));
    fausseApi({ "GET /seances/3/question": { json: QUESTION } });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Reprendre ma séance" }));
    expect(await screen.findByText("Développer (x + 3)².")).toBeInTheDocument();
    expect(screen.getByText("Réponses :")).toHaveTextContent("Réponses : 4");
    expect(screen.getByText("Réussies :")).toHaveTextContent("Réussies : 3");
  });

  it("déconnecte si le jeton a expiré", async () => {
    fausseApi({ "POST /seances": { status: 401, json: { detail: "Authentification requise." } } });
    const onExpire = vi.fn();
    render(<Exercice jeton="j" onExpire={onExpire} />);
    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    expect(onExpire).toHaveBeenCalled();
  });

  it("affiche le bilan en fin de séance", async () => {
    fausseApi({
      "POST /seances": { status: 201, json: { id: 3 } },
      "GET /seances/3/question": { json: QUESTION },
      "POST /seances/3/reponses": { json: { correcte: true, solution: "x^2+6x+9", maitrise: 0.5, maitrisee: false } },
      "POST /seances/3/fin": { json: { id: 3 } },
    });
    render(<Exercice jeton="j" onExpire={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Commencer à travailler" }));
    await userEvent.type(await screen.findByLabelText("Ta réponse"), "x²+6x+9{Enter}");
    await userEvent.click(await screen.findByRole("button", { name: "Terminer la séance" }));
    expect(await screen.findByText("1 bonne réponse sur 1.")).toBeInTheDocument();
    expect(sessionStorage.getItem("pkp.seance")).toBeNull();
  });
});

// Issue #87 — Identifiant prénom + numéro (Claude)
describe("QR code de la carte : ancien et nouveau format d'identifiant", () => {
  it("lit « lina-k7m4 » comme « Lina1 », majuscule comprise", () => {
    expect(lireCarte("#carte=lina-k7m4.ABC234")).toEqual({ identifiant: "lina-k7m4", code: "ABC234" });
    expect(lireCarte("#carte=Lina1.ABC234")).toEqual({ identifiant: "Lina1", code: "ABC234" });
    expect(lireCarte("#carte=JeanPierre12.XYZ789")).toEqual({ identifiant: "JeanPierre12", code: "XYZ789" });
    expect(lireCarte("#carte=Lina1")).toBeNull();
  });
});
