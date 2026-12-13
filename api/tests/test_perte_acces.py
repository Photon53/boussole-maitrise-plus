# Issue #156 — Recette de la perte d'accès et de la récupération de compte, mode pilote accompagné (Claude)
"""Rejoue chaque ligne du tableau de docs/rgpd/perte-acces.md avec des comptes fictifs : perte simulée,
rétablissement par la bonne personne, ancien accès et ancienne session refusés, nouvel accès accepté, trace au
journal quand elle est prévue. Aucun courriel n'est envoyé : tout passe par une personne habilitée."""

from sqlalchemy import select

from app import admin as cli
from app.security import code_totp
from app.db import models
from app.db.seed import CODES_DEMO
from tests.conftest import connecter_admin, connecter_eleve, connecter_enseignant, corps_connexion, entete
from tests.test_parents import EMAIL, NOUVEAU_MDP, connecter_parent

LINA = 1  # élève de 2NDE-A-DEMO, professeur de démo
PROF, ADMIN, MDP_DEMO = "demo@pkp.test", "admin@pkp.test", "demo-pkp-2026"


def _journal(session, action: str, objet: str, objet_id: int) -> int:
    session.expire_all()
    return len(session.scalars(select(models.JournalAdmin).where(
        models.JournalAdmin.action == action, models.JournalAdmin.objet == objet,
        models.JournalAdmin.objet_id == objet_id)).all())


def _famille(client) -> dict:
    r = client.post("/admin/familles", headers=connecter_admin(client),
                    json={"email": "famille.fictive@example.org", "enfants": [{"prenom": "Zélie", "niveau": "2nde"}]})
    assert r.status_code == 201, r.text
    return r.json()


def _carte(client, identifiant: str, code: str):
    return client.post("/enfants/connexion", json={"identifiant": identifiant, "code_personnel": code})


def _parent_de_famille(client, famille: dict) -> dict:
    provisoire = famille["mot_de_passe_provisoire"]
    jeton = client.post("/parents/connexion", json={"email": famille["email"], "mot_de_passe": provisoire}).json()["jeton"]
    r = client.post("/parents/mot-de-passe", headers=entete(jeton), json={"actuel": provisoire, "nouveau": NOUVEAU_MDP})
    assert r.status_code == 200, r.text
    return entete(r.json()["jeton"])


def _id_prof(session, email: str = PROF) -> int:
    return session.scalar(select(models.Enseignant.id).where(models.Enseignant.email == email))


class TestEleveDUneClasse:
    def test_le_professeur_redonne_un_code(self, client):
        ancienne = connecter_eleve(client)
        r = client.post(f"/enseignants/eleves/{LINA}/code", headers=connecter_enseignant(client))
        assert r.status_code == 200, r.text
        nouveau = r.json()["code"]
        assert client.get("/eleves/moi", headers=ancienne).status_code == 401  # session ouverte fermée
        assert client.post("/eleves/connexion", json=corps_connexion("Lina")).status_code == 401  # ancien code
        assert client.get("/eleves/moi", headers=connecter_eleve(client, code_personnel=nouveau)).status_code == 200

    def test_un_autre_professeur_ne_peut_pas(self, client, fabrique):
        from app.security import hacher_mot_de_passe
        with fabrique() as s:
            s.add(models.Enseignant(nom="Autre", email="autre@pkp.test", mot_de_passe_hash=hacher_mot_de_passe("autre-mdp")))
            s.commit()
        r = client.post(f"/enseignants/eleves/{LINA}/code", headers=connecter_enseignant(client, "autre@pkp.test", "autre-mdp"))
        assert r.status_code == 404
        assert client.post("/eleves/connexion", json=corps_connexion("Lina")).status_code == 200  # rien n'a changé


