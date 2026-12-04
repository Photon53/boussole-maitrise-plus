// Issue #306 — Mesure du poids et du temps d'affichage de l'accueil, avant/après refonte (Claude)
//
// Mesure reproductible sur le build de production servi en local (vite preview), sans limitation réseau :
// octets transférés, requêtes, scripts, polices, FCP et LCP. Médiane de N passages, ordinateur et mobile.
// Uniquement contre une adresse locale (AGENTS.md § 2) : toute autre BASE_URL est refusée.
//
//   (cd web && npm run build && ./node_modules/.bin/vite preview --host 127.0.0.1 --port 5766 --strictPort) &
//   NODE_PATH=web/node_modules BASE_URL=http://127.0.0.1:5766/ node scripts/recette/mesure-accueil.mjs
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:5766/";
const PASSAGES = Number(process.env.PASSAGES ?? 5);
const hote = new URL(BASE_URL).hostname;
if (!["127.0.0.1", "localhost", "::1"].includes(hote)) {
  console.error(`BASE_URL doit viser une pile locale (reçu : ${hote}).`);
  process.exit(2);
}

const TAILLES = [
  ["ordinateur", { width: 1366, height: 900 }],
  ["mobile", { width: 390, height: 844 }],
];

function mediane(valeurs) {
  const triees = [...valeurs].sort((a, b) => a - b);
  return triees[Math.floor(triees.length / 2)];
}

const navigateur = await chromium.launch();
const resultats = {};
for (const [nom, viewport] of TAILLES) {
  const passages = [];
  for (let i = 0; i < PASSAGES; i++) {
    const contexte = await navigateur.newContext({ viewport });
    const page = await contexte.newPage();
    const cdp = await contexte.newCDPSession(page);
    await cdp.send("Network.enable");
    let octets = 0;
    let requetes = 0;
    let scripts = 0;
    let polices = 0;
    cdp.on("Network.loadingFinished", (e) => {
      octets += e.encodedDataLength;
      requetes++;
    });
    page.on("response", (r) => {
      const chemin = new URL(r.url()).pathname;
      if (chemin.endsWith(".js")) scripts++;
      if (/\.woff2?$/.test(chemin)) polices++;
    });
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    const temps = await page.evaluate(
      () =>
        new Promise((ok) => {
          const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? null;
          new PerformanceObserver((liste) => {
            const e = liste.getEntries();
            ok({ fcp, lcp: e[e.length - 1].startTime });
          }).observe({ type: "largest-contentful-paint", buffered: true });
        }),
    );
    passages.push({ ko: octets / 1024, requetes, scripts, polices, fcp: temps.fcp, lcp: temps.lcp });
    await contexte.close();
  }
  resultats[nom] = Object.fromEntries(
    ["ko", "requetes", "scripts", "polices", "fcp", "lcp"].map((cle) => [cle, Math.round(mediane(passages.map((p) => p[cle])))]),
  );
}
await navigateur.close();
console.log(JSON.stringify({ base: BASE_URL, passages: PASSAGES, resultats }, null, 2));
