# Issue #288 — Export et simulation de purge par association (Claude)
"""RGPD-4 : le super administrateur exporte les données d'une association et simule sa purge, sans rien supprimer.
Même monde que `test_structures_roles` : association de départ (démo) et « asso-b »."""

import json

from sqlalchemy import func, select

from app.db import models
from tests.test_structures_roles import monde  # noqa: F401 — fixture partagée


def _export(client, h, code="asso-b"):
    r = client.get(f"/admin/structures/{code}/export", headers=h)
    assert r.status_code == 200, r.text
    assert "attachment" in r.headers["content-disposition"]
    return r.json()


def _zoe_dans_l_association_de_depart(client, monde):
    """La famille de B inscrit aussi un enfant dans l'association de départ : famille partagée."""
    sup = monde["sup"]
    r = client.post("/admin/familles", headers=sup, json={"email": "famille-b@x.test", "enfants": [{"prenom": "Zoé", "niveau": "2nde"}]})
    zoe = r.json()["cartes"][0]["id"]
    assert client.post(f"/admin/classes/{monde['classe_a']}/enfants", headers=sup, json={"enfant_ids": [zoe]}).status_code == 200


class TestExport:
    def test_contient_l_equipe_les_classes_les_eleves_et_les_familles_de_l_association(self, client, monde):
        d = _export(client, monde["sup"])
        assert d["association"]["code"] == "asso-b"
        assert {e["email"] for e in d["equipe"]} == {"prof-b@x.test", "admin-b@x.test", "gestion-b@x.test"}
        assert {r for e in d["equipe"] for r in e["roles"]} == {"professeur", "admin", "gestionnaire"}
        (classe,) = d["classes"]
        assert [e["eleve"]["prenom"] for e in classe["eleves"]] == ["Bérénice"]
        assert "seances" in classe["eleves"][0]
        assert [f["email"] for f in d["familles"]] == ["famille-b@x.test"]

    def test_rien_d_une_autre_association_ni_aucun_secret(self, client, monde):
        _zoe_dans_l_association_de_depart(client, monde)
        texte = json.dumps(_export(client, monde["sup"]), ensure_ascii=False)
        for interdit in ("Zoé", "Amandine", "famille-a@x.test", "demo@pkp.test", "code_hash", "mot_de_passe_hash", "totp"):
            assert interdit not in texte, interdit

    def test_reserve_au_super_administrateur_et_journalise(self, client, monde):
        for qui in ("admin_b", "gestion_b"):
            assert client.get("/admin/structures/asso-b/export", headers=monde[qui]).status_code == 403
        assert client.get("/admin/structures/inconnue/export", headers=monde["sup"]).status_code == 404
        _export(client, monde["sup"])
        journal = client.get("/admin/journal", headers=monde["sup"], params={"objet": "structure"}).json()["elements"]
        assert any(e["action"] == "exporter" and e["structure_code"] == "asso-b" for e in journal)


class TestSimulationDePurge:
    def _simuler(self, client, h, code="asso-b"):
        r = client.get(f"/admin/structures/{code}/purge/simulation", headers=h)
        assert r.status_code == 200, r.text
        return r.json()

    def test_compte_ce_qui_serait_supprime_sans_rien_supprimer(self, client, session, monde):
        avant = session.scalar(select(func.count(models.Classe.id)))
        r = self._simuler(client, monde["sup"])
        assert r["simulation"] is True
        assert r["supprimes"]["classes"] == 1 and r["supprimes"]["inscriptions_eleves"] == 1
        assert r["supprimes"]["enfants_inscrits_seulement_ici"] == 1 and r["supprimes"]["familles_seulement_ici"] == 1
        assert r["a_decider"]["membres_seulement_ici"] == 3
        session.expire_all()
        assert session.scalar(select(func.count(models.Classe.id))) == avant  # rien n'est supprimé

    def test_famille_partagee_seulement_detachee(self, client, monde):
        _zoe_dans_l_association_de_depart(client, monde)
        r = self._simuler(client, monde["sup"])
        assert r["detaches"]["familles_aussi_ailleurs"] == 1 and r["supprimes"]["familles_seulement_ici"] == 0

    def test_reservee_au_super_administrateur(self, client, monde):
        for qui in ("admin_b", "gestion_b"):
            assert client.get("/admin/structures/asso-b/purge/simulation", headers=monde[qui]).status_code == 403
