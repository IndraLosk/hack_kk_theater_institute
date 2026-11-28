from fastapi import APIRouter, HTTPException

from app.services import datasets
from app.services.errors import ServiceError

router = APIRouter(tags=["dataset"])


@router.get("/api/files")
def list_files() -> dict:
    return {"files": datasets.list_files()}


@router.get("/api/data")
def get_dataset(file: str) -> dict:
    try:
        return datasets.load_dataset(file)
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
