from datetime import date, datetime

ADULT_AGE = 18


def parse_birthday(value: str) -> date | None:
    """VK отдаёт дату рождения строкой DD.MM.YYYY (иногда без года)."""
    try:
        return datetime.strptime(value, "%d.%m.%Y").date()
    except (TypeError, ValueError):
        return None


def calculate_age(birthday: date, today: date) -> int:
    return (
        today.year
        - birthday.year
        - ((today.month, today.day) < (birthday.month, birthday.day))
    )


def is_adult(birthday: date, today: date) -> bool:
    return calculate_age(birthday, today) >= ADULT_AGE
