from app.services import datasets
from app.services.errors import ConflictError, NotFoundError, ValidationError
from data.values import coerce
from data.writer import (
    XlsxWriteError,
    append_row,
    create_sheet,
    delete_columns,
)
from data.writer import add_columns as add_sheet_columns


def add_row(
    file: str,
    sheet: str,
    columns: list[dict],
    new: bool = False,
    add_columns: list[dict] | None = None,
    remove_columns: list[str] | None = None,
) -> dict:
    path, parsed = datasets.cached_sheets(file)

    title = (sheet or "").strip()
    if not title:
        raise ValidationError("Укажите название листа")

    try:
        if new:
            _create_sheet(path, parsed, title, columns, add_columns or [])
        else:
            _append_row(
                path,
                parsed,
                title,
                columns,
                add_columns or [],
                remove_columns or [],
            )
    except XlsxWriteError as exc:
        raise ValidationError(str(exc)) from exc

    datasets.drop_caches(path.name)
    return {"status": "ok", "file": path.name, "sheet": title}


def _create_sheet(path, parsed, title: str, columns: list[dict], add_columns: list[dict]) -> None:
    if any(item["name"] == title for item in parsed["sheets"]):
        raise ConflictError("Лист с таким названием уже есть")

    cells = [
        (item["name"].strip(), coerce(item.get("value", "")))
        for item in columns + add_columns
        if item.get("name", "").strip()
    ]

    create_sheet(path, title, cells)


def _append_row(
    path,
    parsed,
    title: str,
    columns: list[dict],
    add_columns: list[dict],
    remove_columns: list[str],
) -> None:
    sheet = next((item for item in parsed["sheets"] if item["name"] == title), None)
    if sheet is None:
        raise NotFoundError("Лист не найден")

    known = {column["name"]: column for column in sheet["columns"]}

    removed = []
    for name in remove_columns:
        column = known.get(name)
        if column is None:
            raise ValidationError(f"Столбец «{name}» не найден")
        removed.append(column["index"])

    removed = sorted(set(removed))
    if removed and len(removed) >= len(sheet["columns"]):
        raise ValidationError("Нельзя удалить все столбцы листа")

    def remap(index: int) -> int:
        return index - sum(1 for item in removed if item < index)

    values: dict[int, object] = {}

    for item in columns:
        column = known.get(item.get("name"))
        if column is None or column["index"] in removed:
            continue

        value = coerce(item.get("value", ""))
        if value is not None:
            values[remap(column["index"])] = value

    base = remap(len(sheet["columns"]))
    fresh: list[str] = []

    for item in add_columns:
        name = item.get("name", "").strip()
        if not name:
            continue

        existing = known.get(name)
        if existing is not None and existing["index"] not in removed:
            raise ValidationError(f"Столбец «{name}» уже есть на листе")

        fresh.append(name)
        value = coerce(item.get("value", ""))
        if value is not None:
            values[base + len(fresh) - 1] = value

    if not values and not fresh and not removed:
        raise ValidationError("Заполните хотя бы одно поле")

    if removed:
        delete_columns(path, title, removed)

    if fresh:
        header_row = int(sheet.get("header_row") or 1)
        add_sheet_columns(path, title, header_row, fresh, base)

    if values:
        append_row(path, title, values)
