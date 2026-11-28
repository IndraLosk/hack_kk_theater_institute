#!/usr/bin/env python3
"""Парсер афиши Учебного театра Театрального института им. Бориса Щукина.

Источник: https://theatre.htvs.ru/afisha/ (Bitrix, серверный рендеринг,
билеты продаются через виджет Intickets).

Запуск:
    python3 parse_shchukin_afisha.py
    python3 parse_shchukin_afisha.py -o afisha.xlsx
    python3 parse_shchukin_afisha.py --all-months

Зависимости: только стандартная библиотека Python 3.9+.
"""

import argparse
import datetime as dt
import html as htmlmod
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from xml.sax.saxutils import escape

SITE = "https://theatre.htvs.ru"
AFISHA = f"{SITE}/afisha/"
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

ROW_RE = re.compile(
    r'<article class="afisha-row" data-event-id="(\d+)">(.*?)</article>', re.S
)
TAG_RE = re.compile(r"<[^>]+>")
MONTH_RE = re.compile(r'href="(/\?view=list(?:&amp;|&)month=(\d{4}-\d{2}))')
PRICE_RE = re.compile(r"(\d[\d\s\u00a0]*)\s*₽")
AGE_RE = re.compile(r"^\d{1,2}\+$")
DUR_RE = re.compile(r"час|минут", re.I)


def fetch(url, retries=3, pause=1.5):
    last = None
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": UA,
                "Accept": "text/html,application/xhtml+xml",
                "Accept-Language": "ru-RU,ru;q=0.9",
                "Accept-Encoding": "identity",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                return resp.read().decode("utf-8", "replace")
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last = exc
            print(f"  попытка {attempt}/{retries}: {exc}", file=sys.stderr)
            time.sleep(pause * attempt)
    raise SystemExit(f"Не удалось получить {url}: {last}")


def text(raw):
    flat = re.sub(r"\s+", " ", htmlmod.unescape(TAG_RE.sub(" ", raw))).strip()
    return re.sub(r"\s+([.,;:!?])", r"\1", flat)


def digits(raw):
    found = re.search(r"\d[\d\s\u00a0]*", raw or "")
    return int(re.sub(r"\D", "", found.group(0))) if found else None


def parse_rows(html):
    rows = []
    for match in ROW_RE.finditer(html):
        event_id, block = match.group(1), match.group(2)

        date_raw = re.search(r'<time[^>]*datetime="([\d-]+)"', block)
        date_iso = date_raw.group(1) if date_raw else ""
        weekday = re.search(r'class="afisha-weekday-full">([^<]*)<', block)
        time_raw = re.search(r'class="afisha-row__time"[^>]*>([^<]*)<', block)

        title_m = re.search(
            r'class="afisha-row__title"[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>',
            block,
            re.S,
        )
        title = text(title_m.group(2)) if title_m else ""
        show_url = SITE + title_m.group(1) if title_m else ""

        meta_m = re.search(r'class="afisha-row__meta">(.*?)</div>', block, re.S)
        meta_html = meta_m.group(1) if meta_m else ""
        venue = text(re.search(r'class="tag">(.*?)</span>', meta_html, re.S).group(1)) if 'class="tag"' in meta_html else ""
        meta_spans = [text(s) for s in re.findall(r"<span[^>]*>(.*?)</span>", meta_html, re.S)]
        meta_spans = [s for s in meta_spans if s and s != venue]

        duration = next((s for s in meta_spans if DUR_RE.search(s)), "")
        age = next((s for s in meta_spans if AGE_RE.match(s)), "")
        price_text = next((s for s in meta_spans if PRICE_RE.search(s) or s.isdigit()), "")

        course_m = re.search(r'class="course-link"[^>]*>(.*?)</a>', block, re.S)
        course = text(course_m.group(1)) if course_m else ""

        status_m = re.search(r'data-sales-status="([^"]+)"[^>]*>([^<]*)<', block)
        status_code = status_m.group(1) if status_m else ""
        status_text = text(status_m.group(2)) if status_m else ""
        buy_m = re.search(r'href="(/kassa/\?event=%s[^"]*)"' % event_id, block)
        buy_url = SITE + htmlmod.unescape(buy_m.group(1)) if buy_m else ""
        if not buy_url:
            buy_m = re.search(r'href="(/kassa/[^"]*)"', block)
            buy_url = SITE + htmlmod.unescape(buy_m.group(1)) if buy_m else ""

        rows.append(
            {
                "event_id": event_id,
                "date_iso": date_iso,
                "weekday": text(weekday.group(1)) if weekday else "",
                "time": text(time_raw.group(1)) if time_raw else "",
                "title": title,
                "venue": venue,
                "duration": duration,
                "age": age,
                "price_text": price_text,
                "price_min": digits(PRICE_RE.search(price_text).group(1)) if PRICE_RE.search(price_text) else digits(price_text),
                "status": status_text,
                "status_code": status_code,
                "sold_out": status_code == "sold_out" or "нет" in status_text.lower(),
                "course": course,
                "show_url": show_url,
                "buy_url": buy_url,
            }
        )
    return rows


