import { useEffect, useState } from "react";
import { api } from "../api.js";
import { Erreur } from "../composants.jsx";
import { ecrire, lire } from "../stockage.js";
import { CadreApplication, EntetePage } from "../ui/Cadre.jsx";
import Icone, { Logo } from "../ui/Icone.jsx";
import AccueilDemandes from "./AccueilDemandes.jsx";
import AnglaisAdmin from "./AnglaisAdmin.jsx";
import BandeauAdmin, { estRestreint, fixerAssociation, libelleDomaine } from "./BandeauAdmin.jsx";
import Configuration from "./Configuration.jsx";
import Contenu from "./Contenu.jsx";
import Eleves from "./Eleves.jsx";
import Exercices from "./Exercices.jsx";
import Familles from "./Familles.jsx";
import FrancaisAdmin from "./FrancaisAdmin.jsx";
import Journal from "./Journal.jsx";
import MonAssociation from "./MonAssociation.jsx";
import RemarquesAdmin from "./RemarquesAdmin.jsx";
import PrevalidationIA from "./PrevalidationIA.jsx";
import Professeurs from "./Professeurs.jsx";
import RessourcesAdmin from "./RessourcesAdmin.jsx";
import Structures from "./Structures.jsx";
import { DOMAINES_PAR_DEFAUT } from "./Qualifications.jsx";
import TableauDeBord from "./TableauDeBord.jsx";
import PkpMath from "../pkpmath/PkpMath.jsx";
import VueEleve from "../ui/VueEleve.jsx";

const PkpMathAdmin = ({ jeton, onExpire }) => (
  <section className="carte">
    <PkpMath jeton={jeton} onExpire={onExpire} adulte matiere="maths" />
  </section>
);

// Issue #184 : l'administrateur parcourt l'espace élève d'une classe avec son propre élève fictif.
const VueEleveAdmin = ({ jeton, onExpire }) => <VueEleve jeton={jeton} onExpire={onExpire} role="admin" />;

const CLE_COMPTE = "pkp.admin";
const CLE_DOMAINE = "pkp.admin.domaine";
const CLE_ASSOCIATION = "pkp.admin.association";

// Quatre espaces (CDC V2, § 6.1) : piloter, gérer les comptes, produire le contenu, configurer.
// `permission` : chaque page n'apparaît qu'aux comptes qui l'ont (EX.7, EA.3) ; l'API la revérifie.
const PAGES = [
  // Issue #288 : administrateur d'association et gestionnaire (`restreint`) : un écran bâti sur leurs seules routes.
  // Le super administrateur garde les écrans complets ci-dessous, filtrés par le sélecteur « Association ».
  { groupe: "Comptes", vers: "/admin/association", libelle: "Mon association", icone: "classes", Page: MonAssociation, permission: "association.eleves", restreint: true },
  // Tableau de bord et journal de ses associations : administrateur d'association seulement (l'API limite et refuse
  // le gestionnaire).
  { groupe: "Pilotage", vers: "/admin/association/tableau", libelle: "Tableau de bord", icone: "tableau", Page: TableauDeBord, permission: "association.gerer", restreint: true },
  { groupe: "Pilotage", vers: "/admin/association/journal", libelle: "Journal", icone: "journal", Page: Journal, permission: "association.gerer", restreint: true },
  { groupe: "Pilotage", vers: "/admin", libelle: "Tableau de bord", icone: "tableau", Page: TableauDeBord, permission: "pilotage.global" },
  { groupe: "Pilotage", vers: "/admin/journal", libelle: "Journal", icone: "journal", Page: Journal, permission: "pilotage.global" },
  { groupe: "Pilotage", vers: "/admin/remarques", libelle: "Remarques", icone: "crayon", Page: RemarquesAdmin, permission: "pilotage.global" },
  { groupe: "Pilotage", vers: "/admin/vue-eleve", libelle: "Voir comme un élève", icone: "oeil", Page: VueEleveAdmin, permission: "pilotage.global" },
  // Issue #171 : candidatures de professeurs et partenariats ; administrateurs seulement (comptes.gerer).
  { groupe: "Pilotage", vers: "/admin/accueil", libelle: "Accueil et demandes", icone: "accueil", Page: AccueilDemandes, permission: "comptes.gerer" },
  { groupe: "Comptes", vers: "/admin/professeurs", libelle: "Équipe", icone: "professeurs", Page: Professeurs, permission: "comptes.gerer" },
  { groupe: "Comptes", vers: "/admin/familles", libelle: "Familles", icone: "eleve", Page: Familles, permission: "parents.gerer" },
  { groupe: "Comptes", vers: "/admin/eleves", libelle: "Élèves et classes", icone: "classes", Page: Eleves, permission: "comptes.gerer" },
  // Issue #294 : associations et établissements (#288), avec les comptes ; super administrateur seulement
  // (permission `configuration` : créer, renommer ou désactiver une structure reste à lui seul côté API).
  { groupe: "Comptes", vers: "/admin/structures", libelle: "Associations et établissements", icone: "accueil", Page: Structures, permission: "configuration" },
  { groupe: "Pédagogie", vers: "/admin/cours", libelle: "Cours", icone: "cours", Page: Contenu, permission: "contenu.modifier", matiere: ["maths", "francais"] },
  { groupe: "Pédagogie", vers: "/admin/exercices", libelle: "Exercices", icone: "exercices", Page: Exercices, permission: "contenu.modifier", matiere: ["maths", "francais"] },
  { groupe: "Pédagogie", vers: "/admin/ressources", libelle: "Ressources", icone: "ressources", Page: RessourcesAdmin, permission: "contenu.modifier", matiere: "maths" },
  { groupe: "Pédagogie", vers: "/admin/prevalidation-ia", libelle: "Prévalidation IA", icone: "bouclier", Page: PrevalidationIA, permission: "prevalidation.ia", matiere: "maths" },
  { groupe: "Pédagogie", vers: "/admin/pkp-math", libelle: "Boussole Maths", icone: "pdf", Page: PkpMathAdmin, permission: "contenu.lire", matiere: "maths" },
  { groupe: "Pédagogie", vers: "/admin/anglais", libelle: "Boussole Anglais", icone: "eleve", Page: AnglaisAdmin, permission: "contenu.modifier", matiere: "anglais" },
  // Issue #231 : synthèse du français (cours, validation, classes pilotes, équipe) ; les dossiers, leur validation
  // et leurs PDF restent dans l'espace Français, ouvert depuis cette page avec la session d'administration (#217).
  { groupe: "Pédagogie", vers: "/admin/francais", libelle: "Boussole Français", icone: "cours", Page: FrancaisAdmin, permission: "contenu.lire" },
  { groupe: "Configuration", vers: "/admin/configuration", libelle: "Domaines", icone: "bouclier", Page: Configuration, permission: "configuration" },
];

