# Engy — исходное техническое задание

Ты — Senior Full-Stack разработчик. Спроектируй и напиши MVP Telegram Mini App + Telegram-бота для изучения английского языка в стиле Duolingo.

### 1. Конфигурация и доступы (создай `.env` и `.env.example`, обязательно добавь `.env` в `.gitignore`)

Используй следующие значения для `.env`:

- `BOT_TOKEN=<см. локальный .env>`
- `ADMIN_TELEGRAM_ID=896476621`
- `PRO_PRICE_STARS=75`
- `ADSGRAM_BLOCK_ID=` (если пусто — включается локальный `MockAdModal` с таймером 5 сек)
- `DEV_MODE=true` (для локального тестирования в браузере без Telegram подставляет пользователя с `telegramId=896476621`)
- `WEBAPP_URL=http://localhost:5173` (для продакшена/туннеля заменяется на `https://...`)
- `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/engy?schema=public`

Для пользователя с `ADMIN_TELEGRAM_ID=896476621` добавь:

- Админ-команды в боте: `/admin` (статистика: всего юзеров, активных за 24ч, активных PRO, сумма платежей в Stars), `/grant_pro <telegramId> <days>`, `/reset_me` (сброс своего прогресса для быстрого тестирования 3 пробных уроков заново).

### 2. Концепция и визуальный стиль

- **Название:** Engy (вынести в конфиг, чтобы легко менять).
- **Маскот:** Яркий, дружелюбный, мультяшный рыжий зверёк-тренер (гибрид котика и панды) в кепке и со свистком. Сделай компонент `<Mascot mood="happy | cheering | thinking | sad" />`, который подгружает `/mascot.png` из `public/` с красивыми CSS/Framer Motion анимациями и репликами тренера (если картинки пока нет — аккуратный fallback).
- **Дизайн (UI/UX):** Яркий, сочный, мультяшный стиль в духе Duolingo — объёмные кнопки (`border-b-4 active:translate-y-1`), скруглённые карточки, высокая контрастность, плавные микроанимации (тряска при ошибке, конфетти при победе, тактильный отклик через `Telegram.WebApp.HapticFeedback`).
- **Цветовая палитра:** Светлый чистый фон + яркие игровые акценты (солнечный жёлтый, небесно-голубой, сочный зелёный для верных ответов, кораллово-красный для ошибок).

### 3. Технологический стек

- **Frontend (Telegram Mini App):** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React, `window.Telegram.WebApp` (или `@telegram-apps/sdk`).
- **Backend + Bot:** Node.js, TypeScript, Fastify, `grammy` для Telegram Bot API, PostgreSQL + Prisma ORM, `node-cron`.
- **Инфраструктура:** `docker-compose.yml` для PostgreSQL + бэкенда + фронтенда, корректный `.gitignore` (исключая `.env`, `node_modules`, `dist`).

### 4. Ключевая игровая механика и воронка

#### А. Авторизация

- Проверка `initData` из Telegram Mini App на бэкенде через HMAC-SHA256 с использованием `BOT_TOKEN`.
- В режиме `DEV_MODE=true` разрешить авторизацию без `initData` под тестовым пользователем `896476621`.

#### Б. Первые 3 пробных урока (Диагностика уровня)

- Новичок проходит 3 бесплатных вводных урока подряд (по 5–6 заданий в каждом) без рекламы и пейволла.
- Типы заданий (минимум 3 механики):
  1. **Выбор перевода / ответа** из 4 карточек.
  2. **Сборка предложения из слов** (кликабельные плашки, перелетающие в строку ответа и обратно).
  3. **Найди ошибку / вставь пропущенное слово** в контексте.
- Сложность диагностических уроков растёт от A1 к B2.
- После 3-го урока бэкенд рассчитывает уровень (`A1 Beginner`, `A2 Elementary`, `B1 Intermediate`, `B2 Upper-Intermediate`), показывает экран вердикта от маскота и открывает соответствующий стартовый модуль на карте уровней.

#### В. Многоуровневая карта (Roadmap)

