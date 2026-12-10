<div align="center">

<h1><img src="https://flagcdn.com/w40/ua.png" width="30" alt="Прапор України"> NBU Rate Data</h1>

**Відкрита база фінансових даних України**

<a href="https://nbu-rate.info/"><img src="https://api.iconify.design/lucide/globe.svg?color=%236398d9" width="18" height="18" alt=""> Вебсайт</a> &nbsp;·&nbsp; <a href="https://t.me/NBURateInfoBot"><img src="https://api.iconify.design/simple-icons/telegram.svg?color=%23229ed9" width="18" height="18" alt=""> Telegram</a> &nbsp;·&nbsp; <a href="https://github.com/He-Trogati-Mne/nbu-rate-data/actions"><img src="https://api.iconify.design/simple-icons/githubactions.svg?color=%232088ff" width="18" height="18" alt=""> GitHub Actions</a>

<br>

![Формат JSON](https://img.shields.io/badge/%D0%A4%D0%BE%D1%80%D0%BC%D0%B0%D1%82-JSON-475569?style=flat-square&logo=json&logoColor=white)
![Плановий розклад](https://img.shields.io/badge/%D0%A0%D0%BE%D0%B7%D0%BA%D0%BB%D0%B0%D0%B4-30%20%D1%85%D0%B2-2563eb?style=flat-square)
![Можлива затримка](https://img.shields.io/badge/%D0%97%D0%B0%D1%82%D1%80%D0%B8%D0%BC%D0%BA%D0%B0-1%E2%80%938%20%D0%B3%D0%BE%D0%B4-d97706?style=flat-square)

<a href="#ukrainian"><img src="https://flagcdn.com/w40/ua.png" width="22" alt="Прапор України"> Українська</a> &nbsp;|&nbsp; <a href="#english-version"><img src="https://flagcdn.com/w40/gb.png" width="22" alt="Flag of the United Kingdom"> English</a>

</div>

<a name="ukrainian"></a>

## <img src="https://api.iconify.design/lucide/database.svg?color=%236398d9" width="22" height="22" alt=""> Огляд

**NBU Rate Data** — відкрита база фінансових даних для українського проєкту [NBU Rate](https://nbu-rate.info/). Дані публікуються у форматі JSON.

## <img src="https://api.iconify.design/lucide/layers.svg?color=%236398d9" width="22" height="22" alt=""> Набори даних

| | Розділ | Дані |
| :---: | :--- | :--- |
| <img src="https://api.iconify.design/lucide/arrow-left-right.svg?color=%236398d9" width="20" height="20" alt=""> | **Валюти** | Офіційні курси НБУ та історія курсів |
| <img src="https://api.iconify.design/lucide/landmark.svg?color=%236398d9" width="20" height="20" alt=""> | **Банки** | Курси українських банків |
| <img src="https://api.iconify.design/lucide/map-pin.svg?color=%236398d9" width="20" height="20" alt=""> | **Обмінники** | Курси обміну валют у містах України |
| <img src="https://api.iconify.design/lucide/bitcoin.svg?color=%236398d9" width="20" height="20" alt=""> | **Криптовалюти** | Котирування криптовалют |
| <img src="https://api.iconify.design/lucide/chart-line.svg?color=%236398d9" width="20" height="20" alt=""> | **Акції** | Котирування фондового ринку |

## <img src="https://api.iconify.design/lucide/file-json.svg?color=%236398d9" width="22" height="22" alt=""> Публічний доступ до JSON

Дані можна переглядати та отримувати через публічні посилання без авторизації. Для інтеграцій використовуйте формат JSON.

| Файл | Призначення | Доступ |
| :--- | :--- | :--- |
| `nbu.json` | Офіційні курси НБУ | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu.json) |
| `nbu-history.json` | Історія курсів НБУ | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu-history.json) |
| `crypto.json` | Криптовалюти | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/crypto.json) |
| `stocks.json` | Акції | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/stocks.json) |
| `bank-files.json` | Перелік файлів банків | [JSON](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/bank-files.json) |

