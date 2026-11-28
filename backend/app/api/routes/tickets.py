from __future__ import annotations

import json
from pathlib import Path

from fastapi import APIRouter

router = APIRouter(tags=["tickets"])

HISTORY_PATH = Path(__file__).resolve().parents[3] / "data" / "ticket_history.json"


def _load() -> dict:
    if not HISTORY_PATH.exists():
        return {"snapshots": []}
    try:
        return json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {"snapshots": []}


def _digest(snapshot: dict) -> dict:
    sessions = snapshot.get("sessions") or []
    total = sum((s.get("total") or 0) for s in sessions)
    sold = sum((s.get("sold") or 0) for s in sessions)
    return {
        "taken_at": snapshot.get("taken_at", ""),
        "sessions": len(sessions),
        "total": total,
        "sold": sold,
        "free": max(total - sold, 0),
        "fill": round(sold / total * 100, 1) if total else None,
    }


@router.get("/api/ticket-sales")
def ticket_sales():
    history = _load()
    snapshots = history.get("snapshots") or []

    last = snapshots[-1] if snapshots else {"sessions": []}

    known: dict[str, dict] = {}
    for snapshot in snapshots:
        for session in snapshot.get("sessions") or []:
            key = str(session.get("seance_id"))
            entry = known.setdefault(key, {})
            for field in ("title", "date_iso", "time", "venue"):
                if session.get(field):
                    entry[field] = session[field]

    latest = []
    for session in last.get("sessions") or []:
        fallback = known.get(str(session.get("seance_id") or session.get("key")), {})
        for field in ("title", "date_iso", "time", "venue"):
            if not session.get(field) and fallback.get(field):
                session[field] = fallback[field]
        total = session.get("total") or 0
        sold = session.get("sold") or 0
        latest.append(
            {
                "seance_id": session.get("seance_id"),
                "title": session.get("title", ""),
                "date_iso": session.get("date_iso", ""),
                "time": session.get("time", ""),
                "venue": session.get("venue", ""),
                "total": total,
                "sold": sold,
                "free": max(total - sold, 0) if total else 0,
                "fill": round(sold / total * 100, 1) if total else None,
                "sold_out": bool(session.get("sold_out")),
                "measured": total > 0,
            }
        )
    latest.sort(key=lambda item: (item.get("date_iso") or "", item.get("time") or ""))

    purchases = []
    if len(snapshots) >= 2:
        before = {str(s.get("seance_id")): s for s in snapshots[-2].get("sessions") or []}
        for session in latest:
            old = before.get(str(session["seance_id"]))
            if old is None:
                continue
            old_sold = old.get("sold")
            if old_sold is None or session.get("sold") is None:
                continue
            purchased = session["sold"] - old_sold
            purchases.append(
                {
                    "seance_id": session["seance_id"],
                    "title": session["title"],
                    "date_iso": session["date_iso"],
                    "time": session["time"],
                    "sold_before": old.get("sold", 0),
                    "sold_now": session["sold"],
                    "purchased": purchased,
                }
            )
        purchases.sort(key=lambda item: item["purchased"], reverse=True)

    return {
        "empty": not latest,
        "history_path": str(HISTORY_PATH),
        "digest": [_digest(s) for s in snapshots],
        "latest": latest,
        "purchases": purchases,
    }
