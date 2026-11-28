from app.services import cache, datasets
from app.services.errors import ConflictError, NotFoundError, ValidationError
from data.values import coerce
from data.writer import XlsxWriteError, append_row, create_sheet


def add_row(file: str, sheet: str, columns: list[dict], new: bool = False) -> dict:
    path, parsed = datasets.cached_sheets(file)

    title = (sheet or "").strip()
    if not title:
        raise ValidationError("Укажите название листа")

    try:
        if new:
            _create_sheet(path, parsed, title, columns)
        else:
            _append_row(path, parsed, title, columns)
    except XlsxWriteError as exc:
        raise ValidationError(str(exc)) from exc

    cache.drop(path.name)
    return {"status": "ok", "file": path.name, "sheet": title}


def _create_sheet(path, parsed, title: str, columns: list[dict]) -> None:
    if any(item["name"] == title for item in parsed["sheets"]):
        raise ConflictError("Лист с таким названием уже есть")

    cells = [
        (item["name"].strip(), coerce(item.get("value", "")))
        for item in columns
        if item.get("name", "").strip()
    ]

    create_sheet(path, title, cells)


def _append_row(path, parsed, title: str, columns: list[dict]) -> None:
    sheet = next((item for item in parsed["sheets"] if item["name"] == title), None)
    if sheet is None:
        raise NotFoundError("Лист не найден")

    known = {column["name"]: column for column in sheet["columns"]}
    values: dict[int, object] = {}

    for item in columns:
        column = known.get(item.get("name"))
        if column is None:
            continue

        value = coerce(item.get("value", ""))
        if value is not None:
            values[column["index"]] = value

    if not values:
        raise ValidationError("Заполните хотя бы одно поле")

    append_row(path, title, values)
