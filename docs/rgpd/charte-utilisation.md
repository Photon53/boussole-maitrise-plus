<!-- Issue #183 — Charte d'utilisation de Boussole Maîtrise+ (Claude) -->

# Charte d'utilisation — texte déplacé

Depuis la PR de l'acceptation à la première connexion (#183, RGPD-6 bis), le texte affiché aux utilisateurs est
**[`web/src/charte/charte.md`](../../web/src/charte/charte.md)** : une seule source, publiée telle quelle sur la page
« Charte et confidentialité » (`/charte`). Le corriger là, puis changer `PKP_CHARTE_VERSION` pour redemander
l'acceptation.

Les valeurs entre doubles accolades (`{{responsable}}`, `{{contact}}`, `{{hebergement}}`) viennent de la
configuration du serveur (`PKP_CHARTE_RESPONSABLE`, `PKP_CHARTE_CONTACT`, `PKP_CHARTE_HEBERGEMENT`), renseignée hors
de ce dépôt public.

**À décider par le propriétaire** : contact d'assistance ; délai de contestation ; présentation du résumé à
l'élève à chaque nouvelle version ou une seule fois.
