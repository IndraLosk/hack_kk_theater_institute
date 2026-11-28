import re
from datetime import date, time

DATE_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
DATE_RU = re.compile(r"^(\d{1,2})\.(\d{1,2})\.(\d{4})$")
TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})$")


def coerce(raw: str):
    """Превращает введённую строку в дату/время/число/текст."""
    text = (raw or "").strip()
    if not text:
        return None

    match = DATE_ISO.match(text)
    if match:
        try:
            return date(*(int(part) for part in match.groups()))
        except ValueError:
            return text

    match = DATE_RU.match(text)
    if match:
        day, month, year = (int(part) for part in match.groups())
        try:
            return date(year, month, day)
        except ValueError:
            return text

    match = TIME_RE.match(text)
    if match:
        hours, minutes = (int(part) for part in match.groups())
        if 0 <= hours < 24 and 0 <= minutes < 60:
            return time(hours, minutes)
        return text

    number = text.replace(" ", "").replace("\u00a0", "").replace(",", ".")

    try:
        return int(number)
    except ValueError:
        pass

    try:
        return float(number)
    except ValueError:
        return text
