import logging

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.services import storage
from app.services.xlsx_parser import XlsxParseError, parse_xlsx

logger = logging.getLogger(__name__)

router = APIRouter(tags=["documents"])

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
ALLOWED_SUFFIXES = (".xlsx",)


@router.post("/upload")
async def upload_document(file: UploadFile = File(...)) -> dict[str, str]:
    filename = file.filename or "document.xlsx"

    if not filename.lower().endswith(ALLOWED_SUFFIXES):
        raise HTTPException(status_code=415, detail="Поддерживаются только файлы .xlsx")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Файл пустой")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Файл больше 20 МБ")

    try:
        parsed = parse_xlsx(data)
    except XlsxParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    stored_name = storage.save(filename, data)
    logger.info(
        "Сохранён файл %s (листов %d, строк %d)",
        stored_name,
        len(parsed["sheets"]),
        parsed["rows"],
    )

    return {"status": "ok", "file": stored_name}
