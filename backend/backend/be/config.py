import os

from dotenv import load_dotenv

load_dotenv()


def _as_bool(value: str | None, default: bool) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "t", "yes", "y", "on"}


class Config:
    _configured_database_url = os.getenv("DATABASE_URL")
    DATABASE_URL = (
        _configured_database_url
        if _configured_database_url and _configured_database_url.startswith("sqlite:")
        else "sqlite:///shiftlogic.db"
    )
    PORT = int(os.getenv("PORT", "5000"))
    ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "*")
    FLASK_DEBUG = _as_bool(os.getenv("FLASK_DEBUG"), default=True)