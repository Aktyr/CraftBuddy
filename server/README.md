# CraftBuddy API

Сервер приложения: пользователи, чекины, каталог пива и отзывы.

Стек: FastAPI, SQLAlchemy 2, SQLite, PyJWT, pytest.

## Запуск

```bash
cd server
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
copy .env.example .env
uvicorn app.main:app --reload
```

Схема создаётся при старте, файл БД — `server/data/craftbuddy.db`.

## Docker

```bash
cd server
copy .env.example .env
docker compose up --build
```

## Тесты

```bash
cd server
pytest
```

## Вход через VK ID

`MOCK_VK=true` поднимает полный путь авторизации без кабинета VK ID: `POST /auth/vk/start`
возвращает ссылку, `GET /auth/vk/callback` сразу отдаёт тикет, дальше — обычный обмен.
Возраст проверяется на сервере по дате рождения.

Для реального входа:

1. Создать приложение в кабинете VK ID.
2. Зарегистрировать `VK_REDIRECT_URI` (нужен публичный HTTPS; для локальной разработки
   подойдёт туннель вроде `cloudflared tunnel --url http://localhost:8000`).
3. Заполнить `VK_CLIENT_ID`, `VK_REDIRECT_URI`, `JWT_SECRET` и выставить `MOCK_VK=false`.

## Эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/health` | Проверка живости |
| POST | `/auth/vk/start` | URL авторизации + сохранение PKCE |
| GET | `/auth/vk/callback` | Обмен кода, проверка 18+, редирект с тикетом |
| POST | `/auth/vk/ticket` | Одноразовый тикет → JWT |
| POST | `/auth/refresh` | Обновление access-токена |
| GET | `/me` | Пользователь и профиль |
| PATCH | `/me/profile` | Вес, пол, бокал, скин |
| GET/POST | `/checkins` | Список и создание |
| DELETE | `/checkins/{id}` | Мягкое удаление |
| POST | `/sync` | Двусторонняя синхронизация |
| GET | `/beers` | Поиск по штрихкоду |
| GET | `/beers/search` | Поиск по названию |
| GET | `/reviews` | Лента отзывов |

## Формат данных

Тела запросов и ответов — camelCase, как в TypeScript-клиенте: `beerName`, `volumeMl`,
`preferredGlass`. Внутри Python и БД — snake_case.
