#!/usr/bin/env python3
"""Снятие остатков и продаж по сеансам из виджета Intickets.

Афиша на theatre.htvs.ru отдаёт только статус («Билетов нет» / «Скоро в продаже»),
а количество проданных и свободных мест есть лишь в самом виджете Intickets.
Поэтому скрипт открывает страницу сеанса в браузере (Playwright + Chromium),
дожидается отрисовки схемы зала на canvas и считает точки по цветам:

    серые   — места, которых уже нет в продаже (продано/заблокировано);
    цветные — свободные места, цвет = ценовая категория (легенда над схемой).

Каждый запуск дописывает снимок в историю, поэтому разница между снимками
и есть покупки билетов за период.

Запуск:
    python3 track_intickets.py                    # ближайшие сеансы (по умолчанию 10)
    python3 track_intickets.py --limit 30
    python3 track_intickets.py --all-months --limit 60
    python3 track_intickets.py --seance 77374295  # один сеанс
    python3 track_intickets.py --out sales.xlsx   # ещё и таблица

Требуется Playwright и Chromium:
    pip install playwright && playwright install chromium
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import urllib.request
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
DEFAULT_HISTORY = REPO_ROOT / "backend" / "data" / "ticket_history.json"

sys.path.insert(0, str(SCRIPT_DIR))
import parse_shchukin_afisha as afisha  # noqa: E402

UA = afisha.UA
IFRAME_RE = re.compile(r"intickets\.ru/seance/(\d+)/?", re.I)

DISPLAY_NAMES = {
    1: "занято",
    2: "свободно 1",
    3: "свободно 3",
    4: "свободно 2",
}

COUNT_JS = r"""
() => {
  const classify = (r, g, b) => {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max - min < 18) return (r > 150 && r < 240) ? 1 : 0;
    if (b > 120 && b > r + 30 && g < 150) return 2;
    if (g > 110 && g > r + 20 && g > b + 20) return 4;
    if (r > 180 && g > 120 && b < 150) return 3;
    return 0;
  };
  const best = [];
  for (const c of [...document.querySelectorAll("canvas")]) {
    if (c.width < 600) continue;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) continue;
    const w = c.width, h = c.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);
    let touched = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      if (data[i + 3] < 60) continue;
      const cls = classify(data[i], data[i + 1], data[i + 2]);
      if (!cls) continue;
      mask[p] = cls; touched++;
    }
    if (!touched) continue;
    const blobs = { 1: 0, 2: 0, 3: 0, 4: 0 };
    const seen = new Uint8Array(w * h);
    const stack = [];
    for (let p = 0; p < mask.length; p++) {
      const cls = mask[p];
      if (!cls || seen[p]) continue;
      let size = 0;
      stack.push(p); seen[p] = 1;
      while (stack.length) {
        const q = stack.pop(); size++;
        const x = q % w, y = (q - x) / w;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nq = ny * w + nx;
          if (!seen[nq] && mask[nq] === cls) { seen[nq] = 1; stack.push(nq); }
        }
      }
      if (size >= 3) blobs[cls]++;
    }
    best.push(blobs);
  }
  if (!best.length) return null;
  const total = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const b of best) for (const k in total) total[k] += b[k] || 0;
  const legend = [...document.querySelectorAll("*")]
    .filter((el) => el.children.length === 0 && /₽/.test(el.textContent || ""))
    .map((el) => {
      const chain = [];
      let node = el;
      for (let i = 0; i < 3 && node; i++, node = node.parentElement) {
        const bg = getComputedStyle(node).backgroundColor;
        const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m) chain.push([+m[1], +m[2], +m[3]]);
      }
      return { label: (el.textContent || "").replace(/\s+/g, " ").trim(), colors: chain };
    })
    .slice(0, 8);
  return { blobs: total, legend };
}
"""


def fetch_html(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ru-RU,ru;q=0.9"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return resp.read().decode("utf-8", "replace")


def seance_id_for(buy_url: str, cache: dict[str, str | None]) -> str | None:
    """Достаёт id сеанса из iframe Intickets на странице кассы."""
    if not buy_url:
        return None
    if buy_url in cache:
        return cache[buy_url]
    try:
        page = fetch_html(buy_url)
    except Exception as exc:  # noqa: BLE001
        print(f"    касса недоступна: {exc}", file=sys.stderr)
        cache[buy_url] = None
        return None
    match = IFRAME_RE.search(page)
    cache[buy_url] = match.group(1) if match else None
    return cache[buy_url]


def price_from_label(label: str) -> int | None:
    digits = re.sub(r"\D", "", label)
    return int(digits) if digits else None


def collect_sessions(limit: int, all_months: bool, only_seance: str | None) -> list[dict]:
    if only_seance:
        return [{"seance_id": only_seance, "title": "", "date_iso": "", "time": "", "venue": "", "buy_url": ""}]

    rows = afisha.collect(all_months)
    cache: dict[str, str | None] = {}
    sessions: list[dict] = []
    seen: set[str] = set()
    for row in rows:
        sid = seance_id_for(row["buy_url"], cache)
        key = sid or f"event:{row['event_id']}"
        if key in seen:
            continue
        seen.add(key)
        # без виджета (распродано или продажи не открыты) тоже показываем,
        # но без данных о местах — иначе ноябрьские и распроданные сеансы выпадают
        sessions.append(
            {
                "seance_id": sid,
                "key": key,
                "event_id": row["event_id"],
                "title": row["title"],
                "date_iso": row["date_iso"],
                "time": row["time"],
                "venue": row["venue"],
                "price_min": row["price_min"],
                "status": row["status"],
                "sold_out": row["sold_out"],
                "buy_url": row["buy_url"],
                "measured": bool(sid),
            }
        )
        if limit and len(sessions) >= limit:
            break
    return sessions


MONTHS_GENITIVE = {
    "января": 1,
    "февраля": 2,
    "марта": 3,
    "апреля": 4,
    "мая": 5,
    "июня": 6,
    "июля": 7,
    "августа": 8,
    "сентября": 9,
    "октября": 10,
    "ноября": 11,
    "декабря": 12,
}

TITLE_RE = re.compile(
    r"(?P<day>\d{1,2})\s+(?P<month>[а-яё]+)\s+(?P<year>\d{4}),?\s*(?P<time>\d{1,2}:\d{2})?\s*\|\s*(?P<title>.+)$",
    re.I,
)


def parse_page_title(raw: str) -> dict:
    """Из заголовка страницы вида «Вт, 1 декабря 2026, 19:00 | Три мушкетёра»."""
    match = TITLE_RE.search(raw or "")
    if not match:
        return {}
    month = MONTHS_GENITIVE.get(match.group("month").lower())
    if not month:
        return {}
    return {
        "date_iso": f"{match.group('year')}-{month:02d}-{int(match.group('day')):02d}",
        "time": match.group("time") or "",
        "title": match.group("title").strip(),
    }


def measure(page, seance_id: str, headful: bool) -> dict | None:
    url = f"https://iframeab-pre11522.intickets.ru/seance/{seance_id}/"
    page.goto(url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(7000)
    data = page.evaluate(COUNT_JS)
    if not data:
        return None
    blobs = data["blobs"]
    sold = blobs.get("1", 0)
    free = blobs.get("2", 0) + blobs.get("3", 0) + blobs.get("4", 0)
    parsed = parse_page_title(page.title())
    return {
        **parsed,
        "sold": sold,
        "free": free,
        "total": sold + free,
        "free_by_color": {"2": blobs.get("2", 0), "3": blobs.get("3", 0), "4": blobs.get("4", 0)},
        "legend": data.get("legend", []),
        "source_url": url,
    }


def load_history(path: Path) -> dict:
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            print(f"история {path} повреждена — начну заново", file=sys.stderr)
    return {"snapshots": []}


def save_history(path: Path, history: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(history, ensure_ascii=False, indent=2), encoding="utf-8")


def previous_snapshot(history: dict) -> dict | None:
    snapshots = history.get("snapshots") or []
    return snapshots[-1] if snapshots else None


def diff_against(prev: dict | None, current: list[dict]) -> list[dict]:
    if not prev:
        return []
    def key_of(item: dict) -> str:
        return str(item.get("key") or item.get("seance_id"))

    before = {key_of(s): s for s in prev.get("sessions", [])}
    out = []
    for session in current:
        if session.get("sold") is None:
            continue
        old = before.get(key_of(session))
        if not old or old.get("sold") is None:
            continue
        delta = session["sold"] - old.get("sold", session["sold"])
        out.append(
            {
                "seance_id": session["seance_id"],
                "title": session["title"],
                "date_iso": session["date_iso"],
                "time": session["time"],
                "sold_before": old.get("sold", 0),
                "sold_now": session["sold"],
                "purchased": delta,
            }
        )
    out.sort(key=lambda item: item["purchased"], reverse=True)
    return out


def print_report(current: list[dict], purchases: list[dict], taken_at: str) -> None:
    measured = [s for s in current if (s.get("total") or 0) > 0]
    empty = len(current) - len(measured)

    print(f"\nСнимок {taken_at}: сеансов {len(current)} (из них с данными о местах {len(measured)})")
    total_seats = sum((s.get("total") or 0) for s in measured)
    total_sold = sum((s.get("sold") or 0) for s in measured)
    if total_seats:
        print(f"  мест всего {total_seats}, продано {total_sold} ({total_sold / total_seats * 100:.1f}%), свободно {total_seats - total_sold}")
    if empty:
        print(f"  без виджета (распродано или продажи не открыты): {empty}")

    top = sorted(measured, key=lambda s: ((s.get("sold") or 0) - (s.get("free") or 0)), reverse=True)[:5]
    print("  самые заполненные:")
    for session in top:
        seats = session.get("total") or 0
        fill = (session.get("sold") or 0) / seats * 100 if seats else 0
        print(f"    {session['date_iso']} {session['time']} {session['title'][:40]:42} {session.get('sold') or 0:4}/{seats:<4} {fill:5.1f}%")
    if purchases:
        bought = sum(p["purchased"] for p in purchases)
        print(f"  куплено с прошлого снимка: {bought}")
        for item in purchases[:5]:
            if item["purchased"]:
                print(f"    +{item['purchased']:3}  {item['date_iso']} {item['time']} {item['title'][:40]}")


def export_xlsx(path: Path, taken_at: str, sessions: list[dict], purchases: list[dict]) -> None:
    headers = ["Дата", "Время", "Спектакль", "Сцена", "Мест всего", "Продано", "Свободно", "Заполняемость, %"]
    rows = []
    for session in sessions:
        total = session.get("total") or 0
        fill = round(session["sold"] / total * 100, 1) if total else ""
        rows.append([
            session.get("date_iso", ""),
            session.get("time", ""),
            session.get("title", ""),
            session.get("venue", ""),
            total,
            session.get("sold", 0),
            session.get("free", 0),
            fill,
        ])

    purchase_headers = ["Дата", "Время", "Спектакль", "Было продано", "Стало продано", "Куплено"]
    purchase_rows = [
        [p["date_iso"], p["time"], p["title"], p["sold_before"], p["sold_now"], p["purchased"]]
        for p in purchases
    ]

    info = [
        ["Снимок", taken_at],
        ["Сеансов", len(sessions)],
        ["Мест всего", sum(s.get("total", 0) for s in sessions)],
        ["Продано", sum(s.get("sold", 0) for s in sessions)],
        ["Куплено с прошлого снимка", sum(max(p["purchased"], 0) for p in purchases)],
    ]

    afisha.write_xlsx(
        str(path),
        [
            ("Снимок", headers, rows, [12, 8, 42, 28, 12, 10, 10, 16], (2, 3)),
            ("Покупки", purchase_headers, purchase_rows, [12, 8, 42, 14, 14, 10], (2,)),
            ("О снимке", ["Параметр", "Значение"], info, [30, 30], ()),
        ],
    )

def main() -> int:
    parser = argparse.ArgumentParser(description="Остатки и продажи билетов из виджета Intickets")
    parser.add_argument("--limit", type=int, default=10, help="сколько сеансов проверять (0 — все)")
    parser.add_argument("--all-months", action="store_true", help="собрать все месяцы афиши")
    parser.add_argument("--seance", help="проверить только один сеанс по id")
    parser.add_argument("--history", default=str(DEFAULT_HISTORY), help="файл истории снимков")
    parser.add_argument("--out", help="дополнительно сохранить .xlsx")
    parser.add_argument("--delay", type=float, default=1.5, help="пауза между сеансами, сек")
    parser.add_argument("--headful", action="store_true", help="показать браузер (для отладки)")
    args = parser.parse_args()

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Нужен Playwright: pip install playwright && playwright install chromium", file=sys.stderr)
        return 2

    history_path = Path(args.history).expanduser()
    history = load_history(history_path)
    prev = previous_snapshot(history)

    sessions = collect_sessions(args.limit, args.all_months, args.seance)
    if not sessions:
        print("не нашёл сеансов", file=sys.stderr)
        return 1
    print(f"сеансов к проверке: {len(sessions)}")

    measured: list[dict] = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=not args.headful, args=["--no-sandbox"])
        context = browser.new_context(
            viewport={"width": 1280, "height": 900},
            locale="ru-RU",
            timezone_id="Europe/Moscow",
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36"
            ),
        )
        page = context.new_page()
        for index, session in enumerate(sessions, start=1):
            label = f"{session['date_iso']} {session['time']} {session['title'][:40]}".strip()
            print(f"  [{index}/{len(sessions)}] {label or session['seance_id']}")
            if not session.get("seance_id"):
                session.update({"sold": None, "free": None, "total": None, "free_by_color": []})
                measured.append(session)
                continue
            try:
                data = measure(page, session["seance_id"], args.headful)
            except Exception as exc:  # noqa: BLE001
                print(f"    ошибка: {exc}", file=sys.stderr)
                data = None
            if not data:
                print("    схема зала не отрисовалась — пропускаю", file=sys.stderr)
                continue
            session.update(data)
            prices = []
            for color_key, count in data["free_by_color"].items():
                if count:
                    prices.append({"color": color_key, "free": count})
            session["free_by_color"] = prices
            session.pop("legend", None)
            measured.append(session)
            page.wait_for_timeout(int(args.delay * 1000))
        browser.close()

    if not measured:
        print("ни одного сеанса не измерено", file=sys.stderr)
        return 1

    taken_at = dt.datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    purchases = diff_against(prev, measured)
    history.setdefault("snapshots", []).append({"taken_at": taken_at, "sessions": measured})
    save_history(history_path, history)

    print_report(measured, purchases, taken_at)
    print(f"\nистория: {history_path} (снимков: {len(history['snapshots'])})")

    if args.out:
        export_xlsx(Path(args.out), taken_at, measured, purchases)
        print(f"xlsx: {args.out}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
