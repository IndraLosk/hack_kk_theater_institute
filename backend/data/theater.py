"""Аналитика театра: нормализация записей и KPI."""
import re
from collections import Counter, defaultdict
from datetime import date

PREMIERE_RE = re.compile(r"премьер[а-яё]*", re.IGNORECASE)
RAO_RE = re.compile(r"\bРАО\b", re.IGNORECASE)

# имена после header_names(): "Плановый сбор, Кол-во" и т.д.
# правый блок — по позиции от конца строки (шапка там сдвинута)

COLS = {
    "date":         ("дата",),
    "time":         ("время",),
    "name":         ("мероприят",),
    "plan_tickets": ("плановый сбор, кол", "план, количество"),
    "plan_revenue": ("плановый сбор, сумма", "план, сумма"),
    "fact_tickets": ("итого реализовано, кол", "факт, количество"),
    "fact_revenue": ("итого реализовано, сумма", "факт, сумма"),
    "expenses":     ("расходы, %", "расходы"),
    "fee":          ("расходы, гонорар", "гонорар"),
    "profit":       ("прибыль",),
    "note":         ("примечание", "договор"),
    "fill":         ("заполненности зала", "заполненность зала"),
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
    """Переводит в проценты и доли Excel (0,845), и ввод пользователя (84,5)."""
    result = []
    for value in values:
        if not isinstance(value, (int, float)) or isinstance(value, bool):
            result.append(None)
            continue
        scale = 100.0 if abs(value) <= 1.5 else 1.0
        result.append(round(value * scale, 2))
    return result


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
        if key == "date":
            i = next((i for i, c in enumerate(columns) if c["type"] == "date"), None)
            if i is not None:
                result[key] = i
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
            if not isinstance(name, str) or not name.strip():
                continue

            clean_name, is_premiere = split_name(name)

            tickets = _num(row[idx["fact_tickets"]]) if idx["fact_tickets"] is not None else None
            revenue = _num(row[idx["fact_revenue"]]) if idx["fact_revenue"] is not None else None
            iso = row[idx["date"]] if idx["date"] is not None else None

            records.append({
                "date": iso,
                "time": (row[idx["time"]] if idx["time"] is not None else None) or "19:00",
                "weekday": weekday_of(iso) if iso else None,
                "name": clean_name,
                "play_key": play_key(name),
                "raw_name": name.strip(),
                "note": row[idx["note"]] if idx.get("note") is not None else None,
                "is_premiere": is_premiere,
                "is_rao": bool(RAO_RE.search(name)),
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
        "shows": len(records),
        "commercial_shows": sum(r["event_type"] == "commercial" for r in records),
        "special_shows": sum(r["event_type"] == "special" for r in records),
        "free_shows": sum(r["event_type"] == "free" for r in records),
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
            groups[r["play_key"]].append(r)
    out = []
    for rows in groups.values():
        name = _display_name(rows)
        revenue = sum(r["fact_revenue"] or 0 for r in rows)
        profit = sum(r["profit"] or 0 for r in rows)
        tickets = sum(r["fact_tickets"] or 0 for r in rows)
        fills = [r["fill_pct"] for r in rows if r["fill_pct"] is not None]
        first_date = min((r["date"] for r in rows if r["date"]), default=None)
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
            "first_date": first_date,
            "is_premiere": any(r["is_premiere"] for r in rows),
        })
    return sorted(out, key=lambda x: x["revenue"], reverse=True)

def by_weekday(records):
    names = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]
    groups = defaultdict(list)
    for r in records:
        if r["event_type"] not in ("commercial", "special"):
            continue
        if r["weekday"] is None or r["fill_pct"] is None:
            continue
        groups[r["weekday"]].append(r["fill_pct"])
    return [
        {"weekday": names[d], "avg_fill": round(sum(v) / len(v), 1) if v else None}
        for d, v in sorted(groups.items())
    ]

