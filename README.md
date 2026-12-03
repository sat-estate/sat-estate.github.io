# SAT — Центр недвижимости

Сайт агентства недвижимости SAT (Астана): объекты, команда риэлторов, CRM для сотрудников (`/crm/`).

Сайт сделан в [SiteMaker](https://sitemakerkz.com).

## Сервер

Данные сайта и CRM (объекты, команда, цены, отзывы, заявки, фото) лежат в Cloudflare:
Worker `sat-estate-api` + база D1 `sat-estate` (привязка `DB`). Код воркера — `server/worker.js`.
Адрес API прописан в `js/store.js` (`SAT_CONFIG.api`).
