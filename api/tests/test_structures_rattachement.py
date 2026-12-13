# Issue #288 — Rattachement de chaque élève et choix à la suppression d'une association, RGPD-5 bis (Claude)
"""Chaque enfant a une structure (« online » tant qu'il n'est inscrit nulle part) ; à la purge d'une association, le
super administrateur garde tout, rien ou une partie des professeurs, élèves et parents qui n'appartenaient qu'à elle.
Même monde que `test_structures_purge` : association de départ (démo) et « asso-b »."""

from sqlalchemy import select

from app.db import models
from app.security import generer_code_eleve, hacher_code_eleve
from tests.test_structures_purge import OK, _compte, _quarantaine, _vieillir
from tests.test_structures_roles import monde  # noqa: F401 — fixture partagée

CHOIX = "/admin/structures/asso-b/quarantaine/choix"
TOUS = ("professeurs", "enfants", "eleves", "eleves_anglais", "parents")


def _eleve_sans_carte(session, monde) -> tuple[int, int, str]:
    """Célia, élève de la classe de B sans carte de famille, avec un parent rattaché par son professeur."""
    code = generer_code_eleve()
    eleve = models.Eleve(prenom="Célia", classe_id=monde["classe_b"], code_hash=hacher_code_eleve(code))
    parent = models.Parent(email="parent-celia@x.test", mot_de_passe_hash="x", mdp_provisoire=True)
    parent.enfants.append(eleve)
    session.add_all([eleve, parent])
    session.commit()
    return eleve.id, parent.id, code


def _ids(vue: dict, cle: str) -> set[int]:
    return {c["id"] for c in vue["candidats"][cle]}


def _purger(client, session, monde) -> dict:
    """Vieillit la quarantaine de 31 jours, suspensions qu'elle a posées comprises (même horodatage)."""
    s = session.get(models.Structure, "asso-b")
    pose = s.quarantaine_le
    _vieillir(session)
    for modele in (models.Enfant, models.Parent):
        for o in session.scalars(select(modele).where(modele.bloque_le == pose)):
            o.bloque_le = session.get(models.Structure, "asso-b").quarantaine_le
    session.commit()
    r = client.post("/admin/structures/asso-b/purge", headers=monde["sup"], json=OK)
    assert r.status_code == 200, r.text
    session.expire_all()
    return r.json()


class TestRattachement:
    def test_chaque_enfant_a_une_structure(self, client, session, monde):
        assert session.get(models.Enfant, monde["enfant_b"]).structure_code == "asso-b"
        assert session.get(models.Enfant, monde["enfant_a"]).structure_code == "principale"
        r = client.post("/admin/familles", headers=monde["sup"],
                        json={"email": "seule@x.test", "enfants": [{"prenom": "Inès", "niveau": "2nde"}]})
        assert session.get(models.Enfant, r.json()["cartes"][0]["id"]).structure_code == "online"

    def test_une_seconde_inscription_ne_change_pas_la_structure(self, client, session, monde):
        r = client.post(f"/admin/classes/{monde['classe_b']}/enfants", headers=monde["sup"], json={"enfant_ids": [monde["enfant_a"]]})
        assert r.status_code == 200, r.text
        session.expire_all()
        assert session.get(models.Enfant, monde["enfant_a"]).structure_code == "principale"

    def test_le_gestionnaire_d_une_association_y_rattache_les_enfants_crees(self, client, session, monde):
        r = client.post("/admin/familles", headers=monde["gestion_b"],
                        json={"email": "nouvelle-b@x.test", "enfants": [{"prenom": "Noé", "niveau": "2nde"}]})
        assert r.status_code == 201, r.text
        assert session.get(models.Enfant, r.json()["cartes"][0]["id"]).structure_code == "asso-b"

    def test_la_structure_online_ne_se_supprime_pas(self, client, monde):
        assert client.get("/admin/structures/online/export", headers=monde["sup"]).status_code == 200
        r = client.post("/admin/structures/online/quarantaine", headers=monde["sup"], json={"confirmation": "online"})
        assert r.status_code == 409 and "online" in r.json()["detail"]


