from fastapi import APIRouter, HTTPException

from data.theater import (
    build_records,
    by_month,
    by_play,
    by_weekday,
    heatmap,
    kpi_summary,
    play_key,
    premieres,
    split_plays,
)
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
        plays = by_play(records)
        return {
            "file": file,
            "kpi": kpi_summary(records),
            "plays": plays,
            "weekday": by_weekday(records),
            "month": by_month(records),
            "heatmap": heatmap(records),
            "records_count": len(records),
            "premieres": premieres(records),
            "regular": [play for play in plays if not play["is_premiere"]],
            "plays_split": split_plays(records),
        }

    return cache.get(f"dashboard:{file}", version, build)

@router.get("/api/play-timeline")
def play_timeline(file: str, name: str):
    path = storage.path_for(file)
    if path is None:
        raise HTTPException(404, "Файл не найден")
    try:
        dataset = parse_xlsx(path.read_bytes())
    except XlsxParseError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    records = build_records(dataset)

    key = play_key(name)
    shows = [r for r in records if r["play_key"] == key and r["date"]]
    shows.sort(key=lambda r: (r["date"], r["time"] or ""))

    return {
        "name": name,
        "shows": [
            {
                "date": r["date"],
                "time": r["time"],
                "fill": r["fill_pct"],
                "tickets": r["fact_tickets"],
                "revenue": r["fact_revenue"],
                "profit": r["profit"],
                "is_premiere": r["is_premiere"],
                "event_type": r["event_type"],
            }
            for r in shows
        ],
    }
