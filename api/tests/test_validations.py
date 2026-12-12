"""Issue #29 — Validations pédagogiques entre environnements : empreinte, export, rapatriement, levée de protection (Claude)."""

import io
import shutil
from datetime import date, datetime, timezone
from pathlib import Path
from textwrap import dedent

import pytest
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

from app import contenu, validations
from app.contenu import ContenuInvalide, charger, importer
from app.db import models
from app.db.session import creer_moteur
from app.referentiel import StatutValidation

FICHIER = "2nde/tronc-commun/07-test.yaml"
BLOC = """\
chapitre: {code: TEST-CH, niveau: 2nde, parcours: tronc-commun, ordre: 7, titre: Chapitre test}
competences:
- code: TEST-C
  libelle: Compétence test
  questions:
  # Première question
  - code: TEST-C-01
    difficulte: 1
    type: numerique
    enonce: Calculer $1 + 1$.
    solution: '2'
    auteur: Brouillon IA (Claude)
    correction:
      etapes:
      - $1 + 1 = 2$.
      resultat: '2'

  - code: TEST-C-02
    difficulte: 2
    type: qcm
    enonce: "Choix ? A) un  B) deux"
    solution: B
"""
CORRESPONDANCE = "Mme Martin: Prof-maths-01\n"


@pytest.fixture
def demo(session):
    """Base de démonstration : toute la banque du dépôt importée (voir `db_url`)."""
    return session


def ecrire(dossier: Path, texte: str = BLOC) -> Path:
    chemin = dossier / FICHIER
    chemin.parent.mkdir(parents=True, exist_ok=True)
    chemin.write_text(dedent(texte), encoding="utf-8")
    return chemin


def valider_dans_l_instance(session, code: str, statut=StatutValidation.VALIDEE, par="Mme Martin", le=date(2026, 12, 1)):
    """Ce que fait la route POST /admin/contenu/questions/{id}/validation."""
    q = session.scalar(select(models.Question).where(models.Question.code == code))
    q.statut_validation, q.valide_par, q.valide_le = statut, par, le
    q.modifiee_admin_le = datetime.now(timezone.utc)
    session.commit()
    return q


def exporter_csv(session, tmp_path: Path) -> Path:
    tampon = io.StringIO()
    validations.exporter(session, tampon)
    chemin = tmp_path / "export" / "validations.csv"
    chemin.parent.mkdir(exist_ok=True)
    chemin.write_text(tampon.getvalue(), encoding="utf-8")
    return chemin


def rapatrier(tmp_path: Path, export: Path, ecrire_fichiers=True, correspondance=CORRESPONDANCE):
    table = tmp_path / "export" / "noms.yaml"
    table.write_text(correspondance, encoding="utf-8")
    return validations.rapatrier(
        validations.lire_export(export), validations.lire_correspondance(table), tmp_path / "contenu", ecrire=ecrire_fichiers
    )


@pytest.fixture
def instance(session, tmp_path):
    """Dépôt de test importé dans une base : l'instance « pilote »."""
    ecrire(tmp_path / "contenu")
    importer(session, charger(tmp_path / "contenu"))
    return session


class TestEmpreinte:
    def test_meme_empreinte_depuis_le_depot_et_la_base_pour_toute_la_banque(self, demo, tmp_path):
        """Garde-fou : chaque question du dépôt, importée, redonne la même empreinte après export CSV."""
        for q in demo.scalars(select(models.Question).where(models.Question.code.is_not(None))):
            q.statut_validation = StatutValidation.VALIDEE
        demo.flush()
        lignes = validations.lire_export(exporter_csv(demo, tmp_path))
        depot = {q.code: q.empreinte() for _, f in charger() for c in f.competences for q in c.questions}
        differentes = [l.code for l in lignes if l.code in depot and depot[l.code] != l.empreinte]
        assert len(lignes) > 1000 and differentes == []

    def test_insensible_aux_champs_vides_d_un_ancien_format(self):
        assert contenu.empreinte("numerique", " 1 + 1 ", "2", None, {"etapes": ["a"], "erreurs_frequentes": []}, None) == \
            contenu.empreinte("numerique", "1 + 1", "2", None, {"etapes": ["a"]}, {})

    @pytest.mark.parametrize("champ", ["enonce", "solution", "correction", "type"])
    def test_change_avec_le_contenu_relu(self, champ):
        base = {"type_": "numerique", "enonce": "1 + 1", "solution": "2", "forme": None,
                "correction": {"etapes": ["a"]}, "gabarit": None}
        autre = dict(base, **{{"type": "type_"}.get(champ, champ): {"enonce": "1 + 2", "solution": "3",
                                                                     "correction": {"etapes": ["b"]}, "type": "qcm"}[champ]})
        assert contenu.empreinte(**base) != contenu.empreinte(**autre)

    def test_le_depot_ne_porte_aucune_validation_sans_empreinte(self):
        """Une validation du dépôt dit sur quelle version elle porte (#29)."""
        sans = [q.code for _, f in charger() for c in f.competences for q in c.questions
                if q.validation.statut is not StatutValidation.A_VALIDER and q.validation.empreinte is None]
        assert sans == []


