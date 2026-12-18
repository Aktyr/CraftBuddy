"""Общий слой PostgREST для серверных загрузчиков.

Модуль не знает, что именно публикуется: отзывы, магазины или цены. Он держит
только то, что нужно любому импортёру, — заголовки авторизации, понятные
ошибки, пакетную запись и проверку адреса проекта.
Ключ service_role читается только из серверного окружения.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import httpx

# PostgREST принимает JSON-массив за один запрос; 100 строк — безопасный
# размер пакета, который не упирается в лимиты прокси и шлюзов.
BATCH_SIZE = 100

_MAX_ERROR_BODY = 300


def auth_headers(key: str) -> dict[str, str]:
    """Заголовки PostgREST для legacy-JWT и новых secret-ключей.

    Новые ключи ``sb_secret_...`` передаются только в ``apikey``: они не JWT,
    и Supabase не рекомендует отправлять их в ``Authorization``.
    """
    headers = {"apikey": key, "Accept": "application/json"}
    if key.count(".") == 2:
        headers["Authorization"] = f"Bearer {key}"
    return headers


def project_host(url: str) -> str:
    """Возвращает хост проекта и отсекает ошибки копирования секрета.

    Значение приходит из GitHub Secrets, где легко остаются кавычки, пробел
    или отсутствует схема. В таком случае httpx падает на резолве имени,
    поэтому лучше сказать об этом прямо.
    """
    parts = urlsplit(url.strip().strip('"').strip("'"))
    if parts.scheme != "https" or not parts.hostname:
        raise ValueError(
            "SUPABASE_URL должен быть вида https://<project-ref>.supabase.co "
            f"(получено {len(url.strip())} символов без корректного хоста)."
        )
    return parts.hostname


def raise_for_status(response: httpx.Response, table: str) -> None:
    """Поднимает ошибку с телом ответа: лог должен объяснять причину."""
    if response.is_success:
        return
    body = " ".join(response.text.split())[:_MAX_ERROR_BODY]
    raise RuntimeError(
        f"Supabase {table}: HTTP {response.status_code} — {body or 'пустой ответ'}"
    )


class PostgrestClient:
    """Минимальный клиент PostgREST с пакетной записью и upsert."""

    def __init__(
        self,
        url: str,
        key: str,
        *,
        client: httpx.Client | None = None,
        timeout: float = 30.0,
    ) -> None:
        if not url.strip():
            raise ValueError("SUPABASE_URL не задан.")
        if not key.strip():
            raise ValueError("SUPABASE_SERVICE_ROLE_KEY не задан.")

        self.host = project_host(url)
        self._owns_client = client is None
        self._client = client or httpx.Client(
            # Ключи и URL из секретов часто приходят с переводом строки:
            # такой заголовок httpx отвергает ещё до запроса.
            base_url=f"{url.strip().rstrip('/')}/rest/v1/",
            headers=auth_headers(key.strip()),
            timeout=timeout,
        )

    def close(self) -> None:
        if self._owns_client:
            self._client.close()

    def __enter__(self) -> PostgrestClient:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def get_rows(
        self, table: str, *, params: dict[str, str] | None = None
    ) -> list[dict[str, Any]]:
        response = self._client.get(table, params=params)
        raise_for_status(response, table)
        rows = response.json()
        if not isinstance(rows, list) or not all(
            isinstance(row, dict) for row in rows
        ):
            raise ValueError(f"Supabase вернул неверный формат для {table}.")
        return rows

    def post_rows(
        self,
        table: str,
        rows: list[dict[str, Any]],
        *,
        on_conflict: str = "id",
    ) -> None:
        """Вставляет или обновляет строки по указанному первичному ключу."""
        for offset in range(0, len(rows), BATCH_SIZE):
            batch = rows[offset : offset + BATCH_SIZE]
            response = self._client.post(
                table,
                params={"on_conflict": on_conflict},
                json=batch,
                headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
            )
            raise_for_status(response, table)

    def patch_rows(
        self,
        table: str,
        rows: list[dict[str, Any]],
        *,
        key: str = "id",
    ) -> None:
        """Точечно обновляет строки по первичному ключу: только переданные поля."""
        for row in rows:
            row_key = row.get(key)
            if row_key is None:
                raise ValueError(f"В строке для {table} нет ключа {key}.")
            payload = {name: value for name, value in row.items() if name != key}
            if not payload:
                continue
            response = self._client.patch(
                table,
                params={key: f"eq.{row_key}"},
                json=payload,
                headers={"Prefer": "return=minimal"},
            )
            raise_for_status(response, table)

    def ping(self, table: str = "beers") -> None:
        """Проверяет доступ к базе и создаёт активность для Free-плана."""
        self.get_rows(table, params={"select": "id", "limit": "1"})
