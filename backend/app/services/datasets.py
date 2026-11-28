from app.services import cache, storage
from app.services.errors import NotFoundError, ValidationError
from data.events import parse_events
from data.xlsx import XlsxParseError, parse_xlsx


def list_files() -> list[dict]:
    return storage.list_files()


def load_dataset(file: str) -> dict:
    path = storage.path_for(file)
    if path is None:
        raise NotFoundError("Файл не найден")

    try:
        version = path.stat().st_mtime
        parsed = cache.get(
            f"events:{path.name}",
            version,
            lambda: parse_events(path.read_bytes()),
        )
        source = cache.get(
            f"xlsx:{path.name}",
            version,
            lambda: parse_xlsx(path.read_bytes()),
        )
    except XlsxParseError as exc:
        raise ValidationError(str(exc)) from exc

    return {
        "filename": path.name,
        "rows": parsed["rows"],
        "sheets": parsed["sheets"],
        "source_sheets": [
            {
                "name": sheet["name"],
                "columns": sheet["columns"],
                "header_row": sheet.get("header_row", 1),
            }
            for sheet in source["sheets"]
        ],
    }


def cached_sheets(file: str) -> tuple:
    """Возвращает (path, разобранный файл) для дальнейшей обработки."""
    path = storage.path_for(file)
    if path is None:
        raise NotFoundError("Файл не найден")

    parsed = cache.get(
        f"xlsx:{path.name}",
        path.stat().st_mtime,
        lambda: parse_xlsx(path.read_bytes()),
    )
    return path, parsed


def drop_caches(name: str) -> None:
    cache.drop(f"events:{name}")
    cache.drop(f"xlsx:{name}")