/** Page propre à une matière (cours de maths, PKP Anglais) consultée avec un domaine d'une autre matière.
 * Cours et exercices servent les chapitres YAML : maths et français (#177, #217). */
function horsMatiere(page, domaine, domaines) {
  const choisi = domaines.find((d) => d.code === domaine);
  const matieres = [page.matiere ?? []].flat();
  return Boolean(matieres.length && choisi && !matieres.includes(choisi.matiere));
}

export { estRestreint };

/** Pages permises : toutes tant que /admin/moi n'a pas répondu (l'API refuse de toute façon ce qui n'est pas permis).
 * Les pages `restreint` ne servent qu'aux rôles restreints, et ces rôles n'ont qu'elles : leurs autres permissions
 * (lire le contenu, comme professeur) se servent dans l'espace professeur, les écrans d'administration
 * correspondants appelant des routes réservées au super administrateur (#288). */
export const pagesPermises = (permissions) => {
  if (!permissions) return PAGES.filter((p) => !p.restreint);
  const restreint = estRestreint(permissions);
  return PAGES.filter((p) => permissions.includes(p.permission) && Boolean(p.restreint) === restreint);
};

/** Espace administrateur (module 1) : session de 30 minutes, second facteur en production. */
export default function EspaceAdmin({ chemin = "/admin" }) {
  const [compte, setCompte] = useState(() => lire(CLE_COMPTE));

  function connecter(nouveau) {
    const avecExpiration = { ...nouveau, expire_le: Date.now() + nouveau.expire_dans_min * 60_000 };
    ecrire(CLE_COMPTE, avecExpiration);
    setCompte(avecExpiration);
    choisirAssociation(""); // un autre compte n'a peut-être pas accès à l'association choisie avant
  }

  function deconnecter() {
    ecrire(CLE_COMPTE, null);
    setCompte(null);
  }

  // Domaine choisi : mémorisé pour la session de l'onglet, il filtre toutes les listes (recette 5 du lot A).
  const [domaine, setDomaine] = useState(() => lire(CLE_DOMAINE) ?? "");
  const [domaines, setDomaines] = useState(DOMAINES_PAR_DEFAUT);
  const [permissions, setPermissions] = useState(null);
  // Issue #288 : association choisie dans le bandeau, mémorisée pour la session de l'onglet ; vide = toutes.
  const [association, setAssociation] = useState(() => lire(CLE_ASSOCIATION) ?? "");
  const [associations, setAssociations] = useState([]);
  fixerAssociation(association);
  // Incrémenté à chaque résultat de recherche ouvert : la page se recharge avec le filtre de son adresse.
  const [ouverture, setOuverture] = useState(0);
  const valide = compte && compte.expire_le >= Date.now();
  const jeton = valide ? compte.jeton : null;

  useEffect(() => {
    if (!jeton) return;
    const erreur = (err) => err.status === 401 && deconnecter();
    api("/admin/moi", { jeton }).then((m) => setPermissions(m.permissions ?? null), erreur);
    api("/admin/domaines", { jeton }).then(setDomaines, erreur);
    api("/admin/structures", { jeton }).then(setAssociations, erreur);
  }, [jeton]);

  function choisirAssociation(code) {
    ecrire(CLE_ASSOCIATION, code || null);
    fixerAssociation(code);
    setAssociation(code);
  }

  function choisirDomaine(code) {
    ecrire(CLE_DOMAINE, code || null);
    setDomaine(code);
  }

  if (!valide) return <ConnexionAdmin onConnexion={connecter} expiree={!!compte} />;

  const liens = pagesPermises(permissions);
  const pagesInternes = liens.filter((p) => !p.externe);
  const page = pagesInternes.filter((p) => chemin === p.vers || chemin.startsWith(`${p.vers}/`)).sort(
    (a, b) => b.vers.length - a.vers.length,
  )[0] ?? pagesInternes[0];

  return (
    <CadreApplication
      espace="Administration"
      liens={liens}
      cheminActif={chemin}
      pied={
        <>
          <div className="compte">{compte.nom}</div>
          <a href="/enseignant">
            <Icone nom="classes" /> Espace professeur
          </a>
          <button className="nav" onClick={deconnecter}>
            <Icone nom="sortie" /> Se déconnecter
          </button>
        </>
      }
    >
      <BandeauAdmin
        jeton={compte.jeton}
        onExpire={deconnecter}
        domaines={domaines}
        domaine={domaine}
        onDomaine={choisirDomaine}
        onOuvrir={() => setOuverture((n) => n + 1)}
        associations={associations}
        association={association}
        onAssociation={choisirAssociation}
        recherche={!estRestreint(permissions)}
      />
      {page ? (
        <>
          <EntetePage titre={page.libelle} fil={`Administration · ${page.groupe}`} />
          {horsMatiere(page, domaine, domaines) && (
            <p className="info note-domaine">
              <span>
                Cet écran gère le contenu{" "}
                {{ maths: "de mathématiques", anglais: "d'anglais", francais: "de français" }[[page.matiere].flat()[0]]}
                {[page.matiere].flat().includes("francais") ? " et de français" : ""} :{" "}
                {libelleDomaine(domaines, domaine)} n'y a rien. Choisissez « Tous les domaines » pour tout revoir.
              </span>
            </p>
          )}
          <page.Page
            key={`${page.vers}:${ouverture}:${association}`}
            jeton={compte.jeton}
            onExpire={deconnecter}
            chemin={chemin}
            domaine={domaine}
            domaines={domaines}
            onDomaine={choisirDomaine}
            permissions={permissions ?? []}
          />
        </>
      ) : (
        <p className="doux">Votre compte n'a accès à aucun espace de l'administration.</p>
      )}
    </CadreApplication>
  );
}