def by_month(records):
    groups = defaultdict(
        lambda: {
            "revenue": 0,
            "profit": 0,
            "tickets": 0,
            "shows": 0,
            "plan_revenue": 0,
            "plan_tickets": 0,
            "_fills": [],
        }
    )
    for r in records:
        if r["event_type"] not in ("commercial", "special") or not r["date"]:
            continue
        key = r["date"][:7]
        group = groups[key]
        group["revenue"] += r["fact_revenue"] or 0
        group["profit"] += r["profit"] or 0
        group["tickets"] += r["fact_tickets"] or 0
        group["plan_revenue"] += r["plan_revenue"] or 0
        group["plan_tickets"] += r["plan_tickets"] or 0
        if r["fill_pct"] is not None:
            group["_fills"].append(r["fill_pct"])
        group["shows"] += 1

    out = []
    for key, group in sorted(groups.items()):
        fills = group.pop("_fills")
        tickets = group["tickets"]
        revenue = group["revenue"]
        out.append(
            {
                "month": key,
                **group,
                "avg_fill": round(sum(fills) / len(fills), 1) if fills else None,
                "avg_ticket_price": round(revenue / tickets, 0) if tickets else None,
                "revenue_plan_pct": round(revenue / group["plan_revenue"] * 100, 1)
                if group["plan_revenue"]
                else None,
                "tickets_plan_pct": round(tickets / group["plan_tickets"] * 100, 1)
                if group["plan_tickets"]
                else None,
            }
        )
    return out


def heatmap(records):
    groups = defaultdict(list)
    for r in records:
        if r["event_type"] not in ("commercial", "special"):
            continue
        if r["weekday"] is None or not r["time"] or r["fill_pct"] is None:
            continue
        groups[(r["weekday"], r["time"][:2] + ":00")].append(r["fill_pct"])
    return [
        {"weekday": wd, "slot": slot, "avg_fill": round(sum(v) / len(v), 1)}
        for (wd, slot), v in sorted(groups.items()) if v
    ]

def split_name(raw: str) -> tuple[str, bool]:
    """Убирает служебные пометки премьеры и режиссёра из названия."""
    text = re.sub(r"\s+", " ", str(raw or "")).strip()
    is_premiere = bool(PREMIERE_RE.search(text))
    text = re.sub(r"\s+реж(?:ис[её]р)?\.?\s+.*$", "", text, flags=re.IGNORECASE)
    text = PREMIERE_RE.sub("", text)
    text = re.sub(r"\s+([,.;:!?])", r"\1", text)
    text = re.sub(r"\s+", " ", text).strip(" —–-.;,")
    quote_pairs = {'"': '"', "'": "'", "«": "»"}
    if len(text) >= 2 and text[0] in quote_pairs and text[-1] == quote_pairs[text[0]]:
        text = text[1:-1].strip()
    return text, is_premiere


def play_key(raw: str) -> str:
    """Технический ключ без служебных пометок; написание названий не исправляет."""
    text = split_name(raw)[0].casefold().replace("ё", "е")
    text = re.sub(
        r"\(\s*(?:рао\b[^)]*|\d+(?:[,.]\d+)?\s*%|не облагается|в процессе[^)]*|музыка\s*\?)\)",
        " ",
        text,
        flags=re.IGNORECASE,
    )
    text = re.sub(r"\bрао\b.*$", " ", text, flags=re.IGNORECASE)
    text = re.sub(r"^ии\b", " ", text)
    text = re.sub(r"^5(?=\s+вечер)", "пять", text)
    text = re.sub(r"[^0-9a-zа-я]+", " ", text).strip()
    return re.sub(r"\s+", " ", text)


def _display_name(rows) -> str:
    names = [r["name"] for r in rows if r.get("name")]
    plain = [name for name in names if not RAO_RE.search(name)]
    candidates = plain or names
    counts = Counter(candidates)
    return min(candidates, key=lambda name: (-counts[name], len(name), candidates.index(name)))


def premieres(records):
    """Список уникальных премьер с датой первого отмеченного показа."""
    groups = defaultdict(list)
    for r in records:
        if r["is_premiere"] and r["date"]:
            groups[r["play_key"]].append(r)

    result = []
    for rows in groups.values():
        dates = [r["date"] for r in rows]
        result.append({
            "name": _display_name(rows),
            "raw_name": rows[0]["raw_name"],
            "first_date": min(dates),
            "last_date": max(dates),
            "shows": len(rows),
        })
    return sorted(result, key=lambda x: x["first_date"])

REPERTOIRE_MIN_SHOWS = 3  # показов и больше — репертуар; меньше — единичное

def split_plays(records):
    """Делит постановки на репертуарные и единичные по числу показов."""
    plays = by_play(records)
    repertoire = [p for p in plays if p["shows"] >= REPERTOIRE_MIN_SHOWS]
    single = [p for p in plays if p["shows"] < REPERTOIRE_MIN_SHOWS]
    return {"repertoire": repertoire, "single": single}
