from io import BytesIO
import math

import pandas as pd

from data.decompose_excel import NUMERIC_COLUMNS, RESULT_COLUMNS, load_events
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
    """Декомпозирует отчёт в таблицу мероприятий.

    Если файл не похож на отчёт театра (нет листов вида «Месяц_Год» или
    другой набор колонок), возвращаем обычные листы — приложение продолжает
    работать с произвольной таблицей.
    """
    try:
        frame = load_events(BytesIO(data))
    except Exception:
        return parse_xlsx(data)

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

    return {
        "sheets": [
            {
                "name": "Декомпозированные данные",
                "columns": columns,
                "rows": rows,
            }
        ],
        "rows": len(rows),
    }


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
