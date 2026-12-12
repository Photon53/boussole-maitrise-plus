"""Issue #73 — Relecture externe : lot Excel + PDF depuis un même instantané, réimport contrôlé des avis (Claude)."""

import zipfile
from io import BytesIO

import pytest
from openpyxl import load_workbook
from pypdf import PdfReader
from sqlalchemy import func, select

from app import relecture
from app.db import models
from app.referentiel import StatutValidation
from tests.conftest import connecter_admin, connecter_enseignant

MIME_XLSX = relecture.MIME_XLSX
FILTRE = {"q": "1RE-SUI-TERME"}  # une compétence : quelques questions


def exporter(client, admin, filtres=FILTRE):
    r = client.post("/admin/relecture/lots", headers=admin, json=filtres)
    assert r.status_code == 200, r.text
    z = zipfile.ZipFile(BytesIO(r.content))
    lot = r.headers["X-Lot-Relecture"]
    assert sorted(z.namelist()) == sorted([f"{lot}.xlsx", f"{lot}.pdf", "LISEZMOI.txt"])
    return lot, z.read(f"{lot}.xlsx"), z.read(f"{lot}.pdf")


def lignes(xlsx: bytes) -> list[dict]:
    ws = load_workbook(BytesIO(xlsx))[relecture.FEUILLE]
    entetes = [c.value for c in ws[1]]
    return [dict(zip(entetes, (c.value for c in ligne))) for ligne in ws.iter_rows(min_row=2)]


def remplir(xlsx: bytes, avis: dict[int, dict[str, str]], ajouts: list[list] | None = None) -> bytes:
    """avis : numéro de ligne de données (0 = première question) → {titre de colonne: valeur}."""
    wb = load_workbook(BytesIO(xlsx))
    ws = wb[relecture.FEUILLE]
    entetes = [c.value for c in ws[1]]
    for i, valeurs in avis.items():
        for titre, valeur in valeurs.items():
            ws.cell(row=i + 2, column=entetes.index(titre) + 1).value = valeur
    for ligne in ajouts or []:
        ws.append(ligne)
    tampon = BytesIO()
    wb.save(tampon)
    return tampon.getvalue()


def importer(client, admin, xlsx: bytes, simulation=True):
    return client.post(f"/admin/relecture/import?simulation={'true' if simulation else 'false'}",
                       headers={**admin, "Content-Type": MIME_XLSX}, content=xlsx)


T = relecture.TITRES
VALIDEE = {T["decision"]: "Validée", T["validateur"]: "Prof. relecteur 1", T["date_revue"]: "2026-12-10"}


@pytest.fixture
def admin(client):
    return connecter_admin(client)


def question(session, code) -> models.Question:
    session.expire_all()
    return session.scalar(select(models.Question).where(models.Question.code == code))


