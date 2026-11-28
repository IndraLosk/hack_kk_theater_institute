# hack_kk_theater_institute

Веб-приложение для кейса Театрального института имени Бориса Щукина: загружаем
Excel-файл с данными театра, смотрим интерактивные графики по декомпозированной таблице
мероприятий и дописываем строки обратно в исходный файл.

- Бэкенд: FastAPI + openpyxl + pandas, отдаёт страницу и JSON API.
- Фронтенд: обычные HTML/CSS/JS без сборки, графики рисуются в SVG.
- База данных не нужна: данные лежат в `.xlsx` в `backend/uploads/`.

## Требования

- Python 3.10+ (проверено на 3.12)
- `make` и Linux/WSL (Makefile использует `.venv/bin/python`)
- Браузер

## Быстрый старт

```bash
git clone <repo> && cd hack_kk_theater_institute
make install        # создать .venv и поставить зависимости
make run            # http://127.0.0.1:8021
```

Открыть <http://127.0.0.1:8021>. Документация API — `/docs`.

Другие команды:

| Команда | Что делает |
| --- | --- |
| `make install` | создаёт `.venv` и ставит `backend/requirements.txt` |
| `make run` | запускает сервер на `127.0.0.1:8021` |
| `make dev` | то же, но с автоперезагрузкой при правках Python |
| `make check` | проверяет синтаксис бэкенда |
| `make clean` | удаляет `.venv` и кэши |

Порт и хост меняются переменными: `make run PORT=8000 HOST=0.0.0.0`.
Порт по умолчанию — **8021**.

## Как пользоваться интерфейсом

1. **Загрузка.** «Выбрать файл» → «Загрузить документ», либо клик по уже загруженному
   файлу из списка. Файлы сохраняются в `backend/uploads/` и не пропадают после
   перезапуска сервера.
2. **Графики.** В сайдбаре — периоды по каждому графику («С»/«По»), «+ график»,
   «Сравнить» и режим сравнения («По датам» / «По дню периода»).
   В карточке графика свои настройки: **Лист · Ось X · Ось Y · Тип**.
   - «Ось X» и «Ось Y» — один и тот же список столбцов; выбрать один и тот же
     столбец в оба места нельзя.
   - Нечисловой столбец в «Оси Y» считается как количество записей.
3. **Добавить данные.** Кнопка в шапке: выбрать файл и лист, заполнить значения и
   «Сохранить». Для нового листа по умолчанию предлагаются обычные столбцы;
   «Новая структура таблицы» переключает на ручные пары «название / значение».

Запись идёт точечно в XML листа, поэтому формулы и стили файла не теряются.

## Структура

```
Makefile                 # единственная точка входа: install / run / dev / check / clean
backend/                 # бэкенд: HTTP и работа с данными
  requirements.txt
  app/                   # HTTP, схемы, конфиг, отдача фронта
    main.py              # создание FastAPI, CORS, /static из ../frontend, страница /
    api/router.py        # подключение роутов
    api/routes/          # dataset.py, documents.py, rows.py, health.py
    schemas/rows.py      # pydantic-модели запросов
    core/config.py       # настройки (env)
    services/            # оркестрация: uploads, datasets, rows, storage, cache, errors
  data/                  # работа с данными, без FastAPI
    decompose_excel.py   # нормализация исходных листов в таблицу мероприятий
    events.py            # преобразование DataFrame в JSON для графиков
    values.py            # "30.09.2025", "5", "0,845" → дата / число / текст
    xlsx/                # чтение исходных листов для редактора
    writer/              # запись: xml, styles, archive, writer, columns
  uploads/               # загруженные .xlsx (в git не попадают)
frontend/                # вёрстка без сборки, отдаётся как /static
  index.html
  style.css
  app.js
  assets/                # картинки: hall, scroll, shchukin, banner
```

## Где что менять

| Хочу | Куда идти |
| --- | --- |
| вёрстку, тексты, стили страницы | `frontend/index.html`, `frontend/style.css` |
| логику графиков и интерфейса | `frontend/app.js` |
| новый эндпоинт | `backend/app/api/routes/*.py` + `api/router.py` |
| формат запроса/ответа | `backend/app/schemas/` |
| правила загрузки, кэш, добавление строк | `backend/app/services/` |
| нормализацию и расчёт полей мероприятий | `backend/data/decompose_excel.py` |
| исходные листы и заголовки для редактора | `backend/data/xlsx/` |
| запись строк и листов в .xlsx | `backend/data/writer/` |
| разбор введённых значений | `backend/data/values.py` |
| настройки приложения | `backend/app/core/config.py` |

Переменные окружения: `APP_NAME`, `APP_VERSION`, `API_PREFIX`, `CORS_ORIGINS`
(через запятую), `UPLOADS_DIR`.

## Правила слоёв

- `data/` — только данные: не импортирует `app`, не знает про HTTP.
- `app/services/` — оркестрация: файлы, кэш, вызовы `data`, доменные ошибки
  (`ServiceError` со статусом).
- `app/api/routes/` — тонкие роуты: проверить запрос, вызвать сервис, вернуть JSON.
- `openpyxl` не используется в роутах и в `services` — только в `data/`.
- Ошибки бизнес-логики бросаем через `app/services/errors.py`, роут превращает их
  в HTTP-код.

