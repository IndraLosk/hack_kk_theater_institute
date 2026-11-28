from app.services import cache, storage
from app.services.errors import NotFoundError, ValidationError
from data.xlsx import XlsxParseError, parse_xlsx


def list_files() -> list[dict]:
    return storage.list_files()


def load_dataset(file: str) -> dict:
    path = storage.path_for(file)
    if path is None:
        raise NotFoundError("Файл не найден")

    try:
        parsed = cache.get(path.name, path.stat().st_mtime, lambda: parse_xlsx(path.read_bytes()))
    except XlsxParseError as exc:
        raise ValidationError(str(exc)) from exc

    return {
        "filename": path.name,
        "rows": parsed["rows"],
        "sheets": parsed["sheets"],
    }


def cached_sheets(file: str) -> tuple:
    """Возвращает (path, разобранный файл) для дальнейшей обработки."""
    path = storage.path_for(file)
    if path is None:
        raise NotFoundError("Файл не найден")

    parsed = cache.get(path.name, path.stat().st_mtime, lambda: parse_xlsx(path.read_bytes()))
    return path, parsed