class TestChoix:
    def test_seulement_en_quarantaine_et_pour_le_super_administrateur(self, client, monde):
        assert client.get(CHOIX, headers=monde["sup"]).status_code == 409
        _quarantaine(client, monde)
        assert client.get(CHOIX, headers=monde["admin_b"]).status_code in (401, 403)

    def test_candidats_puis_choix_journalise(self, client, session, monde):
        celia, parent_celia, _ = _eleve_sans_carte(session, monde)
        _quarantaine(client, monde)
        vue = client.get(CHOIX, headers=monde["sup"]).json()
        libelles = " ".join(c["libelle"] for c in vue["candidats"]["professeurs"])
        assert all(e in libelles for e in ("prof-b@x.test", "admin-b@x.test", "gestion-b@x.test"))
        assert _ids(vue, "enfants") == {monde["enfant_b"]} and _ids(vue, "eleves") == {celia}
        assert _ids(vue, "parents") == {monde["parent_b"], parent_celia}
        assert all(not v for v in vue["gardes"].values())  # par défaut, personne n'est gardé
        # Un compte de l'association de départ ne peut pas être « gardé » : il n'est pas concerné.
        assert client.put(CHOIX, headers=monde["sup"], json={"enfants": [monde["enfant_a"]]}).status_code == 422
        r = client.put(CHOIX, headers=monde["sup"], json={"enfants": [monde["enfant_b"]]})
        assert r.status_code == 200 and r.json()["gardes"]["enfants"] == [monde["enfant_b"]]
        journal = client.get("/admin/journal", headers=monde["sup"], params={"objet": "structure"}).json()["elements"]
        assert any(e["action"] == "choisir-gardes" for e in journal)

    def test_levee_oublie_le_choix(self, client, monde):
        _quarantaine(client, monde)
        client.put(CHOIX, headers=monde["sup"], json={"enfants": [monde["enfant_b"]]})
        assert client.post("/admin/structures/asso-b/quarantaine/levee", headers=monde["sup"], json=OK).status_code == 200
        _quarantaine(client, monde)
        assert client.get(CHOIX, headers=monde["sup"]).json()["gardes"]["enfants"] == []


class TestPurgeAvecChoix:
    def test_tout_garder(self, client, session, monde):
        celia, parent_celia, code_celia = _eleve_sans_carte(session, monde)
        _quarantaine(client, monde)
        vue = client.get(CHOIX, headers=monde["sup"]).json()
        assert client.put(CHOIX, headers=monde["sup"], json={k: sorted(_ids(vue, k)) for k in TOUS}).status_code == 200
        rapport = _purger(client, session, monde)
        assert rapport["enfants_supprimes"] == 0 and rapport["enfants_gardes"] == 1 and rapport["eleves_gardes"] == 1
        assert rapport["comptes_supprimes"] == 0 and rapport["professeurs_gardes"] == 3 and rapport["parents_supprimes"] == 0
        # Professeur gardé : sa propre structure de professeur indépendant, avec l'offre de B ; actif.
        prof = _compte(session, "prof-b@x.test")
        (m,) = prof.appartenances
        independante = session.get(models.Structure, m.structure_code)
        assert prof.actif and independante.type == "independant" and independante.offre
        # Enfant gardé : rattaché à « online », débloqué, son travail de B dans ses archives.
        bere = session.get(models.Enfant, monde["enfant_b"])
        assert bere.structure_code == "online" and bere.bloque_le is None
        (archive,) = session.scalars(select(models.ArchiveInscription).where(models.ArchiveInscription.enfant_id == bere.id))
        assert archive.structure_code == "asso-b"
        assert session.get(models.Parent, monde["parent_b"]).bloque_le is None
        # Élève sans carte gardé : devient un enfant « online », garde son code, reste lié à son parent gardé.
        celia_enfant = session.scalar(select(models.Enfant).where(models.Enfant.prenom == "Célia"))
        assert celia_enfant.structure_code == "online" and session.get(models.Eleve, celia) is None
        assert [p.id for p in celia_enfant.parents] == [parent_celia]
        r = client.post("/enfants/connexion", json={"identifiant": celia_enfant.identifiant, "code_personnel": code_celia})
        assert r.status_code == 200, r.text

    def test_garder_une_partie(self, client, session, monde):
        """L'enfant gardé sans son parent : le parent est supprimé, l'enfant reste « online »."""
        _quarantaine(client, monde)
        assert client.put(CHOIX, headers=monde["sup"], json={"enfants": [monde["enfant_b"]]}).status_code == 200
        rapport = _purger(client, session, monde)
        assert rapport["parents_supprimes"] == 1 and rapport["comptes_supprimes"] == 3
        assert session.get(models.Parent, monde["parent_b"]) is None
        assert session.get(models.Enfant, monde["enfant_b"]).structure_code == "online"

    def test_enfant_detache_change_de_structure_et_garde_son_travail(self, client, session, monde):
        """Amandine (association de départ) aussi inscrite dans B, rattachée à B : elle repasse à sa structure restante."""
        assert client.post(f"/admin/classes/{monde['classe_b']}/enfants", headers=monde["sup"],
                           json={"enfant_ids": [monde["enfant_a"]]}).status_code == 200
        amandine = session.get(models.Enfant, monde["enfant_a"])
        amandine.structure_code = "asso-b"
        session.commit()
        _quarantaine(client, monde)
        _purger(client, session, monde)
        amandine = session.get(models.Enfant, monde["enfant_a"])
        assert amandine.structure_code == "principale"
        archives = session.scalars(select(models.ArchiveInscription).where(models.ArchiveInscription.enfant_id == amandine.id)).all()
        assert [a.structure_code for a in archives] == ["asso-b"]