## Как добавить свою обработку данных

1. Расчёт пишем в `backend/data/` (например, `data/metrics.py`) — чистая функция:

   ```python
   def revenue_by_month(sheet: dict) -> list[dict]:
       ...
   ```

   Внутри можно опираться на уже разобранные листы: `from data.xlsx import parse_xlsx`.
2. Проверить локально скриптом:

   ```bash
   cd backend
   ../.venv/bin/python -c "from data.xlsx import parse_xlsx; ..."
   ```
3. Обернуть в сервис `backend/app/services/` (достать файл, взять разбор из `cache`).
4. Добавить роут в `backend/app/api/routes/` и подключить его в `api/router.py`.
5. Проверить: `make check`, затем `make dev` и запрос через `/docs`.

## API

| Метод | Путь | Назначение |
| --- | --- | --- |
| GET | `/health` | проверка живости |
| GET | `/api/files` | список загруженных файлов |
| GET | `/api/data?file=<имя>` | декомпозированные мероприятия в `sheets`; исходные листы для редактора в `source_sheets` |
| POST | `/upload` | загрузка `.xlsx` (multipart, до 20 МБ) |
| POST | `/api/rows` | добавить строку или создать лист |
| GET | `/api/dashboard?file=<имя>` | KPI, план-факт, репертуар, жизненный цикл |
| GET | `/api/ticket-sales` | снимки остатков и покупок билетов из Intickets |

`POST /api/rows`:

```json
{
  "file": "Данные.xlsx",
  "sheet": "Сентябрь_2025",
  "new": false,
  "columns": [
    {"name": "Дата", "value": "30.09.2025"},
    {"name": "Мероприятие", "value": "Кабаре"}
  ]
}
```

## Афиша и продажи билетов (Intickets)

В `scripts/` два независимых инструмента; в приложении они не запускаются.

`parse_shchukin_afisha.py` — разбирает афишу `theatre.htvs.ru/afisha/` (Bitrix,
серверный HTML) и пишет `.xlsx` с листами «Сеансы», «Сводка», «О данных»:

```bash
python3 scripts/parse_shchukin_afisha.py --all-months -o afisha.xlsx
```

Афиша отдаёт только статус («Билетов нет» / «Продажи скоро откроются»), количества
проданных и свободных мест в ней нет. Их берёт второй скрипт.

`track_intickets.py` — открывает виджет Intickets в браузере (Playwright + Chromium),
дожидается отрисовки схемы зала на `canvas` и считает точки по цветам: серые — места
уже проданы или заблокированы, цветные — свободные, цвет = ценовая категория.
Каждый запуск дописывает снимок в `backend/data/ticket_history.json`, поэтому разница
между снимками и есть покупки за период. Дашборд показывает эти данные в карточке
«Покупка билетов: снимки Intickets».

```bash
./scripts/track_intickets.sh --limit 20        # ближайшие сеансы
./scripts/track_intickets.sh --all-months --limit 80 --out sales.xlsx
./scripts/track_intickets.sh --seance 77374295  # один сеанс
```

Разовая подготовка (Linux/WSL, Chromium скачивается ~130 МБ):

```bash
python3 -m venv ~/.venvs/track
~/.venvs/track/bin/pip install playwright
~/.venvs/track/bin/python -m playwright install chromium
mkdir -p ~/pwlibs && cd ~/pwlibs && apt-get download libnspr4 libnss3
for f in *.deb; do dpkg -x "$f" ~/pwlibs/root; done   # без sudo: библиотеки рядом
```

`track_intickets.sh` сам подставляет `LD_LIBRARY_PATH` и venv. Снимки удобно собирать
по расписанию — например, cron раз в 30 минут:

```cron
*/30 * * * * /path/to/repo/scripts/track_intickets.sh --all-months --limit 80 >> /tmp/intickets.log 2>&1
```

Скрипт видит только те сеансы, где виджет реально открылся: у распроданных и у ещё
не поступивших в продажу сеансов страница кассы приходит без iframe Intickets.

## Частые проблемы

- **`address already in use`** — порт 8021 занят: `lsof -i:8021` (или
  `ss -ltnp | grep 8021`), затем `kill <pid>`; иногда помогает `pkill -f "port 8021"`.
- **`No module named fastapi`** — не выполнен `make install` (venv пустой).
- **Изменения не видны в браузере** — статика кэшируется, обновите Ctrl+F5.
- **Файл не появился в списке** — он должен лежать в `backend/uploads/` и иметь
  расширение `.xlsx`; список обновляется при открытии экрана выбора файла.
- **Странные имена колонок** — имена берутся из двух строк шапки с учётом
  объединённых ячеек, наружу отдаются в читаемом виде: «Расходы, Гонорар»,
  «День недели», столбец с датами называется «Дата» (исходное имя — в поле
  `source`). Колонки без заголовка (`Столбец N`) скрываются интерфейсом.

## Git

- В `.gitignore` уже исключены `*.xlsx`, `*.pdf` (данные кейса), `.venv/`,
  `__pycache__/`, `.env`.
- Загруженные файлы из `backend/uploads/` в репозиторий не коммитим.
- Ветка с бэкендом — `backend`.
