import base64
import hashlib
import secrets
from datetime import date
from urllib.parse import urlencode

import jwt
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import vk
from ..age import is_adult, parse_birthday
from ..config import settings
from ..db import get_db
from ..models import AuthTicket, PkceSession, Profile, User, now_ms
from ..redirects import ReturnUrlError, resolve_return_url
from ..schemas import (
    NativeAuthRequest,
    RefreshRequest,
    StartRequest,
    StartResponse,
    TicketRequest,
    TokenResponse,
)
from ..security import REFRESH, create_access_token, create_refresh_token, decode_token
from ..serializers import user_to_out

router = APIRouter(prefix="/auth", tags=["auth"])


def _code_challenge(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def _authorize_url(state: str, challenge: str) -> str:
    query = urlencode(
        {
            "response_type": "code",
            "client_id": settings.vk_client_id,
            "redirect_uri": settings.vk_redirect_uri,
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "scope": "email",
        }
    )
    return f"{settings.vk_authorize_url}?{query}"


def _callback_url(request: Request) -> str:
    """Callback на том же хосте, по которому клиент пришёл к API.

    В MOCK_VK браузер телефона открывает этот адрес. ``localhost`` здесь
    указывал бы на сам телефон, поэтому берём реальный host из запроса —
    в Expo Go это LAN-адрес компьютера с API.
    """
    return f"{str(request.base_url).rstrip('/')}/auth/vk/callback"


def _redirect_base(platform: str) -> str:
    return settings.app_web_url if platform == "web" else settings.app_deep_link


def _redirect(
    base: str, *, ticket: str | None = None, error: str | None = None
) -> RedirectResponse:
    params = {key: value for key, value in {"ticket": ticket, "error": error}.items() if value}
    url = f"{base}?{urlencode(params)}" if params else base
    return RedirectResponse(url, status_code=status.HTTP_302_FOUND)


def _upsert_user(db: Session, vk_user: vk.VkUser) -> User:
    user = None
    if vk_user.vk_id:
        user = db.scalar(select(User).where(User.vk_id == vk_user.vk_id))

    if user is None:
        user = User(vk_id=vk_user.vk_id or None)
        db.add(user)
        db.flush()
        db.add(Profile(user_id=user.id, gender=vk_user.gender))

    user.first_name = vk_user.first_name
    user.last_name = vk_user.last_name
    user.birthday = vk_user.birthday
    user.gender = vk_user.gender
    user.photo_url = vk_user.photo_url
    user.last_login_at = now_ms()
    db.commit()
    return user


def _tokens(db: Session, user: User) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(user.id),
        refresh_token=create_refresh_token(user.id),
        user=user_to_out(user, db.get(Profile, user.id)),
    )


@router.post("/vk/start", response_model=StartResponse)
def start(
    payload: StartRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> StartResponse:
    """Создаёт PKCE-сессию и отдаёт URL, куда отправить пользователя.

    state и code_verifier генерирует сервер: клиенту они не нужны, а verifier
    не должен покидать сервер. Режим приходит от клиента явно: ``vk`` —
    настоящий VK ID, ``demo`` — заглушка, доступная только при MOCK_VK.
    Без разделения демо-кнопка молча подменяла бы реальный вход.
    """
    try:
        return_url = resolve_return_url(payload.return_url, payload.platform)
    except ReturnUrlError as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error))

    if payload.mode == "demo" and not settings.mock_vk:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Демо-вход отключён на сервере: MOCK_VK=false",
        )
    if payload.mode == "vk" and not settings.vk_client_id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Реальный вход через VK не настроен: задайте VK_CLIENT_ID и VK_REDIRECT_URI",
        )

    state = secrets.token_urlsafe(32)
    code_verifier = secrets.token_urlsafe(64)
    db.add(
        PkceSession(
            state=state,
            code_verifier=code_verifier,
            platform=payload.platform,
            return_url=return_url,
            mode=payload.mode,
            created_at=now_ms(),
        )
    )
    db.commit()

    redirect_url = return_url or _redirect_base(payload.platform)

    if payload.mode == "demo":
        query = urlencode({"state": state, "code": "mock", "device_id": "mock-device"})
        return StartResponse(
            authorize_url=f"{_callback_url(request)}?{query}",
            redirect_url=redirect_url,
        )

    return StartResponse(
        authorize_url=_authorize_url(state, _code_challenge(code_verifier)),
        redirect_url=redirect_url,
    )