def collect(all_months):
    pages = [AFISHA]
    first = fetch(AFISHA)
    months = sorted({m.group(2) for m in MONTH_RE.finditer(first)})
    if all_months:
        pages += [f"{SITE}/?view=list&month={m}" for m in months]
    else:
        pages.append(f"{SITE}/afisha/?view=list")
    blobs = [first]
    for url in pages[1:]:
        print(f"  + {url}")
        blobs.append(fetch(url))
        time.sleep(0.5)

    rows, seen = [], set()
    for blob in blobs:
        for row in parse_rows(blob):
            key = (row["event_id"], row["date_iso"], row["time"])
            if key in seen:
                continue
            seen.add(key)
            rows.append(row)
    rows.sort(key=lambda r: (r["date_iso"] or "9999", r["time"]))
    return rows


def col_name(idx):
    name = ""
    idx += 1
    while idx:
        idx, rem = divmod(idx - 1, 26)
        name = chr(65 + rem) + name
    return name


def cell(ref, value, style=0):
    if value is None or value == "":
        return ""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return f'<c r="{ref}" s="{style}"><v>{value}</v></c>'
    safe = escape(str(value))
    return f'<c r="{ref}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{safe}</t></is></c>'


def sheet_xml(headers, rows, widths, freeze=True, numeric_cols=(), wrap_cols=()):
    cols = "".join(
        f'<col min="{i + 1}" max="{i + 1}" width="{w}" customWidth="1"/>'
        for i, w in enumerate(widths)
    )
    head = "".join(cell(f"{col_name(i)}1", h, 1) for i, h in enumerate(headers))
    body = []
    for r_i, row in enumerate(rows, start=2):
        cells = []
        for c_i, value in enumerate(row):
            style = 2 if c_i in wrap_cols else 0
            cells.append(cell(f"{col_name(c_i)}{r_i}", value, style))
        body.append(f'<row r="{r_i}">{"".join(cells)}</row>')
    pane = (
        '<sheetViews><sheetView workbookViewId="0">'
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
        "</sheetView></sheetViews>"
        if freeze
        else ""
    )
    last_col = col_name(max(len(headers) - 1, 0))
    autofilter = f'<autoFilter ref="A1:{last_col}{len(rows) + 1}"/>' if rows else ""
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + pane
        + f"<cols>{cols}</cols>"
        + f'<sheetData><row r="1">{head}</row>{"".join(body)}</sheetData>'
        + autofilter
        + "</worksheet>"
    )


STYLES = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    '<fonts count="2">'
    '<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>'
    "</fonts>"
    '<fills count="3">'
    '<fill><patternFill patternType="none"/></fill>'
    '<fill><patternFill patternType="gray125"/></fill>'
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/><bgColor indexed="64"/></patternFill></fill>'
    "</fills>"
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    '<cellXfs count="3">'
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">'
    '<alignment vertical="center" wrapText="1"/></xf>'
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1">'
    '<alignment vertical="top" wrapText="1"/></xf>'
    "</cellXfs>"
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
    "</styleSheet>"
)


