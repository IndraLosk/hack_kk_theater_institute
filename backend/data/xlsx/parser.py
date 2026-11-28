from io import BytesIO

from openpyxl import load_workbook

from data.xlsx.cells import (
    column_type,
    is_empty_row,
    is_index_row,
    normalize_value,
    DATE_RE,
)
from data.xlsx.dates import dates_for_month, is_day_series, is_weekday_column
from data.xlsx.headers import (
    dedupe,
    display_name,
    header_names,
    month_year,
    row_with_merges,
    split_headers,
)


class XlsxParseError(ValueError):
    pass


def parse_xlsx(data: bytes) -> dict:
    try:
        workbook = load_workbook(BytesIO(data), data_only=True)
    except Exception as exc:  # noqa: BLE001
        raise XlsxParseError("Не удалось прочитать файл как .xlsx") from exc

    sheets: list[dict] = []
    total_rows = 0

    try:
        for sheet in workbook.worksheets:
            parsed_sheet = _parse_sheet(sheet)
            total_rows += len(parsed_sheet["rows"])
            sheets.append(parsed_sheet)
    finally:
        workbook.close()

    return {"sheets": sheets, "rows": total_rows}


def _parse_sheet(sheet) -> dict:
    numbered: list[tuple[int, tuple]] = []
    for row_number, row in enumerate(sheet.iter_rows(values_only=True), start=1):
        if is_empty_row(row):
            continue
        numbered.append((row_number, row))

    if not numbered:
        return {"name": sheet.title, "columns": [], "rows": [], "header_row": 1}

    top_number, top = numbered[0]
    sub_number, sub = numbered[1] if len(numbered) > 1 else (None, None)
    top, sub = split_headers([top] + ([sub] if sub is not None else []))

    body_start = 2 if sub is not None else 1
    body = [row for _, row in numbered[body_start:] if not is_index_row(row)]

    width = max(
        [len(top)] + ([len(sub)] if sub is not None else []) + [len(row) for row in body]
    )

    top_values = row_with_merges(sheet, top_number, top, width)
    sub_values = row_with_merges(sheet, sub_number, sub, width) if sub is not None else []
    names = header_names(top_values, sub_values, width)

    normalized = [
        [normalize_value(value) for value in row] + [None] * (width - len(row)) for row in body
    ]

    weekday_index = next(
        (
            candidate
            for candidate in range(width)
            if is_weekday_column([row[candidate] for row in normalized])
        ),
        None,
    )
    weekday_values = (
        [row[weekday_index] for row in normalized] if weekday_index is not None else []
    )

    columns: list[dict] = []
    for index in range(width):
        values = [row[index] for row in normalized]
        column_type_name = column_type(values)

        if column_type_name == "number":
            month_info = month_year(names[index])
            if month_info and is_day_series(values):
                year, month = month_info
                values = dates_for_month(year, month, values, weekday_values)
                for row_index, value in enumerate(values):
                    normalized[row_index][index] = value
                column_type_name = "date"

        if column_type_name == "date":
            cleaned = [
                value if isinstance(value, str) and DATE_RE.match(value) else None
                for value in values
            ]
            if cleaned != values:
                values = cleaned
                for row_index, value in enumerate(values):
                    normalized[row_index][index] = value

        name = names[index]
        shown = display_name(name, column_type_name)
        columns.append(
            {
                "name": shown,
                "source": name,
                "type": column_type_name,
                "index": index,
                "hidden": name.startswith("Столбец "),
            }
        )

    keep = [index for index, column in enumerate(columns) if column["type"] != "empty"]
    if len(keep) != width:
        columns = [columns[index] for index in keep]
        normalized = [[row[index] for index in keep] for row in normalized]

    dedupe(columns)
    return {
        "name": sheet.title,
        "columns": columns,
        "rows": normalized,
        "header_row": top_number,
    }