- Извилистая «тропа» уровней, разбитая на модули (Units) с чекпоинтами.
- В БД и `seed.ts` заложи минимум **30 уровней** (5 модулей по 6 уровней): 3 диагностических + первые 10 игровых полностью наполнены качественными вопросами, остальные — с базовым наполнением и удобной структурой для расширения через JSON.
- Игровые метрики:
  - **Сердца (Lives):** максимум 5, сгорают при ошибке, восстанавливаются по 1 каждые 30 минут (считается на сервере по `lastHeartRegenAt`).
  - **Серия (Streak):** ежедневный огонёк за минимум 1 пройденный урок в день.
  - **Опыт (XP) и Лиги:** таблица лидеров (Топ-20 недели).

#### Г. Монетизация (включается строго ПОСЛЕ 3 диагностических уроков)

Если у пользователя нет активного PRO, после 3-го урока перед запуском нового уровня или при 0 сердец показывается экран выбора:

1. **Подписка PRO через Telegram Stars (`XTR`):**
   - Цена берётся из `PRO_PRICE_STARS` (по умолчанию 75 Stars / 30 дней).
   - Даёт безлимит сердец, полное отсутствие рекламы, доступ ко всем уровням.
   - Бэкенд генерирует ссылку через `createInvoiceLink` (`currency: "XTR"`, `provider_token: ""`), фронтенд открывает её через `Telegram.WebApp.openInvoice(url)`.
   - На бэкенде обработать `pre_checkout_query` (ответ строго < 10 сек) и `successful_payment` с сохранением `telegram_payment_charge_id` в БД (идемпотентность) и продлением `proUntil` на +30 дней.
2. **Играть бесплатно с рекламой (Rewarded Ads — AdsGram):**
   - Обёртка под **AdsGram SDK** (`window.Adsgram.init({ blockId })`).
   - После просмотра ролика (`onReward`) фронтенд отправляет запрос на бэкенд — выдаётся `+1 freeLessonPass` (доступ к следующему уроку) или `+1 сердце`.
   - Если `ADSGRAM_BLOCK_ID` пустой — показывать `MockAdModal` с 5-секундным таймером, чтобы весь флоу работал локально.

### 5. Telegram-бот (`grammy`)

- `/start`: яркое приветствие от маскота-тренера с inline-кнопкой `web_app` для запуска Mini App.
- `/profile`: краткая статистика (уровень, огонёк, XP, статус PRO).
- Ежедневный `node-cron`, напоминающий пользователям, которые не заходили 20+ часов, что их серия скоро сгорит.

### 6. Схема базы данных (Prisma)

Модели:

- `User` (`id`, `telegramId` BigInt unique, `username`, `firstName`, `englishLevel`, `diagnosticCompleted`, `xp`, `streak`, `lastActiveAt`, `hearts`, `lastHeartRegenAt`, `proUntil`, `freeLessonPasses`, `createdAt`)
- `Unit` (`id`, `title`, `description`, `order`, `requiredLevel`)
- `Level` (`id`, `unitId`, `title`, `order`, `isDiagnostic`, `xpReward`)
- `Question` (`id`, `levelId`, `type`, `prompt`, `optionsJson`, `correctAnswerJson`, `explanation`, `difficulty`)
- `UserLevelProgress` (`id`, `userId`, `levelId`, `completed`, `score`, `completedAt`, unique `[userId, levelId]`)
- `Payment` (`id`, `userId`, `telegramPaymentChargeId` unique, `amountStars`, `status`, `createdAt`)

### 7. Порядок реализации

Пиши полный рабочий код без заглушек `// TODO`. Двигайся по шагам:

1. Структура проекта, `.gitignore`, `.env`, `.env.example`, `docker-compose.yml` и `prisma/schema.prisma`.
2. `prisma/seed.ts` с 3 диагностическими и 30 игровыми уровнями.
3. Бэкенд: API, валидация `initData`, игровая логика, `grammy`-бот с админ-командами для `896476621` и платежами Telegram Stars (`XTR`).
4. Фронтенд Mini App: карта уровней, движок урока (3 типа заданий), экран вердикта диагностики, пейволл Stars + AdsGram/MockAdModal, лидерборд.
5. Короткая инструкция по запуску локально и подключению к Telegram.

Начинай с Шага 1.
