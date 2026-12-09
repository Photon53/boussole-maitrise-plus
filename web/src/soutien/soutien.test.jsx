// Issue #347 — Écrans de Boussole Soutien Scolaire (Claude)
// Données fictives seulement (domaine exemple.test).
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { EXTENSIONS, extensionPour } from "../extensions.js";
import { ecrire } from "../stockage.js";
import { fausseApi } from "../tests/setup.js";
import Espace from "./Espace.jsx";

const ETAT = {
  ouvert: true,
  information: { responsable: "Boussole (responsable fictif)", contact: "donnees@exemple.test" },
  formulaires: { famille: true, professeur: true },
  offres_ouvertes: ["mise-en-relation"],
  classes: ["6e", "5e", "4e", "3e", "2nde", "1re", "Tle"],
  conservation_jours: { famille: 730, professeur: 730 },
  formats_cv: ["pdf"],
  cv_taille_max_mo: 5,
};

afterEach(() => ecrire("pkp.admin", null));

describe("branchement de l'espace", () => {
  it("le manifeste sert /soutien et ses sous-pages, pas un préfixe voisin", () => {
    expect(EXTENSIONS.map((e) => e.prefixe)).toContain("/soutien");
    expect(extensionPour("/soutien")?.prefixe).toBe("/soutien");
    expect(extensionPour("/soutien/famille")?.prefixe).toBe("/soutien");
    expect(extensionPour("/soutiens")).toBeNull();
    expect(extensionPour("/collaborer")).toBeNull();
  });
});

describe("vitrine", () => {
  it("module non branché : annonce d'ouverture, aucun formulaire", async () => {
    fausseApi({ "GET /soutien/etat": { status: 404, json: { detail: "Not Found" } } });
    render(<Espace chemin="/soutien" />);
    expect(await screen.findByText(/ouvre prochainement/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Je cherche un cours" })).not.toBeInTheDocument();
  });

  it("ouverte : offres sans prix, offres fermées « bientôt », liens vers les formulaires", async () => {
    fausseApi({ "GET /soutien/etat": { json: ETAT } });
    render(<Espace chemin="/soutien" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Boussole Soutien Scolaire" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mise en relation avec un professeur" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Cours en petit groupe.*bientôt/ })).toBeInTheDocument();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Je cherche un cours" })).toHaveAttribute("href", "/soutien/famille");
    expect(screen.getByRole("link", { name: "Je suis professeur" })).toHaveAttribute("href", "/soutien/professeur");
  });

  it("page « Vos données » : responsable, contact et durée", async () => {
    fausseApi({ "GET /soutien/etat": { json: ETAT } });
    render(<Espace chemin="/soutien/donnees" />);
    expect(await screen.findByText(/Boussole \(responsable fictif\)/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "donnees@exemple.test" })).toHaveAttribute("href", "mailto:donnees@exemple.test");
    expect(screen.getAllByText(/730 jours/).length).toBeGreaterThan(0);
  });
});

