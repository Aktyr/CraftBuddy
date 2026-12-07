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

Быстрее — из корня репозитория одной командой: `py dev.py --api-only`. Лаунчер сам
создаст venv, поставит зависимости и поднимет API на `0.0.0.0:8000` (см. корневой
`README.md`).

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

Вход разделён на два явных режима, и клиент выбирает его кнопкой:

- `mode="vk"` (по умолчанию) — настоящий VK ID. Требуется `VK_CLIENT_ID`; без него
  сервер отвечает `400`, а не подменяет вход заглушкой.
- `mode="demo"` — отладочный вход без кабинета VK ID. Доступен только при
  `MOCK_VK=true`, иначе `403`. Кнопка «Демо-вход без VK» в клиенте видна только
  при `__DEV__` и скрыта в релизной сборке.

Режим сохраняется в PKCE-сессии, поэтому `GET /auth/vk/callback` идёт либо в VK,
либо в заглушку ровно по тому пути, который выбрал пользователь. Возраст
проверяется на сервере по дате рождения из VK; при отказе клиент получает
`error=age_restricted`, токены не выдаются.

`state` и `code_verifier` генерирует сервер: PKCE-секрет не покидает сервер, а клиенту
в `/auth/vk/start` достаточно передать платформу, режим и, при необходимости, адрес
возврата:

```http
POST /auth/vk/start
{ "platform": "web", "mode": "vk", "returnUrl": "http://localhost:8099/auth/callback" }

200 OK
{
  "authorizeUrl": "https://id.vk.ru/authorize?...",
  "redirectUrl": "http://localhost:8099/auth/callback"
}
```

`redirectUrl` — тот адрес, куда сервер вернёт пользователя; клиент использует его же
как `returnUrl` для `openAuthSessionAsync`, поэтому deep link всегда совпадает с
настройкой сервера. Без `returnUrl` берутся настройки: для веба `APP_WEB_URL`
(маршрут клиента `/auth/callback`), для нативных сборок `APP_DEEP_LINK`
(`craftbuddy://auth/vk`).

`returnUrl` нужен потому, что точный адрес знает клиент: в Expo Go хост и порт
меняются от запуска к запуску (`exp://192.168.1.5:8081/--/auth/vk`), а веб может
подняться не на 8081. Принимается он только из белого списка, иначе наш домен стал
бы открытым редиректом:

| Платформа | Что разрешено |
|---|---|
| `web` | `http(s)://localhost:<любой порт>/auth/callback`, `http(s)://127.0.0.1:<любой порт>/auth/callback` и origin'ы из `APP_ALLOWED_WEB_ORIGINS` |
| `native` | `craftbuddy://auth/vk`, `exp(s)://<host>:<port>/--/auth/vk` |

Параметры запроса и якорь в `returnUrl` запрещены: сервер сам дописывает `?ticket=`.
Неподходящий адрес даёт `400`, а не тихий откат на настройки.

Поток:

1. Клиент открывает `authorizeUrl` (веб — переход, натив — `expo-web-browser`).
2. VK возвращает код на `GET /auth/vk/callback`; сервер проверяет возраст и делает
   302 на `redirectUrl` с одноразовым `ticket` (или с `error`).
3. Клиент меняет тикет на JWT через `POST /auth/vk/ticket`. Тикет живёт 2 минуты
   и удаляется при обмене, поэтому в истории браузера не остаётся рабочий токен.

### Нативный вход (Android-сборка)

В сборке для Google Play VK открывается через нативный VK ID SDK. SDK генерирует
PKCE-пару на устройстве, а сервер обменивает полученный код:

```http
POST /auth/vk/native
{
  "code": "…",
  "codeVerifier": "…",
  "deviceId": "…",
  "state": "…"
}
```

Сервер сам меняет код на access token с redirect URI
`vk<client_id>://vk.ru/blank.html`, запрашивает профиль и проверяет возраст.
Access token VK привязан к IP того, кто его получил, поэтому проверка обязана
идти на сервере. Ошибки: `400`, если не задан `VK_CLIENT_ID`; `502 vk_unavailable`;
`403 age_restricted` или `403 birthday_required`. Успех — те же JWT, что и у
остальных способов входа. `client_secret` серверу не нужен: он требуется только
VK ID SDK в Android-приложении.

Для реального входа:

