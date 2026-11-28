from io import BytesIO
import math

import pandas as pd

from data.decompose_excel import NUMERIC_COLUMNS, RESULT_COLUMNS, load_events
from data.xlsx import XlsxParseError

NUMERIC_RESULT_COLUMNS = NUMERIC_COLUMNS | {
    "прибыль",
    "заполненность_зала",
    "строка_excel",
}


def parse_events(data: bytes) -> dict:
    try:
        frame = load_events(BytesIO(data))
    except Exception as exc:
        message = str(exc) or "Не удалось декомпозировать Excel-файл"
        raise XlsxParseError(message) from exc

    columns = [
        {
            "name": name,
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
