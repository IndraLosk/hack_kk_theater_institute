import re
from datetime import datetime
from pathlib import Path

from app.core.config import get_settings

SUFFIX = ".xlsx"
ALLOWED_SUFFIXES = (SUFFIX,)

_UNSAFE = re.compile(r"[^\w\-. ()\[\]@]+", re.UNICODE)


def uploads_dir() -> Path:
    directory = Path(get_settings().uploads_dir)
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def _clean_name(filename: str) -> str:
    name = Path(filename.replace("\\", "/")).name
    name = _UNSAFE.sub("_", name).strip(" .")
    if not name or not name.lower().endswith(SUFFIX):
        name = (name or "document") + SUFFIX
    return name


def save(filename: str, data: bytes) -> str:
    directory = uploads_dir()
    name = _clean_name(filename)
    stem = Path(name).stem
    candidate = name
    counter = 1

    while (directory / candidate).exists():
        counter += 1
        candidate = f"{stem}-{counter}{SUFFIX}"

    (directory / candidate).write_bytes(data)
    return candidate


def path_for(name: str) -> Path | None:
    if not name:
        return None

    candidate = uploads_dir() / Path(name.replace("\\", "/")).name
    if candidate.suffix.lower() not in ALLOWED_SUFFIXES or not candidate.is_file():
        return None

    return candidate


def list_files() -> list[dict]:
    directory = uploads_dir()
    files = []

    for path in directory.iterdir():
        if not path.is_file() or path.suffix.lower() not in ALLOWED_SUFFIXES:
            continue

        stat = path.stat()
        files.append(
            {
                "name": path.name,
                "size": stat.st_size,
                "modified": datetime.fromtimestamp(stat.st_mtime).isoformat(timespec="seconds"),
            }
        )

    files.sort(key=lambda item: item["modified"], reverse=True)
    return files
