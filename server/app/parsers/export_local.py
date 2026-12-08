"""Экспорт полной ленты отзывов из БД в снапшот приложения.

Приложение работает без сервера, поэтому лента лежит в
``src/data/reviews.json``. Снапшот в репозитории парсеров урезан для тестов;
этот скрипт выгружает все отзывы, которые уже собраны в БД, сохраняя названия
сортов из каталога.

Запуск из корня репозитория::

    server\\.venv\\Scripts\\python.exe -m app.parsers.export_local

Или из папки ``server``::

    py -m app.parsers.export_local
"""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DB = REPO_ROOT / "server" / "data" / "craftbuddy.db"
DEFAULT_OUT = REPO_ROOT / "src" / "data" / "reviews.json"

QUERY = """
    SELECT
        r.id,
        r.beer_id,
        b.name AS beer_name,
        r.source,
        r.author,
        r.rating,
        r.text,
        r.published_at,
        r.source_url
    FROM beer_reviews AS r
    LEFT JOIN beers AS b ON b.id = r.beer_id
    ORDER BY (r.published_at IS NULL), r.published_at DESC, r.id
"""


def export(db_path: Path = DEFAULT_DB, out_path: Path = DEFAULT_OUT) -> int:
    """Записывает все отзывы из БД в JSON и возвращает их количество."""
    if not db_path.exists():
        raise FileNotFoundError(f"База не найдена: {db_path}")

    connection = sqlite3.connect(db_path)
    connection.row_factory = sqlite3.Row
    try:
        rows = connection.execute(QUERY).fetchall()
    finally:
        connection.close()

    reviews = [
        {
            "id": row["id"],
            "beerId": row["beer_id"],
            "beerName": row["beer_name"],
            "source": row["source"],
            "author": row["author"],
            "rating": row["rating"],
            "text": row["text"],
            "publishedAt": row["published_at"],
            "sourceUrl": row["source_url"],
        }
        for row in rows
    ]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(reviews, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return len(reviews)


if __name__ == "__main__":
    print(f"exported {export()} reviews")
