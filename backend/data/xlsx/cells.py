import re
from datetime import date, datetime, time

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")
TIME_RE = re.compile(r"^\d{2}:\d{2}$")


def normalize_value(value):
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


def column_type(values: list) -> str:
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


def is_empty_row(row: tuple) -> bool:
    return all(value is None or str(value).strip() == "" for value in row)


def is_index_row(row: list) -> bool:
    values = [value for value in row if value is not None]
    if len(values) < 3:
        return False
    if not all(isinstance(value, (int, float)) and not isinstance(value, bool) for value in values):
        return False
    return all(abs(values[index] - (index + 1)) < 1e-9 for index in range(len(values)))
