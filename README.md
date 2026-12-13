<div align="center">

<a href="https://nbu-rate.info/"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate/main/docs/favicon/web-app-manifest-192x192.png" width="96" height="96" alt="NBU Rate" /></a>

<h1>NBU Rate Data</h1>

**Відкрита база фінансових даних України**

<a href="https://nbu-rate.info/"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/web.svg" width="18" height="18" alt=""> Вебсайт</a> &nbsp;·&nbsp; <a href="https://t.me/NBURateInfoBot"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/telegram.svg" width="18" height="18" alt=""> Telegram</a> &nbsp;·&nbsp; <a href="https://github.com/He-Trogati-Mne/nbu-rate-data/actions"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/automation.svg" width="18" height="18" alt=""> GitHub Actions</a>

<br>

![Формат JSON](https://img.shields.io/badge/%D0%A4%D0%BE%D1%80%D0%BC%D0%B0%D1%82-JSON-475569?style=flat-square&logo=json&logoColor=white)
![Плановий розклад](https://img.shields.io/badge/%D0%A0%D0%BE%D0%B7%D0%BA%D0%BB%D0%B0%D0%B4-30%20%D1%85%D0%B2-1a73e8?style=flat-square)
![Можлива затримка](https://img.shields.io/badge/%D0%97%D0%B0%D1%82%D1%80%D0%B8%D0%BC%D0%BA%D0%B0-1%E2%80%938%20%D0%B3%D0%BE%D0%B4-d97706?style=flat-square)

<br>

[![Stars](https://img.shields.io/github/stars/He-Trogati-Mne/nbu-rate-data?style=flat-square&label=Stars&color=1a73e8&labelColor=555)](https://github.com/He-Trogati-Mne/nbu-rate-data/stargazers)
[![Forks](https://img.shields.io/github/forks/He-Trogati-Mne/nbu-rate-data?style=flat-square&label=Forks&color=1a73e8&labelColor=555)](https://github.com/He-Trogati-Mne/nbu-rate-data/forks)
[![Issues](https://img.shields.io/github/issues/He-Trogati-Mne/nbu-rate-data?style=flat-square&label=Issues&color=1a73e8&labelColor=555)](https://github.com/He-Trogati-Mne/nbu-rate-data/issues)

<a href="#ukrainian"><img src="https://flagcdn.com/w40/ua.png" width="22" alt="Прапор України"> Українська</a> &nbsp;|&nbsp; <a href="#english-version"><img src="https://flagcdn.com/w40/gb.png" width="22" alt="Flag of the United Kingdom"> English</a>

<p><a href="#developers"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/code.svg" width="18" height="18" alt=""> API / JSON — для розробників</a></p>

</div>

<a name="ukrainian"></a>

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/database.svg" width="22" height="22" alt="">&nbsp; Огляд</h2>

**NBU Rate Data** — відкрита база фінансових даних для українського проєкту [NBU Rate](https://nbu-rate.info/). Дані публікуються у форматі JSON.

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/info.svg" width="22" height="22" alt="">&nbsp; Мета проєкту</h2>

Мета NBU Rate Data — зробити фінансові дані доступними для користувачів і розробників, об’єднати валютні курси та ринкові котирування в одному місці й забезпечити зручний доступ до них у форматі JSON для сайту NBU Rate та інших інтеграцій.

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/tools.svg" width="22" height="22" alt="">&nbsp; Набори даних</h2>

| | Розділ | Дані |
| :---: | :--- | :--- |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/converter.svg" width="20" height="20" alt=""> | **Валюти** | Офіційні курси НБУ та історія курсів |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/banks.svg" width="20" height="20" alt=""> | **Банки** | Курси українських банків |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/cities.svg" width="20" height="20" alt=""> | **Обмінники** | Курси обміну валют у містах України |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/crypto.svg" width="20" height="20" alt=""> | **Криптовалюти** | Котирування криптовалют |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/stocks.svg" width="20" height="20" alt=""> | **Акції** | Котирування фондового ринку |

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/code.svg" width="22" height="22" alt="">&nbsp; Публічний доступ до JSON</h2>

Дані можна переглядати та отримувати через публічні посилання без авторизації. Для інтеграцій використовуйте формат JSON.

| Файл | Призначення | Доступ |
| :--- | :--- | :--- |
| `nbu.json` | Офіційні курси НБУ | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu.json) |
| `nbu-history.json` | Історія курсів НБУ | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu-history.json) |
| `crypto.json` | Криптовалюти | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/crypto.json) |
| `stocks.json` | Акції | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/stocks.json) |
| `bank-files.json` | Перелік файлів банків | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/bank-files.json) |

[Усі набори даних](https://github.com/He-Trogati-Mne/nbu-rate-data/tree/main/data) · [Переглянути файли через GitHub API](https://api.github.com/repos/He-Trogati-Mne/nbu-rate-data/contents/data)

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/refresh.svg" width="22" height="22" alt="">&nbsp; Оновлення даних</h2>

| | Параметр | Інформація |
| :---: | :--- | :--- |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/history.svg" width="20" height="20" alt=""> | **Плановий розклад** | Кожні 30 хвилин через GitHub Actions |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/history.svg" width="20" height="20" alt=""> | **Можлива затримка** | Від 1 до 8 годин |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/settings.svg" width="20" height="20" alt=""> | **Ручне оновлення** | Запускається розробником за потреби |

> <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/info.svg" width="18" height="18" alt=""> **Важливо:** через затримки або пропуски запланованих запусків GitHub Actions оновлення даних може відбуватися із запізненням. У таких випадках розробник запускає оновлення вручну. Точний час оновлення не гарантується.

<a href="https://github.com/He-Trogati-Mne/nbu-rate-data/actions"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/rates.svg" width="18" height="18" alt=""> Переглянути стан оновлень</a>

<a name="developers"></a>

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/code.svg" width="22" height="22" alt="">&nbsp; Для розробників — API та JSON</h2>

<p align="center">Інтегруйте фінансові дані NBU Rate у власні сайти, застосунки, ботів та аналітичні інструменти.</p>

### Способи підключення

| Канал | Призначення | Авторизація |
| :--- | :--- | :--- |
| GitHub Raw | Отримання JSON-файлів | Не потрібна для публічних файлів |
| jsDelivr CDN | Резервний канал з кешуванням | Не потрібна |
| GitHub REST API | Перелік файлів та метадані репозиторію | Необов’язкова для публічних запитів; діють ліміти GitHub |

**Основна адреса:**

```text
https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/
```

**Резервна адреса:**

```text
https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/
```

Додайте ім’я JSON-файлу до базової адреси. Метод — `GET`. Це доступ до статичних даних, а не окремий REST-сервер NBU Rate: параметри фільтрації валют, дат чи банків обробляйте у своєму коді.

### Додаткові JSON-файли

| Файл | Призначення | GitHub Raw | CDN |
| :--- | :--- | :---: | :---: |
| `privat.json` | Курси ПриватБанку | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/privat.json) | [CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/privat.json) |
| `mono.json` | Курси monobank | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/mono.json) | [CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/mono.json) |
| `cities.json` | Курси обмінників за містами | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/cities.json) | [CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/cities.json) |
| `settlements/index.json` | Індекс довідника населених пунктів | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/settlements/index.json) | [CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/settlements/index.json) |
| `bank-fetch-status.json` | Звіт збору банківських курсів | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/bank-fetch-status.json) | [CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/bank-fetch-status.json) |
| `bank-health.json` | Діагностика банківських даних | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/bank-health.json) | [CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/bank-health.json) |
| `core-status.json` | Стан оновлення основних джерел | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/core-status.json) | [CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/core-status.json) |

