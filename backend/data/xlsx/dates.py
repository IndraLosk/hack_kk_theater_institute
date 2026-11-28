import calendar
from datetime import date

WEEKDAYS = {"пн": 0, "вт": 1, "ср": 2, "чт": 3, "пт": 4, "сб": 5, "вс": 6}


def is_day_series(values: list) -> bool:
    filled = [value for value in values if value is not None]
    if len(filled) < 5:
        return False
    if not all(
        isinstance(value, (int, float)) and not isinstance(value, bool) and float(value).is_integer()
        for value in filled
    ):
        return False
    return all(1 <= int(value) <= 31 for value in filled)


def is_weekday_column(values: list) -> bool:
    filled = [value for value in values if value is not None]
    if len(filled) < 5:
        return False
    tokens = [str(value).strip().lower() for value in filled]
    return all(token in WEEKDAYS for token in tokens)


def dates_for_month(year: int, month: int, values: list, weekdays: list) -> list[str | None]:
    last_day = calendar.monthrange(year, month)[1]
    cursor = 1
    result: list[str | None] = []

    for index, value in enumerate(values):
        label = weekdays[index] if index < len(weekdays) else None
        target = WEEKDAYS.get(str(label).strip().lower()) if isinstance(label, str) else None

        numeric = None
        if (
            isinstance(value, (int, float))
            and not isinstance(value, bool)
            and float(value).is_integer()
        ):
            candidate = int(value)
            if 1 <= candidate <= last_day:
                numeric = candidate

        day = None
        if target is not None:
            day = next(
                (
                    candidate
                    for candidate in range(cursor, last_day + 1)
                    if date(year, month, candidate).weekday() == target
                ),
                None,
            )
        if day is None:
            day = numeric

        result.append(date(year, month, day).isoformat() if day else None)
        if day:
            cursor = day + 1

    return result
