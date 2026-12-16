# CraftBuddy

Умный трекер дегустации пива с виртуальным компаньоном для React Native (Expo SDK 58).

## Возможности

- Расчёт концентрации алкоголя в крови (BAC) в промилле по формуле Видмарка: доза поднимает отображаемый уровень сразу, прогноз пика учитывает всасывание
- Виртуальный компаньон, меняющий поведение в зависимости от уровня опьянения
- Геймификация: система опыта, уровней и достижений
- Сканирование штрихкодов бутылок через камеру
- История чекинов с фильтрацией, сортировкой и группировкой по сортам
- Анимированный бокал с послойным отображением выпитого пива, пеной и пузырьками
- 5 скинов бокалов (пинта, тюльпан, снифтер, кружка, вайцен)
- 4 окраса виртуального компаньона (классический, рыжий, снежный, смокинг)
- Блокировка добавления пива при превышении лимита BAC
- Лента отзывов о пиве, собранная парсером (Winestyle и Pivo.by), с поиском и группировкой по сорту
- Вход через VK ID с однократной проверкой возраста 18+ на устройстве
- Полностью локальное хранение данных (AsyncStorage / localStorage) и работа без сети

## Технологии

- **React Native** 0.88 + **Expo** SDK 58
- **TypeScript** 6.0
- **expo-router** - файловая навигация
- **Zustand** - управление состоянием с персистентностью
- **react-native-reanimated** - анимации бокала
- **react-native-svg** - векторная графика (бокал, компаньон, иконки)
- **expo-camera** - сканирование штрихкодов
- **expo-haptics** - тактильная обратная связь
- **Jest** - модульные тесты
- **FastAPI + SQLAlchemy + SQLite** - необязательный сервер (`server/`)

## Локальный режим

По умолчанию приложение работает без сервера. Вход через VK ID нужен только для
однократной проверки возраста: OAuth + PKCE выполняется в браузере, код на токен
клиент меняет сам, дату рождения читает из профиля VK и сразу забывает. Профиль
пользователя (имя и аватар) и вся история чекинов лежат в AsyncStorage, поэтому
после проверки приложение открывается офлайн и не зависит от хостинга.

Лента отзывов грузится из Supabase (`EXPO_PUBLIC_SUPABASE_URL` и
`EXPO_PUBLIC_SUPABASE_ANON_KEY`). Свежая часть ленты кэшируется в AsyncStorage,
чтобы отзывы открывались и без сети.

Сервер из `server/` остаётся в репозитории как бэкенд курсовой работы. Он не нужен
для релиза, но клиент умеет с ним работать: если задать `EXPO_PUBLIC_API_URL`, вход
пойдёт через серверный обмен тикета, а чекины будут синхронизироваться между
устройствами.

```bash
npm install
npm start
```

## Запуск

```bash
# Только Expo (локальный режим)
npm start

# Android
npm run android

# iOS
npm run ios

# Web
npm run web
```

### Сервер для демонстрации бэкенда

```bash
py dev.py          # API + Expo: в консоли Expo нажмите w для веба
py dev.py --web    # сразу открыть веб-версию
py dev.py --api-only
```

Скрипт сам создаёт `server/.venv`, ставит зависимости Python и JS, поднимает API на
`0.0.0.0:8000` и dev-сервер Expo. Ctrl+C останавливает оба процесса, а если окно
терминала потерялось — `py dev.py --stop`. Подробности — в `server/README.md`.

Вручную:

```bash
# 1. Сервер (из папки server)
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements-dev.txt
copy .env.example .env
uvicorn app.main:app --reload

# 2. Приложение (из корня, с адресом API)
EXPO_PUBLIC_API_URL=http://localhost:8000 npm start
```

## Вход через VK ID

На экране входа две кнопки:

- «Войти через VK ID» — настоящий OAuth + PKCE. Нужен `EXPO_PUBLIC_VK_CLIENT_ID`
  и зарегистрированный redirect URI.
- «Демо-вход без VK» — отладочная заглушка без аккаунта VK. На Android она видна
  только при `__DEV__` и скрыта в релизной сборке; в браузере остаётся, потому что
  VK не отдаёт CORS-заголовки для обмена кода.

В локальном режиме возраст проверяется в приложении: `src/lib/age.ts` разбирает
`birthday` из профиля VK и не пускает дальше без 18 лет. Код на токен меняется по
PKCE на устройстве, `client_secret` не нужен.

### Возврат после VK

VK ID принимает только HTTPS-redirect. Для GitHub Pages в репозитории лежит
статическая страница `public/vk-callback.html`: она читает `state`, достаёт адрес
возврата в приложение, переносит `code`, `state` и `device_id` в deep link и
открывает CraftBuddy. Адрес по умолчанию —
`https://aktyr.github.io/CraftBuddy/vk-callback.html` (меняется через
`EXPO_PUBLIC_VK_REDIRECT_URI` в коде `src/lib/vkLocal.ts`).

Страница публикуется вместе с веб-сборкой:

```bash
npm run build        # expo export --platform web
npm run deploy       # сборка + публикация dist в gh-pages
```

### Приложение VK ID

1. Откройте кабинет `https://id.vk.ru/business/go` в Chrome или Edge.
2. Создайте приложение типа «Веб», добавьте redirect URI
   `https://aktyr.github.io/CraftBuddy/vk-callback.html` и скопируйте `client_id`.
   Пакет `com.aktyr.craftbuddy`, SHA-1 и `client_secret` не нужны.
