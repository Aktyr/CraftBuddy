from dataclasses import dataclass

import httpx

from .config import settings


class VkError(RuntimeError):
    """VK недоступен или вернул ошибку — наружу отдаём понятный код, а не трейсбек."""


@dataclass
class VkUser:
    vk_id: str
    first_name: str
    last_name: str
    birthday: str
    gender: str
    photo_url: str


def native_redirect_uri() -> str:
    """Redirect URI нативного VK ID SDK: ``vk<client_id>://vk.ru/blank.html``.

    Значение задано протоколом SDK и должно совпадать с Manifest Placeholders
    приложения. Для веб-потока используется отдельный https-адрес из настроек.
    """
    return f"vk{settings.vk_client_id}://vk.ru/blank.html"


async def exchange_code(
    code: str,
    code_verifier: str,
    device_id: str,
    redirect_uri: str | None = None,
    state: str | None = None,
) -> str:
    """Меняет authorization code на access token. Секрет приложения при этом не нужен."""
    data = {
        "grant_type": "authorization_code",
        "code": code,
        "code_verifier": code_verifier,
        "client_id": settings.vk_client_id,
        "device_id": device_id,
        "redirect_uri": redirect_uri or settings.vk_redirect_uri,
    }
    if state:
        data["state"] = state
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(settings.vk_token_url, data=data)
    except httpx.HTTPError as error:
        raise VkError(f"token exchange failed: {error}") from error

    if response.status_code != 200:
        raise VkError(f"token exchange failed: {response.status_code}")

    token = response.json().get("access_token")
    if not token:
        raise VkError("token exchange returned no access_token")
    return token


async def fetch_user(access_token: str, device_id: str) -> VkUser:
    """Забирает профиль. Базовые scope VK ID содержат дату рождения — она нужна для 18+."""
    data = {
        "access_token": access_token,
        "client_id": settings.vk_client_id,
        "device_id": device_id,
    }
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.post(settings.vk_user_info_url, data=data)
    except httpx.HTTPError as error:
        raise VkError(f"user_info failed: {error}") from error

    if response.status_code != 200:
        raise VkError(f"user_info failed: {response.status_code}")

    payload = response.json()
    user = payload.get("user", payload)
    return VkUser(
        vk_id=str(user.get("user_id") or user.get("id") or ""),
        first_name=str(user.get("first_name") or ""),
        last_name=str(user.get("last_name") or ""),
        birthday=str(user.get("birthday") or ""),
        gender="female" if str(user.get("sex")) == "1" else "male",
        photo_url=str(user.get("photo_200") or user.get("photo_100") or ""),
    )


async def mock_user() -> VkUser:
    """Демо-пользователь для MOCK_VK: весь путь auth работает без кабинета VK ID."""
    return VkUser(
        vk_id="mock-vk-user",
        first_name="Тест",
        last_name="Пользователь",
        birthday=settings.mock_vk_birthday,
        gender="male",
        photo_url="",
    )
