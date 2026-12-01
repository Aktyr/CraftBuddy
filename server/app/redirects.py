"""Куда серверу разрешено возвращать пользователя после входа через VK.

VK всегда возвращает на наш callback, а уже оттуда мы отправляем человека в
приложение. Адрес приложения лучше знает клиент: в Expo Go хост и порт
меняются от запуска к запуску, да и веб может подняться не на 8081. Поэтому
клиент может прислать свой адрес, но принимать его без проверки нельзя —
иначе наш домен превратится в открытый редирект. Отсюда белый список.
"""

from __future__ import annotations

from urllib.parse import urlsplit

from .config import settings

# Схемы приложения: craftbuddy — dev/prod-сборка, exp/exps — Expo Go
NATIVE_SCHEMES = frozenset({"craftbuddy", "exp", "exps"})
WEB_SCHEMES = frozenset({"http", "https"})
CALLBACK_PATH = "/auth/callback"
LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


class ReturnUrlError(ValueError):
    """Адрес возврата не прошёл проверку."""


def _web_origins() -> set[str]:
    """Локальные адреса разрешены всегда, внешние — только из настроек."""
    origins = {origin.rstrip("/") for origin in settings.allowed_web_origin_list}
    web_url = urlsplit(settings.app_web_url)
    if web_url.scheme and web_url.netloc:
        origins.add(f"{web_url.scheme}://{web_url.netloc}".lower())
    return origins


def _check_web(parts) -> None:
    if parts.scheme not in WEB_SCHEMES:
        raise ReturnUrlError("web redirect must be http or https")
    if not parts.path.rstrip("/").endswith(CALLBACK_PATH):
        raise ReturnUrlError(f"web redirect must point to {CALLBACK_PATH}")

    host = (parts.hostname or "").lower()
    if not host:
        raise ReturnUrlError("web redirect has no host")
    if parts.username or parts.password:
        raise ReturnUrlError("credentials in redirect URL are not allowed")
    if host in LOCAL_HOSTS:
        return

    origin = f"{parts.scheme}://{parts.netloc}".lower()
    if origin not in _web_origins():
        raise ReturnUrlError("web redirect origin is not allowed")


def _check_native(parts) -> None:
    if parts.scheme not in NATIVE_SCHEMES:
        raise ReturnUrlError("native redirect must use an app scheme")

    if parts.scheme == "craftbuddy":
        # dev-сборка: craftbuddy://auth/vk
        if parts.netloc != "auth" or parts.path != "/vk":
            raise ReturnUrlError("craftbuddy redirect must be craftbuddy://auth/vk")
        return

    # Expo Go: exp://192.168.1.5:8081/--/auth/vk
    if not parts.path.endswith("/--/auth/vk"):
        raise ReturnUrlError("expo redirect must end with /--/auth/vk")


def resolve_return_url(raw: str | None, platform: str) -> str | None:
    """Проверяет присланный клиентом адрес возврата.

    Пустое значение — не ошибка: сервер вернёт на адрес из настроек. Всё
    остальное либо проходит проверку и попадает в PKCE-сессию, либо даёт
    ``ReturnUrlError``.
    """
    candidate = (raw or "").strip()
    if not candidate:
        return None

    parts = urlsplit(candidate)
    if parts.query or parts.fragment:
        # Сервер сам дописывает ?ticket=…, поэтому чужие параметры несовместимы
        raise ReturnUrlError("redirect URL must not contain query or fragment")

    if platform == "web":
        _check_web(parts)
    else:
        _check_native(parts)

    return candidate