describe("demande d'une famille", () => {
  it("formulaire fermé : aucun champ", async () => {
    fausseApi({ "GET /soutien/etat": { json: { ...ETAT, formulaires: { famille: false, professeur: true } } } });
    render(<Espace chemin="/soutien/famille" />);
    expect(await screen.findByText(/pas encore ouvert/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Prénom de l'élève/)).not.toBeInTheDocument();
  });

  it("envoi : prénom et classe de l'élève seulement, prospection non cochée, accusé de réception", async () => {
    const appels = fausseApi({
      "GET /soutien/etat": { json: ETAT },
      "POST /soutien/familles/demandes": { status: 201, json: { reference: "F-ABCDEFGH", parcours: "famille", offre_ouverte: false } },
    });
    render(<Espace chemin="/soutien/famille" />);
    await userEvent.type(await screen.findByLabelText("Prénom (obligatoire)"), "Alex");
    await userEvent.type(screen.getByLabelText("Nom (obligatoire)"), "Fictif");
    await userEvent.type(screen.getByLabelText(/^E-mail/), "alex@exemple.test");
    await userEvent.type(screen.getByLabelText(/Prénom de l'élève/), "Lou");
    await userEvent.selectOptions(screen.getByLabelText(/Classe/), "3e");
    await userEvent.click(screen.getByLabelText("Mathématiques"));
    await userEvent.click(screen.getByLabelText(/Cours en petit groupe.*\(bientôt\)/));
    await userEvent.click(within(screen.getByRole("group", { name: "Format" })).getByLabelText("Groupe de 4 à 5 élèves"));
    await userEvent.click(within(screen.getByRole("group", { name: "Modalité" })).getByLabelText("À distance"));
    await userEvent.selectOptions(screen.getByLabelText(/Objectif/), "brevet");
    expect(screen.getByText(/Boussole \(responsable fictif\)/)).toBeInTheDocument();
    const bouton = screen.getByRole("button", { name: "Envoyer ma demande" });
    expect(bouton).toBeDisabled();
    expect(screen.getByLabelText(/recevoir l'offre de Boussole/)).not.toBeChecked();
    await userEvent.click(screen.getByLabelText(/J'ai lu comment/));
    await userEvent.click(bouton);
    expect(await screen.findByText("F-ABCDEFGH")).toBeInTheDocument();
    expect(screen.getByText(/pas encore ouverte/)).toBeInTheDocument();
    const corps = appels.find((a) => a.cle === "POST /soutien/familles/demandes").corps;
    expect(corps).toMatchObject({ eleve_prenom: "Lou", classe: "3e", matieres: ["maths"], offre: "cours-boussole", prospection: false, site_web: "" });
    expect(corps).not.toHaveProperty("eleve_nom");
    expect(corps).not.toHaveProperty("ville"); // vide : non envoyé
  });

  it("présentiel sans ville : envoi bloqué avec un message", async () => {
    const appels = fausseApi({ "GET /soutien/etat": { json: ETAT } });
    render(<Espace chemin="/soutien/famille" />);
    await userEvent.type(await screen.findByLabelText("Prénom (obligatoire)"), "Alex");
    await userEvent.type(screen.getByLabelText("Nom (obligatoire)"), "Fictif");
    await userEvent.type(screen.getByLabelText(/^E-mail/), "alex@exemple.test");
    await userEvent.type(screen.getByLabelText(/Prénom de l'élève/), "Lou");
    await userEvent.selectOptions(screen.getByLabelText(/Classe/), "3e");
    await userEvent.click(screen.getByLabelText("Mathématiques"));
    await userEvent.click(screen.getByLabelText(/Mise en relation/));
    await userEvent.click(within(screen.getByRole("group", { name: "Format" })).getByLabelText("Cours individuels"));
    await userEvent.click(within(screen.getByRole("group", { name: "Modalité" })).getByLabelText("En présentiel"));
    await userEvent.selectOptions(screen.getByLabelText(/Objectif/), "consolidation");
    await userEvent.click(screen.getByLabelText(/J'ai lu comment/));
    await userEvent.click(screen.getByRole("button", { name: "Envoyer ma demande" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/ville ou code postal/);
    expect(appels.some((a) => a.cle.startsWith("POST"))).toBe(false);
  });
});

describe("profil guidé du professeur", () => {
  it("trois étapes vérifiées, puis envoi sans tarif ni CV vides", async () => {
    const appels = fausseApi({
      "GET /soutien/etat": { json: ETAT },
      "POST /soutien/professeurs/profils": { status: 201, json: { reference: "C-ABCDEFGH", parcours: "professeur" } },
    });
    render(<Espace chemin="/soutien/professeur" />);
    expect(await screen.findByText(/Étape 1 sur 3/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/prénom, nom et e-mail/);
    await userEvent.type(screen.getByLabelText("Prénom (obligatoire)"), "Camille");
    await userEvent.type(screen.getByLabelText("Nom (obligatoire)"), "Essai");
    await userEvent.type(screen.getByLabelText(/^E-mail/), "camille@exemple.test");
    await userEvent.click(screen.getByLabelText(/en poste/));
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText(/Étape 2 sur 3/)).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Mathématiques"));
    await userEvent.click(within(screen.getByRole("group", { name: "Niveaux" })).getByLabelText("3e"));
    await userEvent.click(screen.getByLabelText("Cours individuels"));
    await userEvent.click(screen.getByLabelText("À distance"));
    await userEvent.type(screen.getByLabelText(/^Disponibilités/), "Lundi soir");
    await userEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(await screen.findByText(/Étape 3 sur 3/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/^Présentation/), "Professeure de mathématiques en collège.");
    await userEvent.type(screen.getByLabelText(/diplômes/), "CAPES de mathématiques");
    await userEvent.type(screen.getByLabelText(/Expériences/), "Dix ans en collège.");
    await userEvent.type(screen.getByLabelText(/^Approche/), "Exercices progressifs et méthode.");
    await userEvent.click(screen.getByLabelText(/J'ai lu comment/));
    await userEvent.click(screen.getByRole("button", { name: "Envoyer mon profil" }));
    expect(await screen.findByText("C-ABCDEFGH")).toBeInTheDocument();
    const corps = appels.find((a) => a.cle === "POST /soutien/professeurs/profils").corps;
    expect(corps).toMatchObject({ statut: "enseignant-en-poste", matieres: ["maths"], niveaux: ["3e"], formats: ["individuel"], modalites: ["distance"] });
    expect(corps).not.toHaveProperty("tarif_horaire_souhaite");
    expect(corps).not.toHaveProperty("cv_base64");
  });
});

describe("administration", () => {
  it("sans session d'administration : lien de connexion, aucun appel", async () => {
    const appels = fausseApi({ "GET /soutien/etat": { json: ETAT } });
    render(<Espace chemin="/soutien/admin" />);
    expect(await screen.findByRole("link", { name: /Se connecter/ })).toHaveAttribute("href", "/admin");
    expect(appels.some((a) => a.cle.includes("/soutien/admin"))).toBe(false);
  });

  it("valider une fiche brouillon", async () => {
    ecrire("pkp.admin", { jeton: "jeton-fictif", expire_le: Date.now() + 60_000 });
    const fiche = {
      nom_affiche: "Camille E.", presentation: "Professeure de mathématiques en collège.", matieres: ["maths"], niveaux: ["3e"],
      formats: ["individuel"], modalites: ["distance"], zone_deplacement: null, diplomes: "CAPES", experiences: "Dix ans.",
      approche: "Exercices progressifs et méthode.", disponibilites: "Lundi soir",
    };
    const appels = fausseApi({
      "GET /soutien/etat": { json: ETAT },
      "GET /soutien/admin/demandes?type=demande-famille": { json: [] },
      "GET /soutien/admin/demandes?type=profil-professeur": {
        json: [{ id: 1, reference: "C-ABCDEFGH", type: "profil-professeur", statut: "nouveau", cree_le: "2026-12-07T10:00:00Z", matieres: ["maths"], classes: ["3e"], fiche_statut: "brouillon", propositions: [], prospection: false }],
      },
      "GET /soutien/admin/fiches/C-ABCDEFGH": { json: { reference: "C-ABCDEFGH", statut: "brouillon", fiche, validation: null, motif: null } },
      "POST /soutien/admin/fiches/C-ABCDEFGH/decision": { json: { reference: "C-ABCDEFGH", statut: "validee", fiche, validation: { par: 1, le: "2026-12-07" }, motif: null } },
      "GET /soutien/admin/demandes/C-ABCDEFGH/reglements": { json: [] },
      "GET /soutien/admin/formules": { json: [] },
    });
    render(<Espace chemin="/soutien/admin" />);
    await userEvent.click(await screen.findByRole("tab", { name: "Profils des professeurs" }));
    await userEvent.click(await screen.findByRole("button", { name: "C-ABCDEFGH" }));
    expect(await screen.findByRole("heading", { name: /Fiche C-ABCDEFGH — Brouillon/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Valider la fiche" }));
    expect(await screen.findByRole("heading", { name: /Fiche C-ABCDEFGH — Validée/ })).toBeInTheDocument();
    expect(appels.find((a) => a.cle === "POST /soutien/admin/fiches/C-ABCDEFGH/decision").corps).toEqual({ decision: "valider" });
    expect(screen.getByRole("button", { name: "Afficher le texte à transmettre" })).toBeInTheDocument();
  });
});