Ідентифікатори інших банків беріть із [`bank-files.json`](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/bank-files.json) (`files`); адреса файлу — `data/<bank-id>.json`. Для довідника населених пунктів спочатку отримайте індекс, а потім відповідний файл регіону.

Файли наведено за структурою, яку використовує вебсайт NBU Rate; їхній фактичний стан та доступність перевіряйте перед інтеграцією. Перелік може змінюватися.

### Приклади запитів

<details>
<summary><strong>JavaScript — отримати курс USD</strong></summary>

```javascript
const BASES = [
  "https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/",
  "https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/"
];

async function loadJSON(file) {
  for (const base of BASES) {
    try {
      const res = await fetch(base + file, {
        signal: AbortSignal.timeout(10000)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      console.warn(base, error.message);
    }
  }
  throw new Error("Дані тимчасово недоступні");
}

const feed = await loadJSON("nbu.json");
const usd = Array.isArray(feed.data)
  ? feed.data.find(item => item.cc === "USD")
  : undefined;
if (!usd || !Number.isFinite(Number(usd.rate)) || Number(usd.rate) <= 0) {
  throw new Error("Курс USD недоступний");
}
console.log("USD:", usd.rate, "UAH");
console.log("Дата курсу:", usd.exchangedate ?? usd.date);
console.log("Оновлено:", feed.updatedAt);
```

