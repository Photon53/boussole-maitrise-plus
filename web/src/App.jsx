import { Suspense, lazy } from "react";
import Accueil from "./Accueil.jsx";
import { extensionPour } from "./extensions.js";
import { MARQUE } from "./marque.js";
import { useChemin } from "./navigation.js";
import { Logo } from "./ui/Icone.jsx";

// Chaque espace n'est chargé que par ceux qui l'ouvrent : la page d'accueil reste légère sur téléphone,
// les élèves ne téléchargent ni l'espace professeur (QR codes) ni l'administration.
const EspaceEleve = lazy(() => import("./eleve/EspaceEleve.jsx"));
const Methode = lazy(() => import("./Methode.jsx"));
// Issue #171 : « Enseigner ou collaborer avec nous », formulaire public sans compte.
const Collaborer = lazy(() => import("./Collaborer.jsx"));
// Issue #183 : charte d'utilisation et notice de confidentialité, publiques.
const Charte = lazy(() => import("./Charte.jsx"));
// Issue #327 : présentation publique des enseignements (maths, anglais, français).
const Enseignements = lazy(() => import("./Enseignements.jsx"));
const EspaceEnseignant = lazy(() => import("./enseignant/EspaceEnseignant.jsx"));
const EspaceAdmin = lazy(() => import("./admin/EspaceAdmin.jsx"));
const EspaceParent = lazy(() => import("./parent/EspaceParent.jsx"));
// Même principe pour PKP Anglais : ni les élèves ni les professeurs de maths ne le téléchargent.
const EspaceAnglais = lazy(() => import("./anglais/EspaceAnglais.jsx"));
const EspaceEleveAnglais = lazy(() => import("./anglais/EspaceEleveAnglais.jsx"));
// Français : préparation par les adultes habilités seulement, aucun espace élève (#98).
const EspaceFrancais = lazy(() => import("./francais/EspaceFrancais.jsx"));

export default function App() {
  const chemin = useChemin();

  // Professeur et administrateur : application à navigation latérale.
  if (chemin === "/admin" || chemin.startsWith("/admin/")) {
    return (
      <Suspense fallback={<p className="doux page">Chargement…</p>}>
        <EspaceAdmin chemin={chemin} />
      </Suspense>
    );
  }
  if (chemin === "/enseignant" || chemin.startsWith("/enseignant/")) {
    return (
      <Suspense fallback={<p className="doux page">Chargement…</p>}>
        <EspaceEnseignant chemin={chemin} />
      </Suspense>
    );
  }
  if (chemin === "/parent" || chemin.startsWith("/parent/")) {
    return (
      <Suspense fallback={<p className="doux page">Chargement…</p>}>
        <EspaceParent />
      </Suspense>
    );
  }
  if (chemin === "/francais" || chemin.startsWith("/francais/")) {
    return (
      <Suspense fallback={<p className="doux page">Chargement…</p>}>
        <EspaceFrancais />
      </Suspense>
    );
  }
  // Élève d'anglais : avant l'espace professeur /anglais, dont il partage le préfixe.
  const eleveAnglais = chemin === "/anglais/eleve" || chemin.startsWith("/anglais/eleve/");
  if (!eleveAnglais && (chemin === "/anglais" || chemin.startsWith("/anglais/"))) {
    return (
      <Suspense fallback={<p className="doux page">Chargement…</p>}>
        <EspaceAnglais chemin={chemin} />
      </Suspense>
    );
  }

  // Élève et accueil public : colonne centrée, priorité au mobile.
  const eleve = chemin === "/eleve" || chemin.startsWith("/eleve/");
  const methode = chemin === "/methode";
  const collaborer = chemin === "/collaborer";
  const charte = chemin === "/charte";
  const enseignements = chemin === "/enseignements";
  // Issue #347 : espace facultatif (manifeste `src/<dossier>/extension.js`), dans la mise en page publique.
  const extension = extensionPour(chemin);
  return (
    <div className="page">
      <header className="entete">
        <Logo nom={MARQUE.nom} marque={MARQUE.suffixe} monogramme={MARQUE.monogramme} />
        <nav aria-label="Espaces">
          {!enseignements && !eleve && !eleveAnglais && <a href="/enseignements">Les enseignements</a>}
          {!methode && <a href="/methode">{MARQUE.spirale ? "La Méthode Spirale" : "La méthode"}</a>}
          {eleveAnglais ? (
            <a href="/anglais">Espace professeur</a>
          ) : eleve ? (
            <a href="/enseignant">Espace professeur</a>
          ) : (
            <>
              <a href="/eleve">Espace élève</a>
              <a href="/parent">Espace parent</a>
              <a href="/enseignant">Espace professeur</a>
            </>
          )}
        </nav>
      </header>
      <main>
        {extension ? (
          <Suspense fallback={<p className="doux">Chargement…</p>}>
            <extension.Espace chemin={chemin} />
          </Suspense>
        ) : eleveAnglais ? (
          <Suspense fallback={<p className="doux">Chargement…</p>}>
            <EspaceEleveAnglais />
          </Suspense>
        ) : eleve ? (
          <Suspense fallback={<p className="doux">Chargement…</p>}>
            <EspaceEleve />
          </Suspense>
        ) : methode ? (
          <Suspense fallback={<p className="doux">Chargement…</p>}>
            <Methode />
          </Suspense>
        ) : enseignements ? (
          <Suspense fallback={<p className="doux">Chargement…</p>}>
            <Enseignements />
          </Suspense>
        ) : collaborer ? (
          <Suspense fallback={<p className="doux">Chargement…</p>}>
            <Collaborer />
          </Suspense>
        ) : charte ? (
          <Suspense fallback={<p className="doux">Chargement…</p>}>
            <Charte />
          </Suspense>
        ) : (
          <Accueil />
        )}
      </main>
      <footer className="pied">
        <span>
          © {new Date().getFullYear()} {MARQUE.nom} {MARQUE.suffixe}
        </span>
        <span>
          Aucun traceur publicitaire · Données des élèves réduites au prénom · <a href="/charte">Charte et confidentialité</a>
        </span>
      </footer>
    </div>
  );
}