class TestCasLimites:
    """Suites de la relecture indépendante."""

    def test_parent_d_un_enfant_non_inscrit_ailleurs_jamais_supprime(self, client, session, monde):
        """La famille de B a aussi un enfant inscrit nulle part (« online ») : elle n'est pas candidate et reste."""
        r = client.post(f"/admin/parents/{monde['parent_b']}/famille", headers=monde["sup"], json={"prenom": "Hugo", "niveau": "2nde"})
        hugo = r.json()["id"]
        assert session.get(models.Enfant, hugo).structure_code == "online"
        _quarantaine(client, monde)
        assert monde["parent_b"] not in _ids(client.get(CHOIX, headers=monde["sup"]).json(), "parents")
        rapport = _purger(client, session, monde)
        assert rapport["parents_supprimes"] == 0
        parent = session.get(models.Parent, monde["parent_b"])
        assert parent is not None and [f.id for f in parent.famille] == [hugo] and parent.bloque_le is None

    def test_enfant_rattache_sans_classe_purge_avec_l_association(self, client, session, monde):
        r = client.post("/admin/familles", headers=monde["gestion_b"],
                        json={"email": "sans-classe-b@x.test", "enfants": [{"prenom": "Noé", "niveau": "2nde"}]})
        noe = r.json()["cartes"][0]["id"]
        _quarantaine(client, monde)
        vue = client.get(CHOIX, headers=monde["sup"]).json()
        assert noe in _ids(vue, "enfants") and r.json()["parent_id"] in _ids(vue, "parents")
        session.expire_all()
        assert session.get(models.Enfant, noe).bloque_le is not None
        _purger(client, session, monde)
        assert session.get(models.Enfant, noe) is None
        assert session.get(models.Parent, r.json()["parent_id"]) is None

    def test_eleve_inscrit_dans_deux_classes_reliees_converti_une_fois(self, client, session, monde):
        celia, _, code = _eleve_sans_carte(session, monde)
        r = client.post("/admin/classes", headers=monde["sup"],
                        json={"niveau": "2nde", "enseignant_id": monde["prof_b"], "structure": "asso-b", "parcours": "excellence"})
        assert r.status_code == 201, r.text
        autre = models.Eleve(prenom="Célia", classe_id=r.json()["id"], code_hash=session.get(models.Eleve, celia).code_hash,
                             groupe_id=celia)
        session.get(models.Eleve, celia).groupe_id = celia
        session.add(autre)
        session.commit()
        _quarantaine(client, monde)
        vue = client.get(CHOIX, headers=monde["sup"]).json()
        assert _ids(vue, "eleves") == {celia}
        assert client.put(CHOIX, headers=monde["sup"], json={"eleves": [celia]}).status_code == 200
        _purger(client, session, monde)
        (enfant,) = session.scalars(select(models.Enfant).where(models.Enfant.prenom == "Célia")).all()
        archives = session.scalars(select(models.ArchiveInscription).where(models.ArchiveInscription.enfant_id == enfant.id)).all()
        assert len(archives) == 2


def test_la_simulation_tient_compte_du_choix(client, session, monde):
    _quarantaine(client, monde)
    simulation = "/admin/structures/asso-b/purge/simulation"
    avant = client.get(simulation, headers=monde["sup"]).json()["choix"]
    assert avant["professeurs"] == {"gardes": 0, "supprimes": 3} and avant["eleves"] == {"gardes": 0, "supprimes": 1}
    client.put(CHOIX, headers=monde["sup"], json={"enfants": [monde["enfant_b"]]})
    apres = client.get(simulation, headers=monde["sup"]).json()["choix"]
    assert apres["eleves"] == {"gardes": 1, "supprimes": 0} and apres["parents"] == {"gardes": 0, "supprimes": 1}
    assert _purger(client, session, monde)["enfants_gardes"] == 1  # la purge fait ce que la simulation annonçait
