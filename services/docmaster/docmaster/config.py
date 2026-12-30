"""Settings, read from the environment. No secret has a default value."""
import os
from dataclasses import dataclass, field


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, "") or default)
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    # Shared with the website. Every request must carry it.
    secret: str = field(default_factory=lambda: os.environ.get("DOCMASTER_SECRET", ""))
    # Files are only fetched from, and written to, these storage hosts.
    storage_hosts: tuple[str, ...] = field(
        default_factory=lambda: tuple(h.strip().lower() for h in os.environ.get("DOCMASTER_STORAGE_HOSTS", "").split(",") if h.strip())
    )
    provider: str = field(default_factory=lambda: os.environ.get("DOCMASTER_AI_PROVIDER", "anthropic").lower())
    model: str = field(default_factory=lambda: os.environ.get("DOCMASTER_AI_MODEL", ""))
    ai_base_url: str = field(default_factory=lambda: os.environ.get("DOCMASTER_AI_BASE_URL", ""))
    max_file_bytes: int = field(default_factory=lambda: _int("DOCMASTER_MAX_FILE_MB", 50) * 1024 * 1024)
    max_unpacked_bytes: int = field(default_factory=lambda: _int("DOCMASTER_MAX_UNPACKED_MB", 400) * 1024 * 1024)
    max_ocr_pages: int = field(default_factory=lambda: _int("DOCMASTER_MAX_OCR_PAGES", 30))
    office_timeout: int = field(default_factory=lambda: _int("DOCMASTER_OFFICE_TIMEOUT", 120))


def settings() -> Settings:
    return Settings()
