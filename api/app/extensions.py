# Issue #338 — Modules facultatifs de l'API (Claude)
"""Modules facultatifs branchés par configuration (`PKP_EXTENSIONS`, vide par défaut).

Le tronc commun ne nomme aucun module facultatif : il charge ceux que la configuration déclare. Un module absent
d'une instance (par exemple retiré d'un transfert) n'est donc jamais importé par le code commun, et l'instance
démarre à l'identique tant qu'elle ne le déclare pas.

Un module facultatif est un module du paquet `app` qui expose un `router` FastAPI. Un nom mal formé, un module
introuvable ou sans `router` empêche le démarrage : une erreur de configuration ne passe pas inaperçue.
"""

import importlib
import re

from fastapi import APIRouter, FastAPI

# `app.<nom>` seulement : aucune bibliothèque tierce ni module arbitraire n'est chargé par la configuration.
NOM_EXTENSION = re.compile(r"app\.[a-z][a-z0-9_]*")


class ExtensionInvalide(RuntimeError):
    """Module facultatif déclaré mais inutilisable : le démarrage est refusé."""


def charger(application: FastAPI, noms: list[str]) -> list[str]:
    """Branche les routes de chaque module déclaré, dans l'ordre ; renvoie les noms chargés."""
    charges = []
    for nom in dict.fromkeys(noms):
        if not NOM_EXTENSION.fullmatch(nom):
            raise ExtensionInvalide(f"Extension refusée : « {nom} » (attendu : app.<nom>).")
        try:
            module = importlib.import_module(nom)
        except ModuleNotFoundError as erreur:
            if erreur.name != nom:  # le module existe mais une de ses dépendances manque : erreur d'origine
                raise
            raise ExtensionInvalide(f"Extension introuvable : « {nom} ».") from erreur
        routeur = getattr(module, "router", None)
        if not isinstance(routeur, APIRouter):
            raise ExtensionInvalide(f"Extension sans routeur FastAPI : « {nom} ».")
        application.include_router(routeur)
        charges.append(nom)
    return charges