Приклад використовує перший доступний запис USD. Якщо файл містить кілька дат, оберіть потрібну дату окремо. Для браузерів без підтримки `AbortSignal.timeout()` використовуйте `AbortController` або сумісний механізм тайм-ауту.

</details>

<details>
<summary><strong>Python — отримати список валют</strong></summary>

```python
import json
from urllib.request import urlopen

url = "https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu.json"

with urlopen(url, timeout=10) as response:
    feed = json.load(response)

for item in feed.get("data", []):
    print(item.get("cc"), item.get("rate"), item.get("exchangedate"))

print("Updated:", feed.get("updatedAt"))
```

</details>

<details>
<summary><strong>cURL — завантажити JSON</strong></summary>

```bash
curl --fail --location --max-time 15 "https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu.json" -o nbu.json
```

</details>

<details>
<summary><strong>GitHub REST API — перелік файлів</strong></summary>

```bash
curl --fail --location --max-time 15 \
  -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/He-Trogati-Mne/nbu-rate-data/contents/data?ref=main"
```

Відповідь містить метадані елементів каталогу (`name`, `path`, `type`, `download_url`). Для отримання підкаталогів звертайтеся до відповідного шляху API. Не плутайте відповідь GitHub API з фінансовими даними.

</details>

### Структура JSON

Приклади полів за збереженим кодом вебсайту, а не гарантована версійована схема. Значення в прикладі умовні, не актуальні курси.

```json
{
  "updatedAt": "2026-01-01T12:00:00Z",
  "data": [
    { "cc": "USD", "rate": 40.0, "exchangedate": "01.01.2026" }
  ]
}
```

| Поле | Опис |
| :--- | :--- |
| `updatedAt` | Час оновлення набору, якщо наявний |
| `checkedAt` | Час перевірки джерела, якщо наявний |
| `data` | Основні дані; масив або об’єкт залежно від набору |
| `cc`, `rate`, `exchangedate` | Код валюти, курс НБУ та дата курсу |
| `symbol`, `price`, `asOf`, `history` | Поля ринкових котирувань, залежно від набору |
| `buy`, `sell` | Курси купівлі та продажу в нормалізованих банківських даних; формати окремих банків можуть відрізнятися |

### Рекомендації для інтеграцій

- Кешуйте дані локально та не надсилайте запит при кожній дії користувача. Орієнтуйтеся на плановий інтервал оновлення 30 хвилин.
- Перевіряйте HTTP-статус, типи полів та фактичну дату котирування. `updatedAt` і дата курсу — різні параметри.
- У разі помилки або HTTP 429 використовуйте затримку перед повторним запитом; за можливості показуйте останні коректні дані з позначкою часу.
- CDN може повертати старіший кеш. За необхідності порівнюйте часові мітки з основним джерелом.
- Не припускайте, що всі банки або активи завжди доступні. Не підставляйте нуль замість відсутнього курсу.
- Дотримуйтеся умов GitHub, CDN і першоджерел. Публічний JSON не є гарантією безперебійної роботи чи необмеженою ліцензією на сторонні дані.

<p align="center"><a href="https://github.com/He-Trogati-Mne/nbu-rate-data/tree/main/data">Усі JSON-файли</a> &nbsp;·&nbsp; <a href="https://github.com/He-Trogati-Mne/nbu-rate-data/actions">Стан оновлень</a> &nbsp;·&nbsp; <a href="https://github.com/He-Trogati-Mne/nbu-rate-data/issues">Повідомити про проблему</a></p>

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/github.svg" width="22" height="22" alt="">&nbsp; Як долучитися</h2>