[Усі набори даних](https://github.com/He-Trogati-Mne/nbu-rate-data/tree/main/data) · [Переглянути файли через GitHub API](https://api.github.com/repos/He-Trogati-Mne/nbu-rate-data/contents/data)

## <img src="https://api.iconify.design/lucide/refresh-cw.svg?color=%236398d9" width="22" height="22" alt=""> Оновлення даних

| | Параметр | Інформація |
| :---: | :--- | :--- |
| <img src="https://api.iconify.design/lucide/clock.svg?color=%236398d9" width="20" height="20" alt=""> | **Плановий розклад** | Кожні 30 хвилин через GitHub Actions |
| <img src="https://api.iconify.design/lucide/hourglass.svg?color=%23d97706" width="20" height="20" alt=""> | **Можлива затримка** | Від 1 до 8 годин |
| <img src="https://api.iconify.design/lucide/settings.svg?color=%236398d9" width="20" height="20" alt=""> | **Ручне оновлення** | Запускається розробником за потреби |

> <img src="https://api.iconify.design/lucide/triangle-alert.svg?color=%23d97706" width="18" height="18" alt=""> **Важливо:** через затримки або пропуски запланованих запусків GitHub Actions оновлення даних може відбуватися із запізненням. У таких випадках розробник запускає оновлення вручну. Точний час оновлення не гарантується.

<a href="https://github.com/He-Trogati-Mne/nbu-rate-data/actions"><img src="https://api.iconify.design/lucide/activity.svg?color=%236398d9" width="18" height="18" alt=""> Переглянути стан оновлень</a>

## <img src="https://api.iconify.design/lucide/git-pull-request.svg?color=%236398d9" width="22" height="22" alt=""> Як долучитися

- [Issues](https://github.com/He-Trogati-Mne/nbu-rate-data/issues) — повідомляйте про помилки, застарілі дані та пропонуйте нові офіційні джерела.
- [Pull requests](https://github.com/He-Trogati-Mne/nbu-rate-data/pulls) — пропонуйте виправлення та покращення коду.

## <img src="https://api.iconify.design/lucide/scale.svg?color=%236398d9" width="22" height="22" alt=""> Ліцензія та застереження

Умови використання коду визначаються ліцензією репозиторію, якщо її опубліковано. Публічний доступ до JSON сам по собі не надає необмежених прав на повторне використання даних третіх сторін; враховуйте умови першоджерел.

Дані мають інформаційний характер і не є фінансовою рекомендацією. Точність, повнота та своєчасність даних не гарантуються. Перед фінансовими операціями перевіряйте актуальні курси безпосередньо у джерелах.

---

<a name="english-version"></a>

<details>
<summary><img src="https://flagcdn.com/w40/gb.png" width="22" alt="Flag of the United Kingdom"> <strong>English version</strong></summary>

<br>

### <img src="https://api.iconify.design/lucide/database.svg?color=%236398d9" width="22" height="22" alt=""> Overview

**NBU Rate Data** is a public financial dataset for the Ukrainian project [NBU Rate](https://nbu-rate.info/), published in JSON format.

### <img src="https://api.iconify.design/lucide/layers.svg?color=%236398d9" width="22" height="22" alt=""> Datasets

| | Category | Data |
| :---: | :--- | :--- |
| <img src="https://api.iconify.design/lucide/arrow-left-right.svg?color=%236398d9" width="20" height="20" alt=""> | **Currencies** | Official NBU rates and historical data |
| <img src="https://api.iconify.design/lucide/landmark.svg?color=%236398d9" width="20" height="20" alt=""> | **Banks** | Ukrainian bank exchange rates |
| <img src="https://api.iconify.design/lucide/map-pin.svg?color=%236398d9" width="20" height="20" alt=""> | **Exchange offices** | Currency exchange rates in Ukrainian cities |
| <img src="https://api.iconify.design/lucide/bitcoin.svg?color=%236398d9" width="20" height="20" alt=""> | **Crypto** | Cryptocurrency quotes |
| <img src="https://api.iconify.design/lucide/chart-line.svg?color=%236398d9" width="20" height="20" alt=""> | **Stocks** | Stock market quotes |

### <img src="https://api.iconify.design/lucide/file-json.svg?color=%236398d9" width="22" height="22" alt=""> Public JSON access

Public JSON files are available without authentication: [NBU rates](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu.json), [NBU history](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/nbu-history.json), [crypto](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/crypto.json), [stocks](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/stocks.json), and [bank file index](https://raw.githubusercontent.com/He-Trogati-Mne/nbu-rate-data/main/data/bank-files.json). [Browse all datasets](https://github.com/He-Trogati-Mne/nbu-rate-data/tree/main/data).

### <img src="https://api.iconify.design/lucide/refresh-cw.svg?color=%236398d9" width="20" height="20" alt=""> Data updates

Automatic updates are scheduled every 30 minutes via GitHub Actions. Scheduled runs may be delayed or skipped, resulting in occasional delays of 1–8 hours. The developer triggers updates manually when necessary. Exact update times are not guaranteed.

### <img src="https://api.iconify.design/lucide/git-pull-request.svg?color=%236398d9" width="22" height="22" alt=""> How to contribute

Report errors or suggest official data sources via [Issues](https://github.com/He-Trogati-Mne/nbu-rate-data/issues). Submit code improvements via [Pull requests](https://github.com/He-Trogati-Mne/nbu-rate-data/pulls).

### <img src="https://api.iconify.design/lucide/scale.svg?color=%236398d9" width="22" height="22" alt=""> License and disclaimer

Code usage is governed by the repository license, if published. Public access to JSON does not automatically grant unrestricted rights to reuse third-party data; respect the original sources' terms.

Data is provided for informational purposes only, not as financial advice. Accuracy, completeness and timeliness are not guaranteed. Verify current rates with the original sources before making financial transactions.

</details>

---

<div align="center">

<img src="https://flagcdn.com/w40/ua.png" width="22" alt="Прапор України"> **NBU Rate — український незалежний проєкт**

<a href="https://nbu-rate.info/"><img src="https://api.iconify.design/lucide/globe.svg?color=%236398d9" width="18" height="18" alt=""> Вебсайт</a> &nbsp;·&nbsp; <a href="https://t.me/NBURateInfoBot"><img src="https://api.iconify.design/simple-icons/telegram.svg?color=%23229ed9" width="18" height="18" alt=""> Telegram</a> &nbsp;·&nbsp; <a href="https://github.com/He-Trogati-Mne/nbu-rate-data/actions"><img src="https://api.iconify.design/simple-icons/githubactions.svg?color=%232088ff" width="18" height="18" alt=""> GitHub Actions</a>

</div>