3. Задайте `EXPO_PUBLIC_VK_CLIENT_ID` перед сборкой.

На вебе настоящий VK-вход недоступен: `id.vk.ru/oauth2/auth` не отдаёт
`Access-Control-Allow-Origin`, поэтому браузер не может обменять код на токен. В
браузере остаётся демо-вход.

## Сборка для Google Play

```bash
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest build -p android --profile preview    # APK для проверки
npx eas-cli@latest build -p android --profile production # AAB для Play
```

Если аккаунт Expo создан через Google и пароля нет, вместо `login` используйте
access token: создайте его на `https://expo.dev/settings/access-tokens` и задайте
`EXPO_TOKEN` в терминале (Windows PowerShell):

```powershell
$env:EXPO_TOKEN = "expo_..."
npx eas-cli@latest whoami
npx eas-cli@latest init
npx eas-cli@latest build -p android --profile preview
```

`eas login` и `eas build` работают из терминала, сайт expo.dev для них не нужен.

Перед релизной сборкой задайте `EXPO_PUBLIC_VK_CLIENT_ID`. `EXPO_PUBLIC_API_URL`
оставьте пустым — приложение будет полностью локальным.

## Иконка и сплэш

Брендовые ассеты (бокал на янтарном фоне) генерируются скриптом без внешних
зависимостей:

```bash
node scripts/generate-icons.js
```

Скрипт обновляет `assets/images/icon.png`, adaptive-слои Android, `favicon.png` и
`splash-icon.png`. Цвета фона и размер логотипа сплэша заданы в `app.json`.

Веб-сборка публикует `public/privacy.html` вместе с остальными статическими
файлами. Адрес страницы — `https://aktyr.github.io/CraftBuddy/privacy.html`; на него
ссылается экран «О приложении» и карточка Google Play.

## Тесты

```bash
npm test                # Jest: клиент
cd server && pytest     # сервер
```

## Структура проекта

```
src/
├── app/                    # Экраны (expo-router)
│   ├── (drawer)/           # Группа с drawer-навигацией
│   │   ├── index.tsx       # Главный экран
│   │   ├── history.tsx     # История чекинов
│   │   ├── reviews.tsx     # Лента отзывов о пиве
│   │   ├── skins.tsx       # Выбор скина бокала и окраса кота
│   │   ├── achievements.tsx
│   │   ├── settings.tsx
│   │   ├── about.tsx
│   │   └── debug.tsx       # Отладка (только __DEV__)
│   ├── checkin.tsx         # Добавление/редактирование чекина
│   ├── scanner.tsx         # Сканирование штрихкода
│   ├── login.tsx           # Вход через VK ID и возрастной гейт
│   ├── auth/callback.tsx   # Обмен кода VK и проверка возраста
│   └── onboarding.tsx      # Первоначальная настройка
├── components/             # Переиспользуемые компоненты
├── hooks/                  # Кастомные хуки
├── lib/                    # Бизнес-логика и утилиты
│   ├── bac.ts              # Расчёт BAC
│   ├── vkLocal.ts          # VK OAuth + PKCE на устройстве
│   ├── age.ts              # Разбор даты рождения и 18+
│   ├── user.ts             # Локальный профиль в AsyncStorage
│   ├── reviews.ts          # Локальная лента отзывов
│   ├── server.ts           # Признак серверного режима
│   ├── api.ts              # HTTP-клиент (только при EXPO_PUBLIC_API_URL)
│   ├── sync.ts             # Синхронизация чекинов (серверный режим)
│   ├── companion.ts        # Логика компаньона и блокировок
│   ├── glassShapes.ts      # SVG-формы бокалов
│   ├── achievements.ts     # Система достижений
│   ├── beers.ts            # База штрихкодов
│   └── ...
├── store/                  # Zustand-стор
├── types/                  # TypeScript-типы
└── data/                   # Статические данные (beers.json)

public/vk-callback.html     # Статический возврат VK для GitHub Pages
public/privacy.html         # Политика конфиденциальности для Google Play
scripts/generate-icons.js   # Генерация иконки, adaptive-слоёв и сплэша
scripts/prepare-pages.js    # Подготовка dist к публикации на GitHub Pages
docs/PLAY.md                # Чек-лист публикации в Google Play
server/                     # Необязательный FastAPI-бэкенд
eas.json                    # Профили EAS Build (preview / production)
```

## Ключевые бизнес-правила

- **BAC (Blood Alcohol Concentration)** — концентрация алкоголя в крови; в приложении показывается в промилле (‰), например 0,5 ‰ — это 0,5 г чистого спирта на литр крови
- **BAC** рассчитывается по формуле Видмарка с учётом веса, пола и времени; выпитая доза поднимает отображаемое значение сразу
- **Лимит BAC**: 0.8‰ - мягкая блокировка (снимается стаканом воды на 10 минут)
- **Критический BAC**: 1.5‰ - абсолютная блокировка, только время
- **Прогноз**: если пиковый BAC в ближайшие 2 часа превысит лимит, добавление блокируется превентивно
- **Опыт**: новый сорт +15 XP, повтор +5 XP, бонус сканирования +5 XP, достижение +25 XP
- **Уровень**: каждые 50 XP

## Лицензия

Исходный код распространяется по лицензии MIT. Copyright (c) 2026 Aktyr — см.
[LICENSE](LICENSE).

Учебный проект, ММУИТ «Академия ТОП», 2026.
