import logging

from app.services import storage
from app.services.errors import (
    PayloadTooLargeError,
    UnsupportedFormatError,
    ValidationError,
)
from data.events import parse_events
from data.xlsx import XlsxParseError

logger = logging.getLogger(__name__)

ALLOWED_SUFFIXES = (".xlsx",)
MAX_UPLOAD_BYTES = 20 * 1024 * 1024


def store_upload(filename: str, data: bytes) -> str:
    if not filename.lower().endswith(ALLOWED_SUFFIXES):
        raise UnsupportedFormatError("Поддерживаются только файлы .xlsx")

    if not data:
        raise ValidationError("Файл пустой")

    if len(data) > MAX_UPLOAD_BYTES:
        raise PayloadTooLargeError("Файл больше 20 МБ")

    try:
        parsed = parse_events(data)
    except XlsxParseError as exc:
        raise ValidationError(str(exc)) from exc

    stored_name = storage.save(filename, data)
    logger.info(
        "Сохранён файл %s (листов %d, строк %d)",
        stored_name,
        len(parsed["sheets"]),
        parsed["rows"],
    )

    return stored_name
