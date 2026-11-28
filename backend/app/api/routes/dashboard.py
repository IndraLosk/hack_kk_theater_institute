from fastapi import APIRouter, HTTPException

from data.theater import build_records, by_month, by_play, by_weekday, heatmap, kpi_summary
from data.xlsx.parser import XlsxParseError, parse_xlsx

from app.services import cache, storage

router = APIRouter(tags=["dashboard"])


@router.get("/api/dashboard")
def dashboard(file: str):
    path = storage.path_for(file)
    if path is None:
        raise HTTPException(status_code=404, detail="Файл не найден")

    version = path.stat().st_mtime

    def build():
        try:
            dataset = parse_xlsx(path.read_bytes())
        except XlsxParseError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        records = build_records(dataset)
        return {
            "file": file,
            "kpi": kpi_summary(records),
            "plays": by_play(records),
            "weekday": by_weekday(records),
            "month": by_month(records),
            "heatmap": heatmap(records),
            "records_count": len(records),
        }

    return cache.get(f"dashboard:{file}", version, build)