def write_xlsx(path, sheets):
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + "".join(
            f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for i in range(len(sheets))
        )
        + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        "</Types>"
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    wb_sheets = "".join(
        f'<sheet name="{escape(name)}" sheetId="{i + 1}" r:id="rId{i + 1}"/>'
        for i, (name, _, _, _, _) in enumerate(sheets)
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f"<sheets>{wb_sheets}</sheets></workbook>"
    )
    wb_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + "".join(
            f'<Relationship Id="rId{i + 1}" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
            f'Target="worksheets/sheet{i + 1}.xml"/>'
            for i in range(len(sheets))
        )
        + f'<Relationship Id="rId{len(sheets) + 1}" '
        'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        "</Relationships>"
    )

    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", root_rels)
        zf.writestr("xl/workbook.xml", workbook)
        zf.writestr("xl/_rels/workbook.xml.rels", wb_rels)
        zf.writestr("xl/styles.xml", STYLES)
        for i, (_, headers, rows, widths, wrap_cols) in enumerate(sheets):
            zf.writestr(
                f"xl/worksheets/sheet{i + 1}.xml",
                sheet_xml(headers, rows, widths, wrap_cols=wrap_cols),
            )


def build_workbook(rows, out_path, source_url, month_scope):
    headers = [
        "№", "Дата", "День недели", "Время", "Спектакль", "Сцена",
        "Длительность", "Возраст", "Цена от, ₽", "Статус",
        "Курс / мастерская", "Ссылка на спектакль", "Билеты", "ID показа",
    ]
    widths = [5, 12, 13, 8, 42, 34, 26, 9, 12, 16, 30, 46, 44, 11]
    data = []
    for i, r in enumerate(rows, start=1):
        data.append([
            i,
            r["date_iso"] or "",
            r["weekday"],
            r["time"],
            r["title"],
            r["venue"],
            r["duration"],
            r["age"],
            r["price_min"],
            r["status"],
            r["course"],
            r["show_url"],
            r["buy_url"],
            int(r["event_id"]) if r["event_id"].isdigit() else r["event_id"],
        ])

    per_show = {}
    for r in rows:
        key = (r["title"], r["venue"])
        item = per_show.setdefault(
            key,
            {"count": 0, "first": r["date_iso"], "last": r["date_iso"], "price": None, "free": 0},
        )
        item["count"] += 1
        item["first"] = min(item["first"], r["date_iso"])
        item["last"] = max(item["last"], r["date_iso"])
        if r["price_min"] and (item["price"] is None or r["price_min"] < item["price"]):
            item["price"] = r["price_min"]
        if not r["sold_out"]:
            item["free"] += 1

    summary = [
        [title, venue, v["count"], v["first"], v["last"], v["price"], v["free"]]
        for (title, venue), v in sorted(per_show.items(), key=lambda kv: kv[0][0])
    ]
    summary_headers = [
        "Спектакль", "Сцена", "Показов", "Первый показ", "Последний показ",
        "Цена от, ₽", "Показов в продаже",
    ]

    info = [
        ["Источник", source_url],
        ["Собрано", dt.datetime.now().strftime("%Y-%m-%d %H:%M")],
        ["Охват", month_scope],
        ["Всего показов", len(rows)],
        ["В продаже", sum(1 for r in rows if not r["sold_out"])],
        ["Билетов нет", sum(1 for r in rows if r["sold_out"])],
        ["Спектаклей", len(per_show)],
    ]

    write_xlsx(
        out_path,
        [
            ("Сеансы", headers, data, widths, (4, 5, 10, 11, 12)),
            ("Сводка", summary_headers, summary, [42, 34, 10, 13, 15, 12, 18], (0, 1)),
            ("О данных", ["Параметр", "Значение"], info, [24, 60], (1,)),
        ],
    )


def main():
    parser = argparse.ArgumentParser(
        description="Афиша Учебного театра Театрального института им. Бориса Щукина в Excel"
    )
    parser.add_argument("-o", "--out", default=None, help="имя выходного .xlsx")
    parser.add_argument("--all-months", action="store_true", help="догрузить каждый месяц отдельно")
    args = parser.parse_args()

    out = args.out or f"shchukin_afisha_{dt.date.today().isoformat()}.xlsx"
    print(f"Источник: {AFISHA}")
    rows = collect(args.all_months)
    if not rows:
        raise SystemExit("Показы не найдены — вёрстка страницы изменилась?")

    scope = "все месяцы постранично" if args.all_months else "текущий список афиши"
    build_workbook(rows, out, AFISHA, scope)

    sold = sum(1 for r in rows if r["sold_out"])
    print(f"Показов: {len(rows)} (в продаже {len(rows) - sold}, без билетов {sold})")
    print(f"Спектаклей: {len({(r['title'], r['venue']) for r in rows})}")
    print(f"Файл: {out}")


if __name__ == "__main__":
    main()
