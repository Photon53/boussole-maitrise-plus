#!/usr/bin/env node
// Issue #288 — Recette des associations, cinq rôles, dans un vrai navigateur (Claude)
//
// Rejoue dans Chromium le parcours des cinq rôles de #288 sur une pile LOCALE jetable, et produit un rapport
// (Markdown + JSON) avec une capture par étape :
//   super administrateur  crée une association, y nomme un gestionnaire (« Équipe et rôles », #313), filtre les listes par association ;
//   administrateur        ne voit que « Mon association », crée un professeur dans son association ;
//   gestionnaire          ouvre une famille, l'inscrit dans une classe, donne un nouveau code ;
//   professeur            retrouve sa classe et l'élève inscrit ;
//   élève                 se connecte avec sa carte.
// Et l'isolation : l'administrateur d'association n'atteint rien de l'association de départ, même par l'API.
//
//   BASE_URL   adresse de la pile locale (défaut http://127.0.0.1:5765) ; toute adresse non locale est refusée :
//              le script crée des comptes et une association (AGENTS.md § 2).
//   ADMIN_EMAIL, ADMIN_MDP   super administrateur de la démo ; SORTIE  dossier du rapport.
//
// Les comptes créés sont fictifs (« recette-<horodatage> »), sans aucune donnée personnelle réelle.

import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:5765").replace(/\/$/, "");
const HOTE = new URL(BASE_URL).hostname;
if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(HOTE)) {
  throw new Error(`Adresse refusée : ${BASE_URL}. Cette recette crée des comptes : pile locale jetable seulement.`);
}
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_MDP) throw new Error("ADMIN_EMAIL et ADMIN_MDP sont requis.");

const HORODATAGE = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const PREFIXE = `recette-${HORODATAGE.toLowerCase()}`;
const ASSO = `asso-${HORODATAGE.slice(11).replace(/-/g, "")}`;
const NOM_ASSO = `Association recette ${HORODATAGE.slice(11, 19)}`;
const SORTIE = process.env.SORTIE ?? `recette-associations-${HORODATAGE}`;
const MDP = `Recette-${HORODATAGE}-As!`;
mkdirSync(SORTIE, { recursive: true });

// --- Rapport -------------------------------------------------------------------------------------------------
const etapes = [];
let numero = 0;

async function etape(role, nom, fn, { page, bloquante = false } = {}) {
  numero += 1;
  const ligne = { numero, role, nom, statut: "OK", detail: "", capture: null };
  try {
    ligne.detail = (await fn()) ?? "";
  } catch (err) {
    ligne.statut = "KO";
    ligne.detail = String(err.message ?? err).split("\n")[0].slice(0, 300);
  }
  if (page) {
    ligne.capture = `${String(numero).padStart(2, "0")}-${role}.png`.replace(/[^\w.-]/g, "_");
    await page.screenshot({ path: join(SORTIE, ligne.capture), fullPage: true }).catch(() => (ligne.capture = null));
  }
  etapes.push(ligne);
  console.log(`${ligne.statut.padEnd(3)} [${role}] ${nom}${ligne.detail ? ` — ${ligne.detail}` : ""}`);
  if (bloquante && ligne.statut === "KO") throw new Error(`Étape bloquante en échec : ${nom}`);
  return ligne.statut === "OK";
}

const verifier = (condition, message) => {
  if (!condition) throw new Error(message);
};

