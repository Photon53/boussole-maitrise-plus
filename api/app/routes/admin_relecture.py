"""Issue #73 — Relecture pédagogique externe : lots Excel + PDF et réimport des avis (Claude).

Réservé aux administrateurs ; chaque décision appliquée passe aussi par le contrôle du domaine de validation.
"""

from typing import Annotated

from fastapi import APIRouter, Body, HTTPException, Response

from app import relecture
from app.auth import AdminCourant, SessionDB

router = APIRouter(prefix="/admin/relecture", tags=["administration"])


@router.get("/audit-codes", response_model=relecture.AuditCodes)
def audit_codes(_: AdminCourant, session: SessionDB) -> relecture.AuditCodes:
    """Bilan chiffré des codes de question de cette instance : à lire avant d'exporter un lot."""
    return relecture.audit_codes(session)


@router.post("/lots")
def creer_lot(filtres: relecture.Filtres, admin: AdminCourant, session: SessionDB) -> Response:
    """Fige un lot et renvoie une archive ZIP : classeur Excel + PDF de référence, issus du même instantané."""
    try:
        lot = relecture.creer_lot(session, admin, filtres)
    except relecture.RelectureInvalide as e:
        raise HTTPException(422, str(e)) from e
    return Response(
        lot.archive_zip(), media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="relecture-{lot.code}.zip"',
                 "X-Lot-Relecture": lot.code, "X-Questions": str(len(lot.questions)),
                 "X-Questions-Sans-Code": str(lot.sans_code)},
    )


@router.post("/import", response_model=relecture.RapportRelecture)
def importer(
    admin: AdminCourant, session: SessionDB,
    fichier: Annotated[bytes, Body(media_type=relecture.MIME_XLSX)],
    simulation: bool = True,
) -> relecture.RapportRelecture:
    """Corps : le classeur rempli. `simulation` (par défaut) : aperçu sans écriture. Sinon, seules les décisions
    applicables sont écrites ; les conflits et les refus restent à traiter."""
    try:
        return relecture.analyser(session, admin, fichier, appliquer=not simulation)
    except relecture.RelectureInvalide as e:
        raise HTTPException(422, str(e)) from e
