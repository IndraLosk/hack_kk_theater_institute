from fastapi import APIRouter, File, HTTPException, UploadFile

from app.services import uploads
from app.services.errors import ServiceError

router = APIRouter(tags=["documents"])


@router.post("/upload")
async def upload_document(file: UploadFile = File(...)) -> dict:
    data = await file.read()

    try:
        stored_name = uploads.store_upload(file.filename or "document.xlsx", data)
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    return {"status": "ok", "file": stored_name}
