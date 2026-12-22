from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_ENV_FILE = REPO_ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(DEFAULT_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # TourAPI
    tour_api_base_url: str = "https://apis.data.go.kr/B551011/KorService2"
    tour_api_service_key: str = ""
    tour_api_key_encoded: bool = False
    tour_api_mobile_os: str = "ETC"
    tour_api_mobile_app: str = "TourBoardApp"
    tour_api_timeout_seconds: float = 8.0
    tour_api_daily_limit: int = 1000
    tour_api_soft_limit: int = 900

    # Database
    database_url: str = "sqlite+aiosqlite:///./data/app.db"
    supabase_url: str = ""
    supabase_publishable_key: str = ""

    # Security & Board
    ip_hash_secret: str = "dev-only-change-me-in-env"
    report_blind_threshold: int = 5
    allowed_origins: str = (
        "http://127.0.0.1:4173,http://localhost:4173,"
        "http://127.0.0.1:5173,http://localhost:5173,"
        "http://127.0.0.1:8000,http://localhost:8000"
    )
    trust_proxy_headers: bool = False
    rate_limit_enabled: bool = True
    dev_key_setup_enabled: bool = True

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def resolved_database_url(self) -> str:
        prefix = "sqlite+aiosqlite:///./"
        if self.database_url.startswith(prefix):
            rel = self.database_url[len(prefix):]
            abs_path = (BACKEND_DIR / rel).resolve()
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            return f"sqlite+aiosqlite:///{abs_path}"
        return self.database_url


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