class TestEnfantDUneFamille:
    def test_l_administrateur_refait_la_carte_et_le_journal_le_note(self, client, session):
        famille = _famille(client)
        carte = famille["cartes"][0]
        r = _carte(client, carte["identifiant"], carte["code"])
        assert r.status_code == 200, r.text
        ancienne = entete(r.json()["jeton"])
        r = client.post(f"/admin/enfants/{carte['id']}/carte", headers=connecter_admin(client))
        assert r.status_code == 200, r.text
        assert r.json()["identifiant"] == carte["identifiant"]  # l'identifiant ne change pas
        assert client.get("/enfants/moi", headers=ancienne).status_code == 401
        assert _carte(client, carte["identifiant"], carte["code"]).status_code == 401
        assert _carte(client, carte["identifiant"], r.json()["code"]).status_code == 200
        assert _journal(session, "nouvelle-carte", "enfant", carte["id"]) == 1

    def test_le_parent_redonne_un_code_a_son_enfant(self, client):
        famille = _famille(client)
        carte = famille["cartes"][0]
        ancienne = entete(_carte(client, carte["identifiant"], carte["code"]).json()["jeton"])
        r = client.post(f"/parents/famille/{carte['id']}/acces", headers=_parent_de_famille(client, famille), json={"code": ""})
        assert r.status_code == 200, r.text
        assert client.get("/enfants/moi", headers=ancienne).status_code == 401
        assert _carte(client, carte["identifiant"], carte["code"]).status_code == 401
        assert _carte(client, carte["identifiant"], r.json()["code"]).status_code == 200

    def test_un_autre_parent_ne_peut_pas(self, client):
        carte = _famille(client)["cartes"][0]
        intrus = connecter_parent(client)  # parent de Lina, sans lien avec Zélie
        assert client.post(f"/parents/famille/{carte['id']}/acces", headers=intrus, json={"code": ""}).status_code == 404
        assert _carte(client, carte["identifiant"], carte["code"]).status_code == 200


class TestParent:
    def test_l_administrateur_reinitialise_et_le_journal_le_note(self, client, session):
        ancienne = connecter_parent(client)
        parent_id = session.scalar(select(models.Parent.id).where(models.Parent.email == EMAIL))
        r = client.post(f"/admin/parents/{parent_id}/reinitialiser", headers=connecter_admin(client))
        assert r.status_code == 200, r.text
        provisoire = r.json()["mot_de_passe_provisoire"]
        assert client.get("/parents/enfants", headers=ancienne).status_code == 401
        assert client.post("/parents/connexion", json={"email": EMAIL, "mot_de_passe": NOUVEAU_MDP}).status_code == 401
        r = client.post("/parents/connexion", json={"email": EMAIL, "mot_de_passe": provisoire})
        assert r.status_code == 200 and r.json()["mdp_provisoire"]
        # Le mot de passe provisoire n'ouvre rien tant qu'il n'est pas changé.
        assert client.get("/parents/enfants", headers=entete(r.json()["jeton"])).status_code == 403
        assert _journal(session, "reinitialiser-mot-de-passe", "parent", parent_id) == 1

    def test_le_professeur_de_tous_ses_enfants_reinitialise(self, client, session):
        ancienne = connecter_parent(client)
        parent_id = session.scalar(select(models.Parent.id).where(models.Parent.email == EMAIL))
        r = client.post(f"/enseignants/parents/{parent_id}/mot-de-passe", headers=connecter_enseignant(client))
        assert r.status_code == 200, r.text
        assert client.get("/parents/enfants", headers=ancienne).status_code == 401
        assert client.post("/parents/connexion", json={"email": EMAIL, "mot_de_passe": NOUVEAU_MDP}).status_code == 401
        r = client.post("/parents/connexion", json={"email": EMAIL, "mot_de_passe": r.json()["mot_de_passe_provisoire"]})
        assert r.status_code == 200 and r.json()["mdp_provisoire"]
        assert client.get("/parents/enfants", headers=entete(r.json()["jeton"])).status_code == 403
        # Limite relevée : cette réinitialisation n'est pas inscrite au journal d'administration.
        assert _journal(session, "reinitialiser-mot-de-passe", "parent", parent_id) == 0