class TestAuditEtExport:
    def test_audit_des_codes(self, client, admin):
        r = client.get("/admin/relecture/audit-codes", headers=admin).json()
        assert r["total"] > 1000 and r["avec_code"] + r["sans_code"] == r["total"]
        assert r["codes_en_double"] == [] and r["codes_invalides"] == []

    def test_excel_et_pdf_du_meme_instantane(self, client, admin):
        lot, xlsx, pdf = exporter(client, admin)
        rangs = lignes(xlsx)
        assert len(rangs) >= 3 and {r[T["lot"]] for r in rangs} == {lot}
        texte_pdf = [p.extract_text() for p in PdfReader(BytesIO(pdf)).pages]
        for r in rangs:  # même code et même version dans chaque ligne Excel et sur la page PDF indiquée
            page = texte_pdf[int(r[T["page"]]) - 1]
            assert r[T["code"]] in page and r[T["version"]] in page
            assert r[T["corrige"]] and r[T["decision"]] in (None, "")
        assert all(lot in t for t in texte_pdf)

    def test_codes_et_textes_exportes_comme_du_texte(self, client, admin, session):
        q = question(session, "1RE-SUI-TERME-01")
        q.enonce = "=SOMME(A1:A3) puis 007"
        session.commit()
        _, xlsx, _ = exporter(client, admin)
        ws = load_workbook(BytesIO(xlsx))[relecture.FEUILLE]
        cellules = [c for ligne in ws.iter_rows(min_row=2) for c in ligne if c.value == "=SOMME(A1:A3) puis 007"]
        assert cellules and all(c.data_type == "s" for c in cellules)

    def test_reserve_aux_administrateurs(self, client):
        assert client.post("/admin/relecture/lots", headers=connecter_enseignant(client), json=FILTRE).status_code in (401, 403)

    def test_filtre_par_type_et_niveau_invalide(self, client, admin):
        # Les questions 1RE-SUI-TERME sont toutes numériques : le filtre de type les écarte toutes.
        assert client.post("/admin/relecture/lots", headers=admin, json={**FILTRE, "type": "qcm"}).status_code == 422
        assert client.post("/admin/relecture/lots", headers=admin, json={**FILTRE, "type": "numerique"}).status_code == 200
        assert client.post("/admin/relecture/lots", headers=admin, json={"niveau": "seconde"}).status_code == 422

    def test_selection_vide_refusee(self, client, admin):
        assert client.post("/admin/relecture/lots", headers=admin, json={"q": "AUCUNE-QUESTION-XYZ"}).status_code == 422


