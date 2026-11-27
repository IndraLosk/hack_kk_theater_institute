from fastapi import APIRouter, HTTPException

from app.services import cache, storage
from app.services.xlsx_parser import XlsxParseError, parse_xlsx

router = APIRouter(tags=["dataset"])


@router.get("/api/files")
def list_files() -> dict:
    return {"files": storage.list_files()}


@router.get("/api/data")
def get_dataset(file: str) -> dict:
    path = storage.path_for(file)
    if path is None:
        raise HTTPException(status_code=404, detail="Файл не найден")

    try:
        parsed = cache.get(path.name, path.stat().st_mtime, lambda: parse_xlsx(path.read_bytes()))
    except XlsxParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return {
        "filename": path.name,
        "rows": parsed["rows"],
        "sheets": parsed["sheets"],
    }
