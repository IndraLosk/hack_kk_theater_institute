from fastapi import APIRouter, HTTPException

from app.schemas.rows import RowPayload
from app.services import rows
from app.services.errors import ServiceError

router = APIRouter(tags=["rows"])


@router.post("/api/rows")
def add_row(payload: RowPayload) -> dict:
    try:
        return rows.add_row(
            file=payload.file,
            sheet=payload.sheet,
            columns=[column.model_dump() for column in payload.columns],
            new=payload.new,
            add_columns=[column.model_dump() for column in payload.add_columns],
            remove_columns=payload.remove_columns,
        )
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
