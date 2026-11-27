from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
import os

BACKEND_DIR = Path(__file__).resolve().parents[2]


def _split(raw: str) -> list[str]:
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    app_name: str = "hack_kk_theater_institute"
    version: str = "0.1.0"
    api_prefix: str = ""
    cors_origins: list[str] = field(default_factory=lambda: ["*"])
    uploads_dir: str = field(default_factory=lambda: str(BACKEND_DIR / "uploads"))


@lru_cache
def get_settings() -> Settings:
    return Settings(
        app_name=os.getenv("APP_NAME", Settings.app_name),
        version=os.getenv("APP_VERSION", Settings.version),
        api_prefix=os.getenv("API_PREFIX", Settings.api_prefix),
        cors_origins=_split(os.getenv("CORS_ORIGINS", "*")),
        uploads_dir=os.getenv("UPLOADS_DIR", Settings().uploads_dir),
    )
