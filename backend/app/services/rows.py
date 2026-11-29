import os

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

    original = path.read_bytes()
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
    except Exception as exc:
        # Удаление столбцов, их добавление и запись строки — три отдельных
        # изменения архива. При сбое любого шага возвращаем исходные байты,
        # чтобы пользователь не получил наполовину применённую операцию.
        _restore(path, original)
        datasets.drop_caches(path.name)
        if isinstance(exc, XlsxWriteError):
            raise ValidationError(str(exc)) from exc
        raise

    datasets.drop_caches(path.name)
    return {"status": "ok", "file": path.name, "sheet": title}


def _restore(path, original: bytes) -> None:
    temp = path.with_name(f"{path.stem}.rollback{path.suffix}")
    try:
        temp.write_bytes(original)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def _key(value) -> str:
    return str(value or "").strip().casefold()


def _create_sheet(path, parsed, title: str, columns: list[dict], add_columns: list[dict]) -> None:
    if any(_key(item["name"]) == _key(title) for item in parsed["sheets"]):
        raise ConflictError("Лист с таким названием уже есть")

    cells = [
        (item["name"].strip(), coerce(item.get("value", "")))
        for item in columns + add_columns
        if item.get("name", "").strip()
    ]
    seen = set()
    for name, _ in cells:
        key = _key(name)
        if key in seen:
            raise ValidationError(f"Столбец «{name}» указан несколько раз")
        seen.add(key)

    create_sheet(path, title, cells)


def _append_row(
    path,
    parsed,
    title: str,
    columns: list[dict],
    add_columns: list[dict],
    remove_columns: list[str],
) -> None:
    sheet = next((item for item in parsed["sheets"] if _key(item["name"]) == _key(title)), None)
    if sheet is None:
        raise NotFoundError("Лист не найден")

    # Excel не различает регистр в именах листов; писать нужно в исходный лист.
    title = sheet["name"]
    known = {_key(column["name"]): column for column in sheet["columns"]}

    removed = []
    for name in remove_columns:
        column = known.get(_key(name))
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
        column = known.get(_key(item.get("name")))
        if column is None or column["index"] in removed:
            continue

        value = coerce(item.get("value", ""))
        if value is not None:
            values[remap(column["index"])] = value

    # В разобранной таблице могут быть пропущенные пустые и скрытые колонки,
    # поэтому их количество не совпадает с последним физическим индексом XLSX.
    # Новые поля ставим строго после последнего существующего индекса.
    next_index = max((column["index"] for column in sheet["columns"]), default=-1) + 1
    base = remap(next_index)
    fresh: list[str] = []
    fresh_keys = set()

    for item in add_columns:
        name = item.get("name", "").strip()
        if not name:
            continue

        key = _key(name)
        existing = known.get(key)
        if existing is not None and existing["index"] not in removed:
            raise ValidationError(f"Столбец «{name}» уже есть на листе")
        if key in fresh_keys:
            raise ValidationError(f"Столбец «{name}» указан несколько раз")

        fresh_keys.add(key)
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
