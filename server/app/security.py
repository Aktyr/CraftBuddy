from datetime import datetime, timedelta, timezone

import jwt

from .config import settings

ACCESS = "access"
REFRESH = "refresh"


def create_token(subject: str, token_type: str, ttl_seconds: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject,
        "type": token_type,
        "iat": now,
        "exp": now + timedelta(seconds=ttl_seconds),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> dict:
    """Бросает jwt.PyJWTError, если токен просрочен или подпись не сходится."""
    return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])


def create_access_token(user_id: str) -> str:
    return create_token(user_id, ACCESS, settings.access_token_ttl_seconds)


def create_refresh_token(user_id: str) -> str:
    return create_token(user_id, REFRESH, settings.refresh_token_ttl_seconds)