1. Создать приложение в кабинете VK ID.
2. Зарегистрировать `VK_REDIRECT_URI` (нужен публичный HTTPS; для локальной разработки
   подойдёт туннель вроде `cloudflared tunnel --url http://localhost:8000`).
3. Заполнить `VK_CLIENT_ID`, `VK_REDIRECT_URI`, `JWT_SECRET`; в релизе выставить
   `MOCK_VK=false`, чтобы демо-вход был недоступен и на сервере.
4. Указать в `APP_WEB_URL` адрес клиента с маршрутом `/auth/callback`, в
   `APP_DEEP_LINK` — схему приложения. В Expo Go deep link выглядит как
   `exp://<host>:8081/--/auth/vk`, в dev-сборке — `craftbuddy://auth/vk`.

Клиент хранит JWT в AsyncStorage и обновляет access-токен через `/auth/refresh`
при ответе 401. Выход удаляет токены локально: JWT stateless, серверная сессия не нужна.

## Эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/health` | Проверка живости |
| POST | `/auth/vk/start` | URL авторизации + `redirectUrl`; `mode`: `vk`/`demo`, PKCE хранится на сервере |
| GET | `/auth/vk/callback` | Обмен кода, проверка 18+, редирект с тикетом |
| POST | `/auth/vk/ticket` | Одноразовый тикет → JWT |
| POST | `/auth/vk/native` | Код нативного VK ID SDK → проверка 18+ → JWT |
| POST | `/auth/refresh` | Обновление access-токена |
| GET | `/me` | Пользователь и профиль |
| PATCH | `/me/profile` | Вес, пол, бокал, скин |
| GET/POST | `/checkins` | Список и создание |
| DELETE | `/checkins/{id}` | Мягкое удаление |
| POST | `/sync` | Двусторонняя синхронизация |
| GET | `/beers` | Поиск по штрихкоду |
| GET | `/beers/search` | Поиск по названию |
| GET | `/reviews` | Лента отзывов (`source`, `beer_id`, `q`, `offset`, `limit`) |
| GET | `/reviews/stats` | Всего отзывов и по источникам |
| GET | `/reviews/beers` | Сорта с количеством отзывов и средней оценкой |

## Отзывы и парсер

Лента `/reviews` наполняется парсером двух сайтов:

| Источник | Что берём | Режим |
|---|---|---|
| `pivo.by` | лента обзоров `/articles/reviews`: заголовок, врезка, ссылка | живой запрос или снапшот |
| `winestyle.ru` | отзывы покупателей `/beer/reviews/`: автор, дата, оценка, текст, сорт | живой запрос или снапшот |

Устройство:

- `app/parsers/<source>.py` — адаптер с функцией `parse(html)`. В сеть не ходит,
  поэтому проверяется на фикстурах и снапшотах без интернета.
- `app/parsers/snapshots/*.html` — урезанные копии страниц (несколько карточек),
  закоммичены в репозиторий. На них работают тесты и демо без сети.
- `app/parsers/ingest.py` — идемпотентная запись в БД: id отзыва считается от
  источника, ссылки, автора и текста, поэтому повторный парсинг не плодит дубли.
  Отзывы winestyle привязываются к `Beer` по названию сорта.

`/reviews` отдаёт `beerName` из каталога и фильтруется по `source`; на этом
построен экран «Отзывы» в приложении. `q` ищет по тексту, автору и названию
сорта без учёта регистра (для кириллицы зарегистрирована SQL-функция
`casefold`), `offset`/`limit` дают постраничную выдачу. `/reviews/beers`
сворачивает отзывы в сорта со средней оценкой, `/reviews/stats` показывает
общее количество.

Наполнение базы:

```bash
py -m app.parsers                      # из снапшотов (по умолчанию, без сети)
py -m app.parsers --live               # живые страницы
py -m app.parsers --live --refresh     # ещё и обновить снапшоты
py -m app.parsers --source pivo.by     # только один источник
```

При первом старте сервер сам наполняет пустую ленту из снапшотов, поэтому
`/reviews` не пустой сразу после установки. winestyle.ru отдаёт страницу только
браузерному User-Agent: без него приходит 403, поэтому запросы идут с обычным
UA, а при недоступности сайта остаётся снапшот.

## Формат данных

Тела запросов и ответов — camelCase, как в TypeScript-клиенте: `beerName`, `volumeMl`,
`preferredGlass`. Внутри Python и БД — snake_case.
