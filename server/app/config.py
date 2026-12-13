from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Конфигурация приложения. Значения по умолчанию — только для локальной разработки."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./data/craftbuddy.db"
    jwt_secret: str = "dev-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_ttl_seconds: int = 30 * 24 * 60 * 60
    refresh_token_ttl_seconds: int = 90 * 24 * 60 * 60
    ticket_ttl_seconds: int = 120
    supabase_url: str = ""
    supabase_service_role_key: SecretStr = SecretStr("")

    vk_client_id: str = ""
    vk_authorize_url: str = "https://id.vk.ru/authorize"
    vk_token_url: str = "https://id.vk.ru/oauth2/auth"
    vk_user_info_url: str = "https://id.vk.ru/oauth2/user_info"
    vk_redirect_uri: str = "http://localhost:8000/auth/vk/callback"

    # Демо-режим без кабинета VK ID: тот же контракт, но без внешних запросов
    mock_vk: bool = True
    mock_vk_birthday: str = "01.01.1990"

    app_deep_link: str = "craftbuddy://auth/vk"
    app_web_url: str = "http://localhost:8081/auth/callback"
    # Внешние origin'ы, куда разрешено вернуть пользователя (через запятую).
    # localhost и 127.0.0.1 разрешены всегда и здесь не нужны.
    app_allowed_web_origins: str = "https://aktyr.github.io"
    cors_origins: str = "*"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def allowed_web_origin_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.app_allowed_web_origins.split(",")
            if origin.strip()
        ]

    @property
    def data_dir(self) -> Path:
        return Path("data")


settings = Settings()
