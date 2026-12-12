<!-- Issue #183 — Notice de confidentialité de Boussole Maîtrise+ (Claude) -->

# Notice de confidentialité — texte déplacé

Depuis la PR de l'acceptation à la première connexion (#183, RGPD-6 bis), le texte affiché aux utilisateurs est
**[`web/src/charte/confidentialite.md`](../../web/src/charte/confidentialite.md)** : une seule source, publiée telle quelle sur la page
« Charte et confidentialité » (`/charte`). Le corriger là, puis changer `PKP_CHARTE_VERSION` pour redemander
l'acceptation.

Les valeurs entre doubles accolades (`{{responsable}}`, `{{contact}}`, `{{hebergement}}`) viennent de la
configuration du serveur (`PKP_CHARTE_RESPONSABLE`, `PKP_CHARTE_CONTACT`, `PKP_CHARTE_HEBERGEMENT`), renseignée hors
de ce dépôt public.

**À décider / compléter** : identité et contact ; région d'hébergement exacte de chaque environnement ;
prestataires de paiement et d'e-mails (projet Soutien scolaire) ; date d'effet.
