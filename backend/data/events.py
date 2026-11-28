from io import BytesIO
import math

import pandas as pd

from data.decompose_excel import NUMERIC_COLUMNS, RESULT_COLUMNS, get_year_month, load_events
from data.xlsx import XlsxParseError, parse_xlsx

NUMERIC_RESULT_COLUMNS = NUMERIC_COLUMNS | {
    "прибыль",
    "заполненность_зала",
    "строка_excel",
}

COLUMN_LABELS = {
    "дата": "Дата",
    "день_недели": "День недели",
    "время": "Время",
    "мероприятие": "Мероприятие",
    "плановое_количество": "План, количество",
    "плановая_сумма": "План, сумма",
    "фактическое_количество": "Факт, количество",
    "фактическая_сумма": "Факт, сумма",
    "расходы": "Расходы",
    "гонорар": "Гонорар",
    "РАО": "РАО",
    "прибыль": "Прибыль",
    "примечание": "Примечание",
    "заполненность_зала": "Заполненность зала, %",
    "лист": "Лист",
    "строка_excel": "Строка в Excel",
}


def parse_events(data: bytes) -> dict:
    """Возвращает нормализованный отчёт театра или обычные листы XLSX.

    Пользовательские листы, добавленные к отчёту, сохраняются рядом с
    декомпозированными данными. Ошибки внутри распознанного месячного отчёта
    не скрываем: иначе повреждённые значения незаметно меняют режим разбора.
    """
    source = parse_xlsx(data)
    try:
        frame = load_events(BytesIO(data))
    except Exception as exc:
        raise XlsxParseError(f"Не удалось разобрать отчёт театра: {exc}") from exc

    if frame.empty:
        return source

    columns = [
        {
            "name": COLUMN_LABELS.get(name, name),
            "source": name,
            "type": _column_type(name),
            "index": index,
            "hidden": False,
        }
        for index, name in enumerate(RESULT_COLUMNS)
    ]
    rows = [
        [_json_value(value) for value in row]
        for row in frame.reindex(columns=RESULT_COLUMNS).itertuples(index=False, name=None)
    ]

    sheets = [
        {
            "name": "Декомпозированные данные",
            "columns": columns,
            "rows": rows,
        }
    ]
    extra_sheets = [sheet for sheet in source["sheets"] if not _is_month_sheet(sheet["name"])]
    sheets.extend(extra_sheets)

    return {
        "sheets": sheets,
        "rows": len(rows) + sum(len(sheet["rows"]) for sheet in extra_sheets),
    }


def _is_month_sheet(name: str) -> bool:
    try:
        get_year_month(name)
    except ValueError:
        return False
    return True


def _column_type(name: str) -> str:
    if name == "дата":
        return "date"
    if name == "время":
        return "time"
    if name in NUMERIC_RESULT_COLUMNS:
        return "number"
    return "text"


def _json_value(value):
    if value is None or pd.isna(value):
        return None
    if isinstance(value, pd.Timestamp):
        return value.date().isoformat()
    if hasattr(value, "item"):
        value = value.item()
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value
