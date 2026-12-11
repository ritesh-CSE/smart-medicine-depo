"""Runtime configuration for the ML service (read from environment / .env)."""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=SERVICE_ROOT / ".env", extra="ignore")

    model_dir: Path = Field(default=SERVICE_ROOT / "models")
    forecast_window_days: int = Field(default=7, ge=1, le=60)
    cors_origins: str = "http://localhost:4000"

    @property
    def resolved_model_dir(self) -> Path:
        path = self.model_dir
        return path if path.is_absolute() else SERVICE_ROOT / path

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