- [Issues](https://github.com/He-Trogati-Mne/nbu-rate-data/issues) — повідомляйте про помилки, застарілі дані та пропонуйте нові офіційні джерела.
- [Pull requests](https://github.com/He-Trogati-Mne/nbu-rate-data/pulls) — пропонуйте виправлення та покращення коду.

<h2 align="center"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/privacy.svg" width="22" height="22" alt="">&nbsp; Ліцензія та застереження</h2>

Умови використання коду визначаються ліцензією репозиторію, якщо її опубліковано. Публічний доступ до JSON сам по собі не надає необмежених прав на повторне використання даних третіх сторін; враховуйте умови першоджерел.

Дані мають інформаційний характер і не є фінансовою рекомендацією. Точність, повнота та своєчасність даних не гарантуються. Перед фінансовими операціями перевіряйте актуальні курси безпосередньо у джерелах.

---

<a name="english-version"></a>

<details>
<summary><img src="https://flagcdn.com/w40/gb.png" width="22" alt="Flag of the United Kingdom"> <strong>English version</strong></summary>

<br>

### <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/database.svg" width="22" height="22" alt=""> Overview

**NBU Rate Data** is a public financial dataset for the Ukrainian project [NBU Rate](https://nbu-rate.info/), published in JSON format.

**Project goal:** make financial data accessible to users and developers, consolidate exchange rates and market quotes, and provide convenient JSON access for NBU Rate and other integrations.

### <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/tools.svg" width="22" height="22" alt=""> Datasets

| | Category | Data |
| :---: | :--- | :--- |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/converter.svg" width="20" height="20" alt=""> | **Currencies** | Official NBU rates and historical data |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/banks.svg" width="20" height="20" alt=""> | **Banks** | Ukrainian bank exchange rates |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/cities.svg" width="20" height="20" alt=""> | **Exchange offices** | Currency exchange rates in Ukrainian cities |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/crypto.svg" width="20" height="20" alt=""> | **Crypto** | Cryptocurrency quotes |
| <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/stocks.svg" width="20" height="20" alt=""> | **Stocks** | Stock market quotes |

### <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/code.svg" width="22" height="22" alt=""> Public JSON access

Public JSON files are available without authentication: [NBU rates](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu.json), [NBU history](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu-history.json), [crypto](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/crypto.json), [stocks](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/stocks.json), and [bank file index](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/bank-files.json). [Browse all datasets](https://github.com/He-Trogati-Mne/nbu-rate-data/tree/main/data).

### <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/refresh.svg" width="20" height="20" alt=""> Data updates

Automatic updates are scheduled every 30 minutes via GitHub Actions. Scheduled runs may be delayed or skipped, resulting in occasional delays of 1–8 hours. The developer triggers updates manually when necessary. Exact update times are not guaranteed.

### <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/code.svg" width="22" height="22" alt=""> Developer API and JSON

Use HTTP `GET` with the [GitHub Raw base](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu.json) or [jsDelivr CDN](https://cdn.jsdelivr.net/gh/He-Trogati-Mne/nbu-rate-data@main/data/nbu.json). No API key is needed for public files. The [GitHub REST API](https://api.github.com/repos/He-Trogati-Mne/nbu-rate-data/contents/data?ref=main) lists repository files and metadata; it is not a financial filtering API. The datasets are static JSON files, so filter by currency, date or bank in your own application.

See the [developer section](#developers) for JavaScript, Python and cURL examples, additional files and field descriptions. Check timestamps, validate fields, cache responses and handle missing data, rate limits and stale CDN responses. The listed structure reflects the saved website code and may change; live responses have not been verified.

### <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/github.svg" width="22" height="22" alt=""> How to contribute

Report errors or suggest official data sources via [Issues](https://github.com/He-Trogati-Mne/nbu-rate-data/issues). Submit code improvements via [Pull requests](https://github.com/He-Trogati-Mne/nbu-rate-data/pulls).

### <img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/privacy.svg" width="22" height="22" alt=""> License and disclaimer

Code usage is governed by the repository license, if published. Public access to JSON does not automatically grant unrestricted rights to reuse third-party data; respect the original sources' terms.

Data is provided for informational purposes only, not as financial advice. Accuracy, completeness and timeliness are not guaranteed. Verify current rates with the original sources before making financial transactions.

</details>

---

<div align="center">

<img src="https://flagcdn.com/w40/ua.png" width="22" alt="Прапор України"> **NBU Rate — український незалежний проєкт**

<a href="https://nbu-rate.info/"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/web.svg" width="18" height="18" alt=""> Вебсайт</a> &nbsp;·&nbsp; <a href="https://t.me/NBURateInfoBot"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/telegram.svg" width="18" height="18" alt=""> Telegram</a> &nbsp;·&nbsp; <a href="https://github.com/He-Trogati-Mne/nbu-rate-data/actions"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/automation.svg" width="18" height="18" alt=""> GitHub Actions</a>

<p><sub>Розробник — <a href="https://github.com/He-Trogati-Mne">He_Trogati_Mne</a></sub></p>

<p><a href="https://github.com/He-Trogati-Mne/NBU-Rate">NBU Rate</a> &nbsp;·&nbsp; <a href="https://github.com/He-Trogati-Mne/NBU-Rate-icons"><img src="https://raw.githubusercontent.com/He-Trogati-Mne/NBU-Rate-icons/main/svg/tools.svg" width="18" height="18" alt=""> NBU Rate Icons</a></p>

</div>
