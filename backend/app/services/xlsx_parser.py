import re
from datetime import date, datetime, time
from io import BytesIO

from openpyxl import load_workbook

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")
MONTH_RE = re.compile(r"([а-яё]{3,})[\s_\-]*(\d{4})", re.IGNORECASE)

MONTHS = {
    "янв": 1,
    "фев": 2,
    "мар": 3,
    "апр": 4,
    "май": 5,
    "июн": 6,
    "июл": 7,
    "авг": 8,
    "сен": 9,
    "окт": 10,
    "ноя": 11,
    "дек": 12,
}


class XlsxParseError(ValueError):
    pass


def _normalize_value(value):
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, datetime):
        if value.time() == time(0, 0):
            return value.date().isoformat()
        return value.isoformat(sep=" ", timespec="minutes")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, time):
        return value.strftime("%H:%M")
    if isinstance(value, (int, float)):
        return value
    text = str(value).strip()
    return text or None


def _column_type(values: list) -> str:
    filled = [value for value in values if value is not None]
    if not filled:
        return "empty"

    numbers = sum(
        1 for value in filled if isinstance(value, (int, float)) and not isinstance(value, bool)
    )
    if numbers / len(filled) >= 0.6:
        return "number"

    dates = sum(1 for value in filled if isinstance(value, str) and DATE_RE.match(value))
    if dates / len(filled) >= 0.6:
        return "date"

    times = sum(1 for value in filled if isinstance(value, str) and TIME_RE.match(value))
    if times / len(filled) >= 0.6:
        return "time"

    return "text"


def _cap(text: str) -> str:
    if text and text[0].isalpha():
        return text[0].upper() + text[1:]
    return text


def _cap_parts(name: str) -> str:
    return ", ".join(_cap(part.strip()) for part in name.split(","))


def _month_year(text: str) -> tuple[int, int] | None:
    match = MONTH_RE.search(text or "")
    if not match:
        return None

    month = MONTHS.get(match.group(1)[:3].lower())
    if month is None:
        return None

    return int(match.group(2)), month


def _is_day_series(values: list) -> bool:
    filled = [value for value in values if value is not None]
    if len(filled) < 5:
        return False
    if not all(
        isinstance(value, (int, float)) and not isinstance(value, bool) and float(value).is_integer()
        for value in filled
    ):
        return False
    return all(1 <= int(value) <= 31 for value in filled)


def _day_to_iso(value, year: int, month: int) -> str | None:
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return None
    try:
        return date(year, month, int(value)).isoformat()
    except ValueError:
        return None


def _is_empty(row: tuple[object, ...]) -> bool:
    return all(value is None or str(value).strip() == "" for value in row)


def _is_index_row(row: list) -> bool:
    values = [value for value in row if value is not None]
    if len(values) < 3:
        return False
    if not all(isinstance(value, (int, float)) and not isinstance(value, bool) for value in values):
        return False
    return all(abs(values[index] - (index + 1)) < 1e-9 for index in range(len(values)))


def _split_headers(rows: list[tuple]) -> tuple[tuple, tuple | None]:
    top = rows[0]
    if len(rows) < 2:
        return top, None

    second = rows[1]
    filled = [value for value in second if value is not None and str(value).strip() != ""]
    has_gap = any(value is None or str(value).strip() == "" for value in top)

    if not filled or not has_gap:
        return top, None
    if not all(isinstance(value, str) for value in filled):
        return top, None
    if any(DATE_RE.match(value) or TIME_RE.match(value) for value in filled):
        return top, None

    return top, second


def _merge_headers(top: tuple, sub: tuple | None) -> list[str]:
    parents: list[str] = []
    current = ""
    for value in top:
        text = str(value).strip() if value is not None else ""
        if text:
            current = text
        parents.append(current)

    width = max(len(top), len(sub) if sub else 0)
    names: list[str] = []

    for index in range(width):
        parent = parents[index] if index < len(parents) else (parents[-1] if parents else "")
        child = ""
        if sub and index < len(sub) and sub[index] is not None:
            child = str(sub[index]).strip()

        name = ", ".join(part for part in (parent, child) if part)
        names.append(name or f"Столбец {index + 1}")

    return names


def _dedupe(columns: list[dict]) -> None:
    seen: dict[str, int] = {}
    for column in columns:
        name = column["name"]
        count = seen.get(name, 0) + 1
        seen[name] = count
        if count > 1:
            column["name"] = f"{name} {count}"


def parse_xlsx(data: bytes) -> dict:
    try:
        workbook = load_workbook(BytesIO(data), data_only=True, read_only=True)
    except Exception as exc:  # noqa: BLE001
        raise XlsxParseError("Не удалось прочитать файл как .xlsx") from exc

    sheets: list[dict] = []
    total_rows = 0

    try:
        for sheet in workbook.worksheets:
            rows = [row for row in sheet.iter_rows(values_only=True) if not _is_empty(row)]
            if not rows:
                sheets.append({"name": sheet.title, "columns": [], "rows": []})
                continue

            top, sub = _split_headers(rows)
            body = [row for row in rows[2 if sub is not None else 1 :] if not _is_index_row(row)]

            names = _merge_headers(top, sub)
            width = max([len(names)] + [len(row) for row in body])
            names += [f"Столбец {index + 1}" for index in range(len(names), width)]

            normalized = [
                [_normalize_value(value) for value in row] + [None] * (width - len(row))
                for row in body
            ]

            columns: list[dict] = []
            for index in range(width):
                values = [row[index] for row in normalized]
                column_type = _column_type(values)

                if column_type == "number":
                    month_info = _month_year(names[index])
                    if month_info and _is_day_series(values):
                        year, month = month_info
                        values = [
                            _day_to_iso(value, year, month) if isinstance(value, (int, float)) else value
                            for value in values
                        ]
                        for row_index, value in enumerate(values):
                            normalized[row_index][index] = value
                        column_type = "date"

                name = "Дата" if column_type == "date" else _cap_parts(names[index])
                columns.append({"name": name, "type": column_type, "index": index})

            keep = [index for index, column in enumerate(columns) if column["type"] != "empty"]
            if len(keep) != width:
                columns = [columns[index] for index in keep]
                normalized = [[row[index] for index in keep] for row in normalized]

            _dedupe(columns)
            total_rows += len(normalized)
            sheets.append({"name": sheet.title, "columns": columns, "rows": normalized})
    finally:
        workbook.close()

    return {"sheets": sheets, "rows": total_rows}