class TestReimport:
    def test_apercu_puis_application_puis_reimport_idempotent(self, client, admin, session):
        lot, xlsx, _ = exporter(client, admin)
        codes = [r[T["code"]] for r in lignes(xlsx)]
        rempli = remplir(xlsx, {
            0: VALIDEE,
            1: {T["decision"]: "Non validée", T["validateur"]: "Prof. relecteur 1"},  # sans remarque
            2: {T["decision"]: "Non validée", T["validateur"]: "Prof. relecteur 1", T["remarque"]: "Résultat faux.",
                T["correction_proposee"]: "u_3 = 7"},
        })
        apercu = importer(client, admin, rempli).json()
        assert (apercu["applicables"], apercu["refusees"], apercu["appliquees"]) == (2, 1, 0)
        assert "remarque obligatoire" in next(l["motif"] for l in apercu["lignes"] if l["code"] == codes[1])
        assert question(session, codes[0]).statut_validation is StatutValidation.A_VALIDER  # aperçu : rien d'écrit

        applique = importer(client, admin, rempli, simulation=False).json()
        assert applique["appliquees"] == 2
        q0, q2 = question(session, codes[0]), question(session, codes[2])
        assert (q0.statut_validation, q0.valide_par, str(q0.valide_le)) == (StatutValidation.VALIDEE, "Prof. relecteur 1", "2026-12-10")
        assert q2.statut_validation is StatutValidation.A_CORRIGER and q2.enonce  # suggestion jamais appliquée
        trace = session.scalars(select(models.JournalAdmin).where(
            models.JournalAdmin.action == "valider", models.JournalAdmin.objet_id == q2.id)).all()[-1]
        assert trace.apres["lot"] == lot and trace.apres["motif"] == "Résultat faux."
        assert trace.apres["correction_proposee"] == "u_3 = 7" and trace.admin_id is not None

        nb = session.scalar(select(func.count()).select_from(models.JournalAdmin))
        encore = importer(client, admin, rempli, simulation=False).json()
        assert (encore["inchangees"], encore["appliquees"]) == (2, 0)
        assert session.scalar(select(func.count()).select_from(models.JournalAdmin)) == nb  # aucun doublon d'historique

    def test_question_modifiee_depuis_l_export_en_conflit(self, client, admin, session):
        _, xlsx, _ = exporter(client, admin)
        code = lignes(xlsx)[0][T["code"]]
        q = question(session, code)
        q.enonce += " (reformulé)"
        session.commit()
        r = importer(client, admin, remplir(xlsx, {0: VALIDEE}), simulation=False).json()
        assert (r["conflits"], r["appliquees"]) == (1, 0)
        assert question(session, code).statut_validation is StatutValidation.A_VALIDER

    def test_decision_concurrente_en_conflit(self, client, admin, session):
        _, xlsx, _ = exporter(client, admin)
        code = lignes(xlsx)[0][T["code"]]
        q = question(session, code)
        r = client.post(f"/admin/questions/{q.id}/validation", headers=admin, json={"statut": "a-corriger", "motif": "x"})
        assert r.status_code == 200, r.text
        rapport = importer(client, admin, remplir(xlsx, {0: VALIDEE}), simulation=False).json()
        assert rapport["conflits"] == 1 and "décision concurrente" in rapport["lignes"][0]["motif"]
        assert question(session, code).statut_validation is StatutValidation.A_CORRIGER

    def test_code_en_double_version_alteree_et_auteur(self, client, admin, session):
        _, xlsx, _ = exporter(client, admin)
        rangs = lignes(xlsx)
        auteur = question(session, rangs[2][T["code"]]).auteur
        doublon = list(rangs[0].values())
        doublon[list(rangs[0]).index(T["decision"])] = "À valider"
        rempli = remplir(xlsx, {
            0: VALIDEE,
            1: {**VALIDEE, T["version"]: "0000000000000000"},
            2: {**VALIDEE, T["validateur"]: auteur},
        }, ajouts=[doublon])
        r = importer(client, admin, rempli).json()
        motifs = {(l["code"], l["motif"]) for l in r["lignes"]}
        assert r["applicables"] == 0 and r["refusees"] == 4
        assert any("plusieurs lignes" in m for c, m in motifs if c == rangs[0][T["code"]])
        assert (rangs[1][T["code"]], "version modifiée dans le fichier") in motifs
        assert any("auteur" in m for c, m in motifs if c == rangs[2][T["code"]])

    def test_lot_inconnu_ou_fichier_quelconque_refuse(self, client, admin):
        _, xlsx, _ = exporter(client, admin)
        altere = remplir(xlsx, {i: {T["lot"]: "REL-1-DEADBEEF"} for i in range(len(lignes(xlsx)))})
        assert "inconnu" in importer(client, admin, altere).json()["detail"]
        assert importer(client, admin, b"pas un classeur").status_code == 422

    def test_validation_sans_corrige_refusee(self, client, admin, session):
        _, xlsx, _ = exporter(client, admin)
        code = lignes(xlsx)[0][T["code"]]
        q = question(session, code)
        q.correction = None
        session.commit()
        lot, xlsx, pdf = exporter(client, admin)  # nouvelle version, sans corrigé
        assert "Corrigé absent" in "".join(p.extract_text() for p in PdfReader(BytesIO(pdf)).pages)
        r = importer(client, admin, remplir(xlsx, {0: VALIDEE})).json()
        assert r["refusees"] == 1 and "sans corrigé" in r["lignes"][0]["motif"]

    def test_meme_statut_mais_autre_relecteur_en_conflit(self, client, admin, session):
        _, xlsx, _ = exporter(client, admin)
        code = lignes(xlsx)[0][T["code"]]
        q = question(session, code)
        q.statut_validation, q.valide_par = StatutValidation.A_VALIDER, "Autre relecteur"
        session.commit()
        r = importer(client, admin, remplir(xlsx, {0: VALIDEE})).json()
        assert r["conflits"] == 1 and "quelqu'un d'autre" in r["lignes"][0]["motif"]

    def test_note_hors_tableau_ignoree(self, client, admin):
        _, xlsx, _ = exporter(client, admin)
        n = len(lignes(xlsx))
        rempli = remplir(xlsx, {0: VALIDEE, n + 3: {T["remarque"]: "Remarque générale du relecteur"}})
        assert importer(client, admin, rempli).json()["applicables"] == 1

    def test_decision_vide_n_est_pas_une_validation(self, client, admin, session):
        _, xlsx, _ = exporter(client, admin)
        r = importer(client, admin, remplir(xlsx, {0: {T["remarque"]: "RAS", T["validateur"]: "Prof"}}), simulation=False).json()
        assert r["sans_decision"] == len(lignes(xlsx)) and r["appliquees"] == 0