function ConnexionAdmin({ onConnexion, expiree }) {
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState(expiree ? "Session expirée : reconnectez-vous." : null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre(e) {
    e.preventDefault();
    setErreur(null);
    setEnvoi(true);
    try {
      onConnexion(
        await api("/admin/connexion", {
          methode: "POST",
          corps: { email, mot_de_passe: motDePasse, code_totp: code.trim() || null },
        }),
      );
    } catch (err) {
      setErreur(err.message);
      setCode("");
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="page">
      <header className="entete">
        <Logo />
        <nav aria-label="Espaces">
          <a href="/enseignant">Espace professeur</a>
        </nav>
      </header>
      <form className="carte carte-etroite" onSubmit={soumettre}>
        <h1>
          <Icone nom="bouclier" taille={24} /> Administration
        </h1>
        <p className="doux">Accès réservé à l'équipe Boussole. Toutes les actions sont journalisées.</p>
        <label htmlFor="a-email">Email</label>
        <input id="a-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        <label htmlFor="a-mdp">Mot de passe</label>
        <input
          id="a-mdp"
          type="password"
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
          autoComplete="current-password"
          required
        />
        <label htmlFor="a-code">Code de l'application d'authentification</label>
        <input
          id="a-code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          placeholder="123 456"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <p className="aide">Obligatoire en production. Session de 30 minutes.</p>
        <Erreur message={erreur} />
        <div className="actions">
          <button type="submit" disabled={envoi}>
            {envoi ? "Connexion…" : "Se connecter"}
          </button>
        </div>
      </form>
    </div>
  );
}
