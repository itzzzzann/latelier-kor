# Розгортання в інтернеті

Мета – відкрити застосунок за адресою на кшталт `https://latelier-kor.example` з будь-якого пристрою (для захисту й польового дослідження). HTTPS обов’язковий: без нього браузер не дозволить push-сповіщення і встановлення на телефон.

## Що потрібно

1. **Сервер (VPS)** з Ubuntu 22.04/24.04, 2 ГБ RAM, 20 ГБ диска. Підійде найменший тариф Hetzner, DigitalOcean, Contabo, Oracle Cloud Free Tier тощо.
2. **Домен.** Можна безкоштовний піддомен від DuckDNS (`назва.duckdns.org`) або власний.
3. DNS-запис типу **A**: домен → IP-адреса сервера.

## Кроки

```bash
# 1. На сервері: Docker
curl -fsSL https://get.docker.com | sh

# 2. Код
git clone https://github.com/itzzzzann/latelier-kor
cd latelier-kor
cp .env.example .env
```

У `.env` змініть:

```
DOMAIN=latelier-kor.duckdns.org          # ваш домен
JWT_SECRET=<довгий випадковий рядок>     # openssl rand -hex 32
ADMIN_PASSWORD=<надійний пароль>
SEED_DEMO=0                              # без демо-акаунта в робочій версії
```

Пошта (щоб приходили листи підтвердження). Будь-який SMTP, наприклад Brevo (безкоштовно 300 листів/день) або пароль застосунку Gmail:

```
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=...
SMTP_PASSWORD=...
```

Для демонстрації без пошти можна тимчасово поставити `SHOW_VERIFY_LINK=1` – посилання підтвердження показується одразу після реєстрації.

Оцінка фото моделлю Claude: `AI_PROVIDER=anthropic`, `AI_API_KEY=sk-ant-...` (ключ з console.anthropic.com). Без ключа можна поставити `AI_PROVIDER=demo`.

Telegram-нагадування: створіть бота в @BotFather, вставте `TELEGRAM_BOT_TOKEN` і `TELEGRAM_BOT_USERNAME`.

```bash
# 3. Запуск з HTTPS
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# Журнал (сертифікат отримується за хвилину)
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f caddy api
```

Відкрийте `https://ваш-домен`. На телефоні: меню браузера → «Додати на головний екран» – застосунок відкриватиметься як окремий, з іконкою, і зможе надсилати сповіщення.

## Оновлення і резервні копії

```bash
git pull && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# копія бази
docker compose exec db pg_dump -U latelier latelier | gzip > backup-$(date +%F).sql.gz
```

Фото зберігаються в томі `photos`, база – в томі `pgdata`.
