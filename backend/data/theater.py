"""Аналитика театра: нормализация записей и KPI."""
import re
from collections import defaultdict
from datetime import date

PREMIERE_RE = re.compile(r"премьер", re.IGNORECASE)
RAO_RE = re.compile(r"\bРАО\b", re.IGNORECASE)

# имена после header_names(): "Плановый сбор, Кол-во" и т.д.
# правый блок — по позиции от конца строки (шапка там сдвинута)
COLS = {
    "date":         ("дата",),
    "time":         ("время",),
    "name":         ("мероприят",),
    "plan_tickets": ("плановый сбор, кол",),
    "plan_revenue": ("плановый сбор, сумма",),
    "fact_tickets": ("итого реализовано, кол",),
    "fact_revenue": ("итого реализовано, сумма",),
    "expenses":     ("-6",),
    "fee":          ("-5",),
    "profit":       ("-4",),
    "note":         ("-3",),
    "fill":         ("-2",),
}


def _num(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    if isinstance(value, str):
        text = value.replace("\u00a0", "").replace(" ", "").replace(",", ".")
        try:
            return float(text)
        except ValueError:
            return None
    return None


def normalize_percent(values):
    filled = [v for v in values if isinstance(v, (int, float))]
    if not filled:
        return [None] * len(values)
    scale = 100.0 if max(filled) <= 1.5 else 1.0
    return [round(v * scale, 2) if isinstance(v, (int, float)) else None for v in values]


def classify(name, tickets, revenue):
    text = str(name).lower() if name is not None else ""
    if "отмен" in text:
        return "cancelled"
    if any(w in text for w in ("для родителей", "школ", "декада выпускников")):
        return "free"
    if any(w in text for w in ("точка а", "9 мая", "конкурс бурова")):
        return "special"
    if not tickets and not revenue:
        return "free"
    return "commercial"


def weekday_of(iso):
    try:
        return date.fromisoformat(iso[:10]).weekday()
    except (ValueError, TypeError):
        return None


def _index_map(columns):
    names = [c["name"].lower() for c in columns]
    result = {}
    for key, needles in COLS.items():
        needle = needles[0]
        if needle.startswith("-") and needle[1:].isdigit():
            result[key] = len(columns) + int(needle)
            continue
        result[key] = next((i for i, n in enumerate(names) if any(x in n for x in needles)), None)
    return result


def build_records(dataset):
    records = []
    for sheet in dataset["sheets"]:
        idx = _index_map(sheet["columns"])
        if idx["name"] is None or idx["fact_revenue"] is None:
            continue

        rows = sheet["rows"]
        fills = normalize_percent([r[idx["fill"]] if idx["fill"] is not None else None for r in rows])

        for i, row in enumerate(rows):
            name = row[idx["name"]] if idx["name"] is not None else None
            if not name:
                continue

            tickets = _num(row[idx["fact_tickets"]]) if idx["fact_tickets"] is not None else None
            revenue = _num(row[idx["fact_revenue"]]) if idx["fact_revenue"] is not None else None
            iso = row[idx["date"]] if idx["date"] is not None else None

            records.append({
                "date": iso,
                "time": (row[idx["time"]] if idx["time"] is not None else None) or "19:00",
                "weekday": weekday_of(iso) if iso else None,
                "name": str(name).strip(),
                "note": row[idx["note"]] if idx["note"] is not None else None,
                "is_premiere": bool(PREMIERE_RE.search(str(name))),
                "is_rao": bool(RAO_RE.search(str(name))),
                "event_type": classify(name, tickets, revenue),
                "plan_tickets": _num(row[idx["plan_tickets"]]) if idx["plan_tickets"] is not None else None,
                "plan_revenue": _num(row[idx["plan_revenue"]]) if idx["plan_revenue"] is not None else None,
                "fact_tickets": tickets,
                "fact_revenue": revenue,
                "expenses": _num(row[idx["expenses"]]) if idx["expenses"] is not None else None,
                "fee": _num(row[idx["fee"]]) if idx["fee"] is not None else None,
                "profit": _num(row[idx["profit"]]) if idx["profit"] is not None else None,
                "fill_pct": fills[i],
            })
    return records


def kpi_summary(records):
    rows = [r for r in records if r["event_type"] in ("commercial", "special")]
    def s(key):
        return sum(r[key] or 0 for r in rows)
    tickets, revenue = s("fact_tickets"), s("fact_revenue")
    plan_rev, plan_tickets = s("plan_revenue"), s("plan_tickets")
    fills = [r["fill_pct"] for r in rows if r["fill_pct"] is not None]
    return {
        "shows": len(rows),
        "tickets": tickets,
        "revenue": revenue,
        "profit": s("profit"),
        "avg_fill": round(sum(fills) / len(fills), 1) if fills else None,
        "revenue_plan_pct": round(revenue / plan_rev * 100, 1) if plan_rev else None,
        "tickets_plan_pct": round(tickets / plan_tickets * 100, 1) if plan_tickets else None,
        "avg_ticket_price": round(revenue / tickets, 0) if tickets else None,
    }


def by_play(records):
    groups = defaultdict(list)
    for r in records:
        if r["event_type"] in ("commercial", "special"):
            groups[r["name"]].append(r)
    out = []
    for name, rows in groups.items():
        revenue = sum(r["fact_revenue"] or 0 for r in rows)
        profit = sum(r["profit"] or 0 for r in rows)
        tickets = sum(r["fact_tickets"] or 0 for r in rows)
        fills = [r["fill_pct"] for r in rows if r["fill_pct"] is not None]
        out.append({
            "name": name,
            "shows": len(rows),
            "tickets": tickets,
            "revenue": revenue,
            "profit": profit,
            "avg_fill": round(sum(fills) / len(fills), 1) if fills else None,
            "revenue_per_show": round(revenue / len(rows), 0) if rows else 0,
            "profit_per_show": round(profit / len(rows), 0) if rows else 0,
            "avg_ticket_price": round(revenue / tickets, 0) if tickets else None,
        })
    return sorted(out, key=lambda x: x["revenue"], reverse=True)


def by_weekday(records):
    names = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
    groups = defaultdict(list)
    for r in records:
        if r["event_type"] in ("commercial", "special") and r["weekday"] is not None:
            groups[r["weekday"]].append(r["fill_pct"])
    return [{"weekday": names[d], "avg_fill": round(sum(v) / len(v), 1) if v else None}
            for d, v in sorted(groups.items())]


def by_month(records):
    groups = defaultdict(lambda: {"revenue": 0, "profit": 0, "tickets": 0, "shows": 0})
    for r in records:
        if r["event_type"] not in ("commercial", "special") or not r["date"]:
            continue
        key = r["date"][:7]
        groups[key]["revenue"] += r["fact_revenue"] or 0
        groups[key]["profit"] += r["profit"] or 0
        groups[key]["tickets"] += r["fact_tickets"] or 0
        groups[key]["shows"] += 1
    return [{"month": k, **v} for k, v in sorted(groups.items())]


def heatmap(records):
    groups = defaultdict(list)
    for r in records:
        if r["event_type"] not in ("commercial", "special"):
            continue
        if r["weekday"] is None or not r["time"]:
            continue
        groups[(r["weekday"], r["time"][:2] + ":00")].append(r["fill_pct"])
    return [{"weekday": wd, "slot": slot, "avg_fill": round(sum(v) / len(v), 1)}
            for (wd, slot), v in sorted(groups.items()) if v]