// --- API (préparation et contrôles d'isolation) ----------------------------------------------------------------
async function api(chemin, { methode = "GET", corps, jeton } = {}) {
  const reponse = await fetch(`${BASE_URL}/api${chemin}`, {
    method: methode,
    headers: { ...(corps ? { "Content-Type": "application/json" } : {}), ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const texte = await reponse.text();
  let json = null;
  try {
    json = texte ? JSON.parse(texte) : null;
  } catch {
    json = texte;
  }
  return { status: reponse.status, json };
}

async function apiOk(chemin, options) {
  const r = await api(chemin, options);
  if (r.status >= 400) throw new Error(`${options?.methode ?? "GET"} ${chemin} → ${r.status} ${JSON.stringify(r.json?.detail ?? r.json)}`);
  return r.json;
}

/** Membre de l'équipe créé par le super administrateur, dans l'association de recette, mot de passe définitif. */
async function creerMembre(jetonAdmin, suffixe) {
  const email = `${PREFIXE}-${suffixe}@recette.test`;
  const cree = await apiOk("/admin/enseignants", {
    methode: "POST", jeton: jetonAdmin, corps: { nom: `Recette ${suffixe}`, email, structures: [ASSO] },
  });
  const provisoire = cree.mot_de_passe_provisoire;
  const { jeton } = await apiOk("/enseignants/connexion", { methode: "POST", corps: { email, mot_de_passe: provisoire } });
  await apiOk("/enseignants/mot-de-passe", { methode: "POST", jeton, corps: { actuel: provisoire, nouveau: MDP } });
  return { id: cree.enseignant.id, email, nom: `Recette ${suffixe}` };
}

// --- Navigateur ----------------------------------------------------------------------------------------------
async function connecterAdministration(navigateur, email, mdp) {
  const page = await (await navigateur.newContext()).newPage();
  await page.goto(`${BASE_URL}/admin`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mot de passe").fill(mdp);
  await page.getByRole("button", { name: "Se connecter" }).click();
  // Connexion terminée (jeton enregistré) avant toute navigation : sinon la page suivante revient au formulaire.
  await page.getByRole("button", { name: "Se déconnecter" }).waitFor({ timeout: 15_000 });
  return page;
}

async function connecterProfesseur(navigateur, email) {
  const page = await (await navigateur.newContext()).newPage();
  await page.goto(`${BASE_URL}/enseignant`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mot de passe").fill(MDP);
  await page.getByRole("button", { name: "Se connecter" }).click();
  return page;
}

const visible = (locator, ms = 10_000) => locator.first().waitFor({ state: "visible", timeout: ms }).then(() => true);
const menu = (page) => page.getByRole("navigation").first();

// --- Recette -------------------------------------------------------------------------------------------------
async function recette() {
  const ctx = {};

  await etape("système", "API joignable (/api/health)", async () => {
    verifier((await apiOk("/health"))?.status === "ok", "réponse inattendue");
    return `version testée : ${process.env.VERSION ?? "non renseignée"}`;
  }, { bloquante: true });

  // Préparation par l'API (super administrateur) : association, professeur, administrateur, gestionnaire, classe.
  await etape("système", "Préparation : association de recette, comptes et classe", async () => {
    const { jeton } = await apiOk("/admin/connexion", {
      methode: "POST", corps: { email: process.env.ADMIN_EMAIL, mot_de_passe: process.env.ADMIN_MDP, code_totp: null },
    });
    ctx.jetonSuper = jeton;
    await apiOk("/admin/structures", {
      methode: "POST", jeton,
      corps: { code: ASSO, nom: NOM_ASSO, offre: ["2nde", "1re", "Tle"].map((niveau) => ({ domaine: "maths-lycee", niveau })) },
    });
    ctx.prof = await creerMembre(jeton, "prof");
    ctx.admin = await creerMembre(jeton, "admin");
    ctx.gestion = await creerMembre(jeton, "gestion");
    await apiOk(`/admin/structures/${ASSO}/roles`, { methode: "POST", jeton, corps: { enseignant_id: ctx.admin.id, role: "admin" } });
    ctx.classe = await apiOk("/admin/classes", {
      methode: "POST", jeton, corps: { niveau: "2nde", enseignant_id: ctx.prof.id, structure: ASSO },
    });
    const classes = await apiOk("/admin/classes?structure=principale", { jeton });
    ctx.classeDepart = classes[0];
    verifier(ctx.classeDepart, "aucune classe dans l'association de départ (démo)");
    return `association ${ASSO}, classe ${ctx.classe.code}`;
  }, { bloquante: true });

  const navigateur = await chromium.launch();
  try {
    // 1. Super administrateur ---------------------------------------------------------------------------------
    const sup = await connecterAdministration(navigateur, process.env.ADMIN_EMAIL, process.env.ADMIN_MDP);
    await etape("super-admin", "Nomme un gestionnaire depuis « Associations et établissements »", async () => {
      await sup.goto(`${BASE_URL}/admin/structures`);
      await sup.getByRole("button", { name: `Équipe et rôles de ${NOM_ASSO}` }).click();
      await sup.getByRole("checkbox", { name: `${ctx.gestion.nom} : Gestionnaire` }).click(); // case cochée à la réponse de l'API
      await visible(sup.getByText(`${ctx.gestion.nom} est maintenant gestionnaire de « ${NOM_ASSO} »`));
      verifier(await sup.getByRole("checkbox", { name: `${ctx.admin.nom} : Administrateur d'association` }).isChecked(),
        "l'administrateur nommé par l'API n'apparaît pas coché");
    }, { page: sup });

    await etape("super-admin", "Le sélecteur « Association » filtre « Élèves et classes »", async () => {
      await sup.goto(`${BASE_URL}/admin/eleves`);
      await sup.getByLabel("Association").selectOption(ASSO);
      await sup.getByRole("tab", { name: /Classes/ }).first().click();
      await visible(sup.getByText(ctx.classe.code));
      const departVisible = await sup.getByText(ctx.classeDepart.code, { exact: true }).count();
      verifier(departVisible === 0, `la classe ${ctx.classeDepart.code} de l'association de départ reste affichée`);
      await sup.getByLabel("Association").selectOption("");
    }, { page: sup });

    // 2. Administrateur d'association --------------------------------------------------------------------------
    const adm = await connecterAdministration(navigateur, ctx.admin.email, MDP);
    await etape("admin-association", "Menu réduit à son association (Mon association, Tableau de bord, Journal), sans recherche globale", async () => {
      await visible(adm.getByRole("heading", { name: NOM_ASSO }));
      const liens = await menu(adm).getByRole("link").allTextContents();
      verifier(liens.some((l) => l.includes("Mon association")), `menu : ${liens.join(", ")}`);
      const autres = liens.filter((l) => l.trim() && !/Mon association|Tableau de bord|Journal|Espace professeur|Se déconnecter|^Boussole (Éducation|Maîtrise)/.test(l.trim()));
      verifier(autres.length === 0, `menu trop large : ${autres.join(", ")}`);
      verifier((await adm.getByLabel("Recherche globale").count()) === 0, "la recherche globale est affichée");
    }, { page: adm });

    await etape("admin-association", "Crée un professeur dans son association", async () => {
      await adm.getByRole("tab", { name: "Équipe" }).click();
      await visible(adm.getByText(ctx.prof.nom));
      await adm.getByLabel("Nom", { exact: true }).fill("Recette nouveau prof");
      await adm.getByLabel("Adresse e-mail").fill(`${PREFIXE}-nouveau@recette.test`);
      await adm.getByRole("button", { name: "Créer le compte" }).click();
      await visible(adm.getByText(/Mot de passe provisoire de Recette nouveau prof/));
    }, { page: adm });

    await etape("admin-association", "Isolation : rien de l'association de départ, même par l'API", async () => {
      const { jeton } = await apiOk("/admin/connexion", { methode: "POST", corps: { email: ctx.admin.email, mot_de_passe: MDP, code_totp: null } });
      const refus = [];
      for (const [chemin, attendu] of [
        ["/admin/classes?structure=principale", 404],
        [`/admin/classes/${ctx.classeDepart.id}`, 404],
        [`/admin/classes/${ctx.classeDepart.id}/eleves`, 404],
        ["/admin/statistiques?structure=principale", 404],
        ["/admin/journal?structure=principale", 404],
        ["/admin/recherche?q=lina", 403],
      ]) {
        const r = await api(chemin, { jeton });
        if (r.status !== attendu) refus.push(`${chemin} → ${r.status} (attendu ${attendu})`);
      }
      const journal = (await apiOk("/admin/journal", { jeton })).elements;
      verifier(journal.length > 0 && journal.every((e) => e.structure_code === ASSO), "journal hors de l'association");
      const stats = await apiOk("/admin/statistiques", { jeton });
      verifier(stats.repartition.every((r) => r.classes <= 2), "statistiques hors de l'association");
      const classes = await apiOk("/admin/classes", { jeton });
      verifier(classes.every((c) => c.structure_code === ASSO), "une classe d'une autre association est listée");
      verifier(refus.length === 0, refus.join(" ; "));
      return `${classes.length} classe(s), toutes dans ${ASSO}`;
    });

    // 3. Gestionnaire ------------------------------------------------------------------------------------------
    const ges = await connecterAdministration(navigateur, ctx.gestion.email, MDP);
    await etape("gestionnaire", "Ouvre une famille et inscrit l'enfant dans la classe", async () => {
      await visible(ges.getByRole("heading", { name: NOM_ASSO }));
      verifier((await ges.getByRole("tab", { name: "Équipe" }).count()) === 0, "l'onglet Équipe est affiché au gestionnaire");
      await ges.getByRole("tab", { name: "Familles" }).click();
      await ges.getByLabel("Adresse e-mail du responsable").fill(`${PREFIXE}-famille@recette.test`);
      await ges.getByLabel("Prénom de l'enfant 1").fill("Recetteur");
      await ges.getByLabel("Niveau de l'enfant 1").selectOption("2nde");
      await ges.getByRole("button", { name: "Ouvrir la famille" }).click();
      const carte = await ges.getByText(/Recetteur : identifiant \S+, code \S+/).first().textContent({ timeout: 10_000 });
      const [, identifiant, code] = carte.match(/identifiant (\S+), code (\S+)/);
      ctx.carte = { identifiant: identifiant.replace(/,$/, ""), code };
      await ges.getByLabel("Inscrire ces enfants dans la classe").selectOption(String(ctx.classe.id));
      await ges.getByRole("button", { name: "Inscrire" }).click();
      await visible(ges.getByText("Inscrits : Recetteur."));
      return `carte ${ctx.carte.identifiant}`;
    }, { page: ges });

    await etape("gestionnaire", "Retrouve l'élève dans la classe et lui donne un nouveau code", async () => {
      await ges.getByRole("button", { name: "J'ai noté" }).click();
      await ges.getByRole("tab", { name: "Classes et élèves" }).click();
      await ges.getByLabel("Classe").selectOption(String(ctx.classe.id));
      ges.once("dialog", (d) => d.accept());
      await ges.getByRole("button", { name: "Nouveau code pour Recetteur" }).click();
      const texte = await ges.getByText(/Nouveau code de Recetteur : \S+/).first().textContent({ timeout: 10_000 });
      ctx.carte.code = texte.match(/: (\S+)$/)[1];
    }, { page: ges });

    // 4. Professeur --------------------------------------------------------------------------------------------
    const prof = await connecterProfesseur(navigateur, ctx.prof.email);
    await etape("professeur", "Retrouve sa classe et l'élève inscrit par le gestionnaire", async () => {
      await visible(prof.getByText(ctx.classe.code), 15_000);
      await prof.getByText(ctx.classe.code).first().click();
      await visible(prof.getByText("Recetteur"), 15_000);
    }, { page: prof });

    // 5. Élève -------------------------------------------------------------------------------------------------
    const eleve = await (await navigateur.newContext()).newPage();
    await etape("élève", "Se connecte avec sa carte (identifiant et nouveau code)", async () => {
      await eleve.goto(`${BASE_URL}/eleve`);
      await eleve.getByRole("heading", { name: "Connexion élève" }).waitFor({ timeout: 15_000 });
      await eleve.getByLabel("Identifiant").fill(ctx.carte.identifiant);
      await eleve.getByLabel("Code personnel").fill(ctx.carte.code);
      await eleve.getByRole("button", { name: /Commencer|Se connecter|Entrer/ }).first().click();
      await visible(eleve.getByRole("heading", { name: "Que veux-tu travailler ?" }), 15_000);
    }, { page: eleve });
  } finally {
    await navigateur.close();
  }
}

// --- Rapport final -----------------------------------------------------------------------------------------------
let erreurFatale = null;
try {
  await recette();
} catch (err) {
  erreurFatale = String(err.message ?? err);
  console.error(erreurFatale);
}
const ko = etapes.filter((e) => e.statut === "KO").length;
const lignes = [
  `# Recette des associations (#288) — ${HORODATAGE}`,
  "",
  `- Adresse : ${BASE_URL} (pile locale jetable)`,
  `- Version : ${process.env.VERSION ?? "non renseignée"}`,
  `- Résultat : **${ko === 0 && !erreurFatale ? "RÉUSSIE" : "EN ÉCHEC"}** (${etapes.length - ko} OK, ${ko} KO)`,
  ...(erreurFatale ? [`- Arrêt : ${erreurFatale}`] : []),
  "",
  "| # | Rôle | Étape | Statut | Détail | Capture |",
  "|---|---|---|---|---|---|",
  ...etapes.map((e) => `| ${e.numero} | ${e.role} | ${e.nom} | ${e.statut} | ${e.detail.replace(/\|/g, "/")} | ${e.capture ? `[capture](${e.capture})` : ""} |`),
  "",
];
writeFileSync(join(SORTIE, "rapport.md"), lignes.join("\n"));
writeFileSync(join(SORTIE, "rapport.json"), JSON.stringify({ horodatage: HORODATAGE, base_url: BASE_URL, etapes, erreur: erreurFatale }, null, 2));
console.log(`Rapport : ${join(SORTIE, "rapport.md")}`);
process.exit(ko === 0 && !erreurFatale ? 0 : 1);
