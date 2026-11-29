"""Наполнение базы отзывами: ``py -m app.parsers``.

По умолчанию читает коммитимые снапшоты и не ходит в сеть — так демо и тесты
воспроизводимы. ``--live`` тянет живые страницы, ``--refresh`` заодно
перезаписывает снапшоты.
"""

from __future__ import annotations

import argparse

from ..db import SessionLocal
from .ingest import ADAPTERS, ingest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="app.parsers", description=__doc__)
    parser.add_argument("--live", action="store_true", help="читать живые страницы, а не снапшоты")
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="обновить снапшоты содержимым живых страниц (требует --live)",
    )
    parser.add_argument(
        "--source",
        action="append",
        choices=sorted(ADAPTERS),
        help="ограничить источники (можно несколько раз)",
    )
    args = parser.parse_args(argv)

    if args.refresh and not args.live:
        parser.error("--refresh имеет смысл только вместе с --live")

    with SessionLocal() as db:
        result = ingest(db, args.source, live=args.live, refresh=args.refresh)

    for source, (created, updated) in result.items():
        print(f"{source}: новых {created}, обновлено {updated}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
