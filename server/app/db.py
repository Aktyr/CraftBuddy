from collections.abc import Iterator
from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import settings


class Base(DeclarativeBase):
    pass


def _ensure_sqlite_dir(url: str) -> None:
    """SQLite не создаёт каталог сам, а падение на старте выглядит загадочно."""
    if not url.startswith("sqlite:///"):
        return
    path = url.removeprefix("sqlite:///")
    if not path or path == ":memory:":
        return
    Path(path).parent.mkdir(parents=True, exist_ok=True)


_ensure_sqlite_dir(settings.database_url)

connect_args = (
    {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
)
engine = create_engine(settings.database_url, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def register_sqlite_functions(target_engine) -> None:
    """Регистрирует SQL-функцию ``casefold`` для поиска без учёта регистра.

    Встроенный SQLite ``lower`` переводит в нижний регистр только ASCII:
    «Анна» остаётся «Анной», поэтому поиск по русскому тексту не находил бы
    слово, набранное строчными. Python-функция умеет Unicode.
    """
    if target_engine.dialect.name != "sqlite":
        return

    @event.listens_for(target_engine, "connect")
    def _create_casefold(dbapi_connection, _record) -> None:
        dbapi_connection.create_function(
            "casefold",
            1,
            lambda value: value.casefold() if isinstance(value, str) else value,
            deterministic=True,
        )


register_sqlite_functions(engine)



def get_db() -> Iterator[Session]:
    """Зависимость FastAPI: одна сессия на запрос."""
    with SessionLocal() as session:
        yield session


def create_all() -> None:
    """Создаёт схему и доводит до неё уже существующую базу.

    ``create_all`` не меняет готовые таблицы, а полноценные миграции для
    курсового проекта избыточны. Поэтому новые колонки добавляются точечным
    ``ALTER TABLE``: этого хватает, чтобы старый ``craftbuddy.db`` не пришлось
    удалять при обновлении кода.
    """
    from . import models  # noqa: F401  (регистрация таблиц в metadata)

    Base.metadata.create_all(engine)
    _upgrade_schema()


# Таблица → новые колонки. Только константы, никакого пользовательского ввода.
_ADDED_COLUMNS: dict[str, dict[str, str]] = {
    # Неизвестные старой базе колонки добавляются точечно, без миграций.
    "pkce_sessions": {
        "return_url": "VARCHAR(500)",
        "mode": "VARCHAR(10) DEFAULT 'vk'",
    },
    "beers": {
        "volume_ml": "INTEGER",
    },
}


def _upgrade_schema() -> None:
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    for table, columns in _ADDED_COLUMNS.items():
        if table not in tables:
            continue
        existing = {column["name"] for column in inspector.get_columns(table)}
        for name, ddl in columns.items():
            if name in existing:
                continue
            with engine.begin() as connection:
                connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))
