// Issue #347 — Information sur les données avant collecte (RGPD, art. 13) (Claude)

/** Responsable, finalités, durées, droits ; `parcours` restreint aux informations d'un formulaire. */
export function InformationDonnees({ etat, parcours }) {
  const info = etat.information;
  const jours = etat.conservation_jours ?? {};
  const duree = (p) => (jours[p] ? `${jours[p]} jours` : "la durée indiquée par l'équipe");
  return (
    <ul>
      <li>
        Responsable du traitement : {info.responsable}. Contact pour vos données : <a href={`mailto:${info.contact}`}>{info.contact}</a>.
      </li>
      {(!parcours || parcours === "famille") && (
        <li>
          Demande d'une famille : vos coordonnées, le prénom et la classe de l'élève (jamais son nom) et votre besoin servent uniquement à
          vous répondre et à vous proposer un professeur ou une formule. Conservation : {duree("famille")} après le dernier échange.
        </li>
      )}
      {(!parcours || parcours === "professeur") && (
        <li>
          Profil d'un professeur : vos informations servent à étudier votre profil et à préparer une fiche de présentation. Seule la fiche,
          relue et validée par Boussole, peut être transmise à une famille : elle ne contient ni vos coordonnées, ni votre CV, ni votre tarif.
          Conservation : {duree("professeur")} après le dernier échange.
        </li>
      )}
      <li>Seule l'équipe de Boussole consulte vos informations. Aucune revente, aucun partage publicitaire.</li>
      <li>
        Recevoir l'offre Boussole est un choix facultatif et distinct, que vous pouvez retirer à tout moment en écrivant au contact
        ci-dessus.
      </li>
      <li>
        Vous pouvez demander l'accès à vos informations, leur rectification, leur effacement ou la limitation de leur usage, et vous y
        opposer, en écrivant au contact ci-dessus avec la référence de votre demande. Vous pouvez aussi saisir la CNIL.
      </li>
      <li>Une demande ne vaut ni engagement ni contrat, de votre part comme de la nôtre.</li>
    </ul>
  );
}
