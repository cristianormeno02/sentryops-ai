"""Configuración centralizada y tipada mediante pydantic-settings (OWASP API3)."""

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuración de entorno para SentryOps AI."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "SentryOps AI — SGN LA"
    app_version: str = "2.0.0"

    # Google Gemini API (SecretStr evita exposición accidental en logs o stack traces)
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-2.5-flash"

    # Base de datos (SQLite local o PostgreSQL en producción)
    database_url: str = "sqlite:///./sentryops.db"

    # CORS
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Seguridad OWASP API4 & FinOps
    rate_limit_per_min: int = 30
    daily_budget_usd: float = 1.0

    # Circuit Breaker
    cb_failure_threshold: int = 3
    cb_recovery_seconds: int = 30

    def cors_origins_list(self) -> list[str]:
        """Retorna la lista limpia de orígenes CORS permitidos."""
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


settings = Settings()