class TestRapatriement:
    def test_circuit_complet_pilote_vers_depot_puis_production(self, instance, bases_modeles, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01")
        bilan = rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        assert bilan.reportees == ["TEST-C-01"]

        texte = (tmp_path / "contenu" / FICHIER).read_text(encoding="utf-8")
        assert "Mme Martin" not in texte  # dépôt public : seul le libellé de la table est publié
        assert "      resultat: '2'\n    validation:\n      statut: validee\n      par: \"Prof-maths-01\"\n" \
               "      le: 2026-12-01\n      empreinte: '" in texte
        assert "# Première question" in texte and texte.count("\n\n") == 1  # le reste du fichier est intact

        # « Production » : une autre base, qui reçoit la validation par l'import rejoué au déploiement.
        prod_db = tmp_path / "prod.db"
        shutil.copyfile(bases_modeles[0], prod_db)
        moteur = creer_moteur(f"sqlite:///{prod_db}")
        with sessionmaker(bind=moteur, expire_on_commit=False)() as prod:
            importer(prod, charger(tmp_path / "contenu"))
            q = prod.scalar(select(models.Question).where(models.Question.code == "TEST-C-01"))
            assert (q.statut_validation, q.valide_par, q.valide_le) == (StatutValidation.VALIDEE, "Prof-maths-01", date(2026, 12, 1))
            assert prod.scalar(select(models.Question).where(models.Question.code == "TEST-C-02")).statut_validation \
                is StatutValidation.A_VALIDER
        moteur.dispose()

    def test_l_instance_source_n_est_plus_bloquee_apres_rapatriement(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01")
        rapport = importer(instance, charger(tmp_path / "contenu"))
        assert rapport.protegees == ["TEST-C-01"]  # avant : le dépôt ne porte pas encore la validation

        rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        rapport = importer(instance, charger(tmp_path / "contenu"))
        q = instance.scalar(select(models.Question).where(models.Question.code == "TEST-C-01"))
        assert rapport.liberees == ["TEST-C-01"] and rapport.protegees == []
        assert q.modifiee_admin_le is None and q.statut_validation is StatutValidation.VALIDEE
        assert q.valide_par == "Mme Martin"  # l'instance d'origine garde le vrai nom, déploiement après déploiement
        importer(instance, charger(tmp_path / "contenu"))
        assert q.valide_par == "Mme Martin" and str(importer(instance, charger(tmp_path / "contenu"))).startswith("Aucun")

    def test_une_autre_modification_de_l_ihm_garde_la_protection(self, instance, tmp_path):
        q = valider_dans_l_instance(instance, "TEST-C-01")
        rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        q.difficulte = 3
        instance.commit()
        rapport = importer(instance, charger(tmp_path / "contenu"))
        assert rapport.protegees == ["TEST-C-01"] and q.difficulte == 3

    def test_idempotent(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01")
        export = exporter_csv(instance, tmp_path)
        rapatrier(tmp_path, export)
        avant = (tmp_path / "contenu" / FICHIER).read_text(encoding="utf-8")
        bilan = rapatrier(tmp_path, export)
        assert bilan.deja_a_jour == ["TEST-C-01"] and bilan.reportees == []
        assert (tmp_path / "contenu" / FICHIER).read_text(encoding="utf-8") == avant

    def test_simulation_n_ecrit_rien(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01")
        avant = (tmp_path / "contenu" / FICHIER).read_text(encoding="utf-8")
        assert rapatrier(tmp_path, exporter_csv(instance, tmp_path), ecrire_fichiers=False).reportees == ["TEST-C-01"]
        assert (tmp_path / "contenu" / FICHIER).read_text(encoding="utf-8") == avant

    def test_contenu_modifie_sur_l_instance_en_conflit(self, instance, tmp_path):
        q = valider_dans_l_instance(instance, "TEST-C-01")
        q.enonce = "Calculer $1 + 1$ de tête."
        instance.commit()
        avant = (tmp_path / "contenu" / FICHIER).read_text(encoding="utf-8")
        bilan = rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        assert bilan.conflits_contenu == ["TEST-C-01"] and bilan.reportees == []
        assert (tmp_path / "contenu" / FICHIER).read_text(encoding="utf-8") == avant

    def test_validateur_sans_correspondance_bloque(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01", par="M. Inconnu")
        bilan = rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        assert bilan.noms_sans_correspondance == {"M. Inconnu": ["TEST-C-01"]} and bilan.reportees == []

    def test_a_corriger_reporte_et_validation_existante_respectee(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-02", statut=StatutValidation.A_CORRIGER)
        export = exporter_csv(instance, tmp_path)
        assert rapatrier(tmp_path, export).reportees == ["TEST-C-02"]
        valider_dans_l_instance(instance, "TEST-C-02", le=date(2026, 12, 5))
        assert rapatrier(tmp_path, exporter_csv(instance, tmp_path)).conflits_validation == ["TEST-C-02"]

    def test_regle_e02_controlee_avant_ecriture(self, instance, tmp_path):
        """TEST-C-02 n'a ni auteur ni correction dans le dépôt : refusée seule, sans annuler TEST-C-01."""
        valider_dans_l_instance(instance, "TEST-C-01")
        valider_dans_l_instance(instance, "TEST-C-02")
        bilan = rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        assert bilan.reportees == ["TEST-C-01"] and list(bilan.refusees) == ["TEST-C-02"]
        charger(tmp_path / "contenu")

    def test_libelle_identique_a_l_auteur_refuse(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01")
        bilan = rapatrier(tmp_path, exporter_csv(instance, tmp_path), correspondance="Mme Martin: Brouillon IA (Claude)\n")
        assert "l'auteur" in bilan.refusees["TEST-C-01"]

    def test_correspondance_en_double_refusee(self, tmp_path):
        table = tmp_path / "noms.yaml"
        table.write_text("Martin: Prof-01\nmartin: Prof-02\n", encoding="utf-8")
        with pytest.raises(validations.ExportInvalide, match="deux fois"):
            validations.lire_correspondance(table)

    def test_derniere_question_d_un_fichier_sans_fin_de_ligne(self, session, tmp_path):
        texte = dedent(BLOC).replace("solution: B\n", "solution: B\n    auteur: M. Durand\n    correction: {etapes: [B]}")
        assert not texte.endswith("\n")
        (tmp_path / "contenu" / FICHIER).parent.mkdir(parents=True)
        (tmp_path / "contenu" / FICHIER).write_text(texte, encoding="utf-8")
        importer(session, charger(tmp_path / "contenu"))
        valider_dans_l_instance(session, "TEST-C-02")
        assert rapatrier(tmp_path, exporter_csv(session, tmp_path)).reportees == ["TEST-C-02"]
        [(_, f)] = charger(tmp_path / "contenu")
        assert f.competences[0].questions[1].validation.par == "Prof-maths-01"

    def test_correction_modifiee_dans_l_ihm_avec_cles_nulles_liberee(self, instance, tmp_path):
        q = valider_dans_l_instance(instance, "TEST-C-01")
        q.correction = {**q.correction, "rappel": None, "erreurs_frequentes": []}  # forme enregistrée par l'IHM
        instance.commit()
        rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        assert importer(instance, charger(tmp_path / "contenu")).liberees == ["TEST-C-01"]

    def test_inconnue_et_incomplete(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01", par=None)
        export = exporter_csv(instance, tmp_path)
        export.write_text(export.read_text(encoding="utf-8").replace("TEST-C-01", "TEST-C-99"), encoding="utf-8")
        assert rapatrier(tmp_path, export).inconnues == ["TEST-C-99"]
        valider_dans_l_instance(instance, "TEST-C-02", par=None)
        assert rapatrier(tmp_path, exporter_csv(instance, tmp_path)).incompletes == ["TEST-C-01", "TEST-C-02"]


class TestGardeFous:
    def test_contenu_modifie_apres_validation_refuse_par_la_verification(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01")
        rapatrier(tmp_path, exporter_csv(instance, tmp_path))
        chemin = tmp_path / "contenu" / FICHIER
        chemin.write_text(chemin.read_text(encoding="utf-8").replace("Calculer $1 + 1$.", "Calculer $1 + 1$ vite."), encoding="utf-8")
        with pytest.raises(ContenuInvalide) as exc:
            charger(tmp_path / "contenu")
        assert "contenu modifié depuis la relecture" in "\n".join(exc.value.erreurs)

    def test_export_en_double_refuse(self, instance, tmp_path):
        valider_dans_l_instance(instance, "TEST-C-01")
        export = exporter_csv(instance, tmp_path)
        lignes = export.read_text(encoding="utf-8").splitlines()
        export.write_text("\n".join([*lignes, lignes[1]]) + "\n", encoding="utf-8")
        with pytest.raises(validations.ExportInvalide, match="plusieurs fois"):
            validations.lire_export(export)

    def test_export_sans_colonne_refuse(self, tmp_path):
        export = tmp_path / "v.csv"
        export.write_text("code,statut_validation\nTEST-C-01,validee\n", encoding="utf-8")
        with pytest.raises(validations.ExportInvalide, match="colonnes absentes"):
            validations.lire_export(export)

    def test_export_en_lecture_seule(self, instance, tmp_path):
        q = valider_dans_l_instance(instance, "TEST-C-01")
        avant = (q.statut_validation, q.valide_par, q.modifiee_admin_le)
        exporter_csv(instance, tmp_path)
        instance.expire_all()
        q = instance.scalar(select(models.Question).where(models.Question.code == "TEST-C-01"))
        assert (q.statut_validation, q.valide_par, q.modifiee_admin_le.replace(tzinfo=None)) == \
            (avant[0], avant[1], avant[2].replace(tzinfo=None))
