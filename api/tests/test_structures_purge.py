# Issue #288 — Purge d'une association en deux temps, RGPD-5 (Claude)
"""Export, quarantaine de 30 jours (rien n'est supprimé, tout se rétablit), puis suppression définitive validée par
un super administrateur. Même monde que `test_structures_roles` : association de départ (démo) et « asso-b »."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.db import models
from tests.test_structures_export import _zoe_dans_l_association_de_depart
from tests.test_structures_roles import MDP, monde  # noqa: F401 — fixture partagée

OK = {"confirmation": "asso-b"}


def _exporter(client, monde):
    assert client.get("/admin/structures/asso-b/export", headers=monde["sup"]).status_code == 200


def _quarantaine(client, monde):
    _exporter(client, monde)
    r = client.post("/admin/structures/asso-b/quarantaine", headers=monde["sup"], json=OK)
    assert r.status_code == 200, r.text
    return r.json()


def _vieillir(session, jours=31):
    s = session.get(models.Structure, "asso-b")
    s.quarantaine_le = datetime.now(UTC) - timedelta(days=jours)
    session.commit()


def _compte(session, email):
    return session.scalar(select(models.Enseignant).where(models.Enseignant.email == email))


class TestQuarantaine:
    def test_export_exige_d_abord(self, client, monde):
        r = client.post("/admin/structures/asso-b/quarantaine", headers=monde["sup"], json=OK)
        assert r.status_code == 409 and "Exportez" in r.json()["detail"]

    def test_code_a_ressaisir(self, client, monde):
        _exporter(client, monde)
        r = client.post("/admin/structures/asso-b/quarantaine", headers=monde["sup"], json={"confirmation": "asso-a"})
        assert r.status_code == 422

    def test_reserve_au_super_administrateur(self, client, monde):
        for qui in ("admin_b", "gestion_b"):
            assert client.post("/admin/structures/asso-b/quarantaine", headers=monde[qui], json=OK).status_code == 403
            assert client.post("/admin/structures/asso-b/purge", headers=monde[qui], json=OK).status_code == 403

    def test_met_a_l_ecart_sans_rien_supprimer(self, client, session, monde):
        vue = _quarantaine(client, monde)
        assert vue["active"] is False and vue["quarantaine_le"] and vue["suppression_possible_le"]
        session.expire_all()
        classe = session.get(models.Classe, monde["classe_b"])
        assert classe.archivee_le is not None
        assert session.get(models.Enfant, monde["enfant_b"]).bloque_le is not None
        assert session.get(models.Parent, monde["parent_b"]).bloque_le is not None
        assert not _compte(session, "prof-b@x.test").actif
        # L'association de départ n'est pas touchée.
        assert session.get(models.Classe, monde["classe_a"]).archivee_le is None
        assert session.get(models.Enfant, monde["enfant_a"]).bloque_le is None
        # Plus d'accès : professeur de B et administrateur de B refusés.
        assert client.post("/enseignants/connexion", json={"email": "prof-b@x.test", "mot_de_passe": MDP}).status_code != 200
        assert client.get("/admin/classes", headers=monde["admin_b"]).status_code in (401, 403)

    def test_reactivation_directe_refusee(self, client, monde):
        _quarantaine(client, monde)
        r = client.patch("/admin/structures/asso-b", headers=monde["sup"], json={"active": True})
        assert r.status_code == 409

    def test_levee_retablit_a_l_identique(self, client, session, monde):
        _quarantaine(client, monde)
        r = client.post("/admin/structures/asso-b/quarantaine/levee", headers=monde["sup"], json=OK)
        assert r.status_code == 200, r.text
        assert r.json()["active"] is True and r.json()["quarantaine_le"] is None
        session.expire_all()
        assert session.get(models.Classe, monde["classe_b"]).archivee_le is None
        assert session.get(models.Enfant, monde["enfant_b"]).bloque_le is None
        assert session.get(models.Parent, monde["parent_b"]).bloque_le is None
        assert _compte(session, "prof-b@x.test").actif
        assert client.post("/enseignants/connexion", json={"email": "prof-b@x.test", "mot_de_passe": MDP}).status_code == 200


class TestSuppressionDefinitive:
    def test_refusee_sans_quarantaine_ou_avant_30_jours(self, client, session, monde):
        r = client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json=OK)
        assert r.status_code == 409
        _quarantaine(client, monde)
        r = client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json=OK)
        assert r.status_code == 409 and "Quarantaine en cours" in r.json()["detail"]
        assert session.get(models.Classe, monde["classe_b"]) is not None

    def test_supprime_ce_qui_n_appartient_qu_a_elle(self, client, session, monde):
        _zoe_dans_l_association_de_depart(client, monde)  # famille-b a aussi un enfant dans l'association de départ
        _quarantaine(client, monde)
        _vieillir(session)
        assert client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json={"confirmation": "x"}).status_code == 422
        r = client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json=OK)
        assert r.status_code == 200, r.text
        rapport = r.json()
        assert rapport["classes"] == 1 and rapport["enfants_supprimes"] == 1
        session.expire_all()
        assert session.get(models.Classe, monde["classe_b"]) is None
        assert session.get(models.Enfant, monde["enfant_b"]) is None
        # Famille partagée : elle reste, avec son enfant de l'association de départ.
        assert session.get(models.Parent, monde["parent_b"]) is not None
        for email in ("prof-b@x.test", "admin-b@x.test", "gestion-b@x.test"):
            assert _compte(session, email) is None, email
        # L'association de départ et le super administrateur restent.
        assert session.get(models.Classe, monde["classe_a"]) is not None
        assert session.get(models.Enfant, monde["enfant_a"]) is not None
        s = session.get(models.Structure, "asso-b")
        assert s.purgee_le is not None and not s.active and s.quarantaine_etat is None
        journal = client.get("/admin/journal", headers=monde["sup"], params={"objet": "structure"}).json()["elements"]
        assert any(e["action"] == "purger" and e["structure_code"] == "asso-b" for e in journal)
        # Plus rien à lever ni à purger.
        assert client.post("/admin/structures/asso-b/quarantaine/levee", headers=monde["sup"], json=OK).status_code == 409
        assert client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json=OK).status_code == 409

    @pytest.mark.parametrize("jours", [29])
    def test_un_jour_trop_tot(self, client, session, monde, jours):
        _quarantaine(client, monde)
        _vieillir(session, jours)
        assert client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json=OK).status_code == 409


class TestCasPartages:
    def test_professeur_avec_une_classe_ailleurs_jamais_desactive(self, client, session, monde):
        """Membre seulement de B, mais titulaire d'une classe de l'association de départ : ses élèves de A gardent
        leur professeur actif ; à la purge, il est seulement détaché de B."""
        prof = _compte(session, "prof-b@x.test")
        classe_a = session.get(models.Classe, monde["classe_a"])
        classe_a.enseignant_id = prof.id
        session.commit()
        _quarantaine(client, monde)
        session.expire_all()
        assert _compte(session, "prof-b@x.test").actif
        _vieillir(session)
        assert client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json=OK).status_code == 200
        session.expire_all()
        prof = _compte(session, "prof-b@x.test")
        assert prof is not None and prof.actif and session.get(models.Classe, monde["classe_a"]) is not None

    def test_levee_ne_debloque_pas_une_suspension_posee_ensuite(self, client, session, monde):
        _quarantaine(client, monde)
        enfant = session.get(models.Enfant, monde["enfant_b"])
        enfant.bloque_le = datetime.now(UTC) + timedelta(minutes=5)  # suspension décidée après, pour une autre raison
        session.commit()
        assert client.post("/admin/structures/asso-b/quarantaine/levee", headers=monde["sup"], json=OK).status_code == 200
        session.expire_all()
        assert session.get(models.Enfant, monde["enfant_b"]).bloque_le is not None
        assert session.get(models.Parent, monde["parent_b"]).bloque_le is None

    def test_export_ancien_refuse(self, client, session, monde):
        _exporter(client, monde)
        for entree in session.scalars(select(models.JournalAdmin).where(models.JournalAdmin.action == "exporter")):
            entree.le = datetime.now(UTC) - timedelta(days=8)
        session.commit()
        r = client.post("/admin/structures/asso-b/quarantaine", headers=monde["sup"], json=OK)
        assert r.status_code == 409 and "moins de 7 jours" in r.json()["detail"]
