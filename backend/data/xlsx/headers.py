import re
from datetime import date, datetime

from data.xlsx.cells import DATE_RE, TIME_RE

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


def header_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, date):
        return value.isoformat()
    return str(value).strip()


def split_headers(rows: list[tuple]) -> tuple[tuple, tuple | None]:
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


def row_with_merges(sheet, row_number: int | None, row: tuple, width: int) -> list:
    values = list(row) + [None] * (width - len(row))
    if row_number is None:
        return values

    for merged in sheet.merged_cells.ranges:
        if not (merged.min_row <= row_number <= merged.max_row):
            continue
        if merged.min_row < row_number:
            continue
        value = sheet.cell(row=merged.min_row, column=merged.min_col).value
        for column in range(merged.min_col, min(merged.max_col, width) + 1):
            values[column - 1] = value

    return values


def header_names(top_values: list, sub_values: list, width: int) -> list[str]:
    names: list[str] = []

    for index in range(width):
        parent = header_text(top_values[index])
        child = header_text(sub_values[index]) if sub_values else ""
        name = ", ".join(part for part in (parent, child) if part)
        names.append(name or f"Столбец {index + 1}")

    return names


def month_year(text: str) -> tuple[int, int] | None:
    match = MONTH_RE.search(text or "")
    if not match:
        return None

    month = MONTHS.get(match.group(1)[:3].lower())
    if month is None:
        return None

    return int(match.group(2)), month


def dedupe(columns: list[dict]) -> None:
    seen: dict[str, int] = {}
    for column in columns:
        name = column["name"]
        count = seen.get(name, 0) + 1
        seen[name] = count
        if count > 1:
            column["name"] = f"{name} {count}"


def _capitalize(part: str) -> str:
    if part and part[0].isalpha():
        return part[0].upper() + part[1:]
    return part


def display_name(name: str, column_type: str) -> str:
    if column_type == "date":
        return "Дата"

    parts = [part.strip() for part in name.split(",")]
    pretty = ", ".join(_capitalize(part) for part in parts if part)
    return pretty or name
