from threading import Lock
from typing import Callable

_cache: dict[str, tuple[float, dict]] = {}
_lock = Lock()


def get(name: str, version: float, build: Callable[[], dict]) -> dict:
    with _lock:
        cached = _cache.get(name)
        if cached is not None and cached[0] == version:
            return cached[1]

    value = build()

    with _lock:
        _cache[name] = (version, value)

    return value


def drop(name: str) -> None:
    with _lock:
        _cache.pop(name, None)