@router.get("/vk/callback")
async def callback(
    code: str = Query(""),
    state: str = Query(""),
    device_id: str = Query(""),
    error: str = Query(""),
    db: Session = Depends(get_db),
) -> RedirectResponse:
    """Принимает редирект VK, проверяет возраст и возвращает приложению одноразовый тикет."""
    session = db.get(PkceSession, state)
    if session is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown or expired state")

    db.delete(session)
    db.commit()

    # Адрес возврата выбирается здесь: у сессии он свой (Expo Go / другой порт),
    # иначе — из настроек
    base = session.return_url or _redirect_base(session.platform)

    if error:
        return _redirect(base, error=error)
    if not code:
        return _redirect(base, error="cancelled")

    demo = session.mode == "demo"
    if demo and not settings.mock_vk:
        return _redirect(base, error="demo_disabled")

    try:
        if demo:
            vk_user = await vk.mock_user()
        else:
            access_token = await vk.exchange_code(code, session.code_verifier, device_id)
            vk_user = await vk.fetch_user(access_token, device_id)
    except vk.VkError:
        return _redirect(base, error="vk_unavailable")

    birthday = parse_birthday(vk_user.birthday)
    if birthday is None:
        return _redirect(base, error="birthday_required")
    if not is_adult(birthday, date.today()):
        return _redirect(base, error="age_restricted")

    user = _upsert_user(db, vk_user)
    ticket = AuthTicket(
        ticket=secrets.token_urlsafe(32),
        user_id=user.id,
        platform=session.platform,
        expires_at=now_ms() + settings.ticket_ttl_seconds * 1000,
    )
    db.add(ticket)
    db.commit()

    return _redirect(base, ticket=ticket.ticket)


@router.post("/vk/ticket", response_model=TokenResponse)
def exchange_ticket(payload: TicketRequest, db: Session = Depends(get_db)) -> TokenResponse:
    ticket = db.get(AuthTicket, payload.ticket)
    if ticket is None or ticket.expires_at < now_ms():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid or expired ticket")

    user = db.get(User, ticket.user_id)
    db.delete(ticket)
    db.commit()

    if user is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Unknown user")
    return _tokens(db, user)


@router.post("/vk/native", response_model=TokenResponse)
async def native_login(
    payload: NativeAuthRequest, db: Session = Depends(get_db)
) -> TokenResponse:
    """Вход из нативного VK ID SDK: обмен кода и проверка возраста на сервере.

    PKCE-параметры генерирует клиент, но обмен кода выполняет сервер.
    VK привязывает access token к IP того, кто его получил, поэтому дату
    рождения можно запросить только здесь — на клиенте она не проверяется.
    """
    if not settings.vk_client_id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Реальный вход через VK не настроен: задайте VK_CLIENT_ID",
        )

    try:
        access_token = await vk.exchange_code(
            payload.code,
            payload.code_verifier,
            payload.device_id,
            redirect_uri=vk.native_redirect_uri(),
            state=payload.state,
        )
        vk_user = await vk.fetch_user(access_token, payload.device_id)
    except vk.VkError:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "vk_unavailable")

    birthday = parse_birthday(vk_user.birthday)
    if birthday is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "birthday_required")
    if not is_adult(birthday, date.today()):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "age_restricted")

    user = _upsert_user(db, vk_user)
    return _tokens(db, user)


@router.post("/refresh", response_model=TokenResponse)
def refresh(payload: RefreshRequest, db: Session = Depends(get_db)) -> TokenResponse:
    try:
        data = decode_token(payload.refresh_token)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid refresh token")

    if data.get("type") != REFRESH:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong token type")

    user = db.get(User, data.get("sub"))
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Unknown user")
    return _tokens(db, user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout() -> None:
    """JWT stateless: клиент просто удаляет токены. Точка расширения для blacklist."""
    return None
