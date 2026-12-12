import { useCallback, useRef, useState } from "react";
import { api } from "../api.js";

// Issue #183 : refus de l'API tant que la charte en vigueur n'est pas acceptée (app/charte.py, A_ACCEPTER). Une session
// ouverte avant l'activation ou avant une nouvelle version est fermée : la connexion suivante montre l'acceptation.
export const CHARTE_A_ACCEPTER = "Acceptez d'abord la charte d'utilisation.";

/**
 * Appels API authentifiés de l'espace enseignant : mémorise la dernière erreur
 * et déconnecte si le jeton a expiré.
 */
export function useApi(jeton, onExpire) {
  const [erreur, setErreur] = useState(null);
  const expire = useRef(onExpire);
  expire.current = onExpire;

  const appeler = useCallback(
    async (chemin, options = {}) => {
      setErreur(null);
      try {
        return await api(chemin, { ...options, jeton });
      } catch (err) {
        if (err.status === 401 || (err.status === 403 && err.message === CHARTE_A_ACCEPTER)) expire.current();
        else setErreur(err.message);
        throw err;
      }
    },
    [jeton],
  );

  return { appeler, erreur, setErreur };
}