class TestProfesseur:
    def test_l_administrateur_reinitialise_et_le_journal_le_note(self, client, session):
        ancienne = connecter_enseignant(client)
        prof_id = _id_prof(session)
        r = client.post(f"/admin/enseignants/{prof_id}/reinitialiser", headers=connecter_admin(client))
        assert r.status_code == 200, r.text
        provisoire = r.json()["mot_de_passe_provisoire"]
        assert client.get("/enseignants/classes", headers=ancienne).status_code == 401
        assert client.post("/enseignants/connexion", json={"email": PROF, "mot_de_passe": MDP_DEMO}).status_code == 401
        r = client.post("/enseignants/connexion", json={"email": PROF, "mot_de_passe": provisoire})
        assert r.status_code == 200 and r.json()["mdp_provisoire"]
        h = entete(r.json()["jeton"])
        assert client.get("/enseignants/classes", headers=h).status_code == 403  # à changer d'abord
        r = client.post("/enseignants/mot-de-passe", headers=h, json={"actuel": provisoire, "nouveau": NOUVEAU_MDP})
        assert r.status_code == 200, r.text
        assert client.get("/enseignants/classes", headers=entete(r.json()["jeton"])).status_code == 200
        assert _journal(session, "reinitialiser-mot-de-passe", "enseignant", prof_id) == 1


class TestAdministrateur:
    def test_l_exploitant_change_le_mot_de_passe_en_ligne_de_commande(self, client, session):
        ancienne = connecter_admin(client)
        cli.changer_mot_de_passe(session, ADMIN, "un-autre-mot-de-passe-solide")
        assert client.get("/admin/enseignants", headers=ancienne).status_code == 401
        assert client.post("/admin/connexion", json={"email": ADMIN, "mot_de_passe": MDP_DEMO, "code_totp": None}).status_code == 401
        assert client.get("/admin/enseignants", headers=connecter_admin(client, mot_de_passe="un-autre-mot-de-passe-solide")).status_code == 200

    def test_l_exploitant_reconfigure_le_second_facteur(self, client, session):
        cli.configurer_totp(session, ADMIN)
        session.expire_all()
        ancien = session.scalar(select(models.Enseignant.totp_secret).where(models.Enseignant.email == ADMIN))
        ouverte = connecter_admin(client, code_totp=code_totp(ancien))
        cli.configurer_totp(session, ADMIN)  # téléphone perdu : nouveau secret
        session.expire_all()
        nouveau = session.scalar(select(models.Enseignant.totp_secret).where(models.Enseignant.email == ADMIN))
        assert nouveau != ancien
        corps = {"email": ADMIN, "mot_de_passe": MDP_DEMO}
        assert client.post("/admin/connexion", json=corps | {"code_totp": code_totp(ancien)}).status_code == 401
        assert client.post("/admin/connexion", json=corps | {"code_totp": None}).status_code == 401
        assert client.post("/admin/connexion", json=corps | {"code_totp": code_totp(nouveau)}).status_code == 200
        # Limite relevée : la session déjà ouverte reste valide ; l'exploitant change aussi le mot de passe.
        assert client.get("/admin/enseignants", headers=ouverte).status_code == 200
        cli.changer_mot_de_passe(session, ADMIN, "un-autre-mot-de-passe-solide")
        assert client.get("/admin/enseignants", headers=ouverte).status_code == 401


class TestCompteDesactive:
    def test_desactivation_puis_reactivation_journalisees(self, client, session):
        ancienne = connecter_enseignant(client)
        prof_id = _id_prof(session)
        admin = connecter_admin(client)
        assert client.post(f"/admin/enseignants/{prof_id}/activation", headers=admin, json={"actif": False}).status_code == 200
        assert client.get("/enseignants/classes", headers=ancienne).status_code == 401
        assert client.post("/enseignants/connexion", json={"email": PROF, "mot_de_passe": MDP_DEMO}).status_code == 403
        assert client.post("/eleves/connexion", json=corps_connexion("Lina")).status_code == 403  # ses élèves aussi
        assert client.post(f"/admin/enseignants/{prof_id}/activation", headers=admin, json={"actif": True}).status_code == 200
        assert client.get("/enseignants/classes", headers=connecter_enseignant(client)).status_code == 200
        assert _journal(session, "desactiver", "enseignant", prof_id) == 1
        assert _journal(session, "activer", "enseignant", prof_id) == 1
