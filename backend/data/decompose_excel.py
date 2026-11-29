from datetime import date, datetime, time

import numpy as np
import pandas as pd

MONTHS = {
    "январь": 1,
    "февраль": 2,
    "март": 3,
    "апрель": 4,
    "май": 5,
    "июнь": 6,
    "июль": 7,
    "август": 8,
    "сентябрь": 9,
    "октябрь": 10,
    "ноябрь": 11,
    "декабрь": 12,
}
WEEKDAYS = ("пн", "вт", "ср", "чт", "пт", "сб", "вс")

NUMERIC_COLUMNS = {
    "плановое_количество",
    "плановая_сумма",
    "фактическое_количество",
    "фактическая_сумма",
    "расходы",
    "гонорар",
    "РАО",
    "прибыль",
    "заполненность_зала",
}

TEXT_COLUMNS = [
    "мероприятие",
    "примечание",
]

RESULT_COLUMNS = [
    "дата",
    "день_недели",
    "время",
    "мероприятие",
    "плановое_количество",
    "плановая_сумма",
    "фактическое_количество",
    "фактическая_сумма",
    "расходы",
    "гонорар",
    "РАО",
    "прибыль",
    "примечание",
    "заполненность_зала",
    "лист",
    "строка_excel",
]


def normalize_headers(values):
    return (
        pd.Series(values, dtype="string")
        .fillna("")
        .str.strip()
        .str.lower()
        .str.split()
        .str.join(" ")
    )


def header_position(headers, titles, sheet_name, required=True):
    if isinstance(titles, str):
        titles = {titles}
    positions = np.flatnonzero(headers.isin(titles).to_numpy())

    if len(positions) == 0:
        if required:
            raise ValueError(f"{sheet_name}: не найден заголовок {titles}")
        return None

    return int(positions[0])


def get_layout(raw, sheet_name):
    """Возвращает нулевые индексы исходных колонок."""
    first_header = normalize_headers(raw.iloc[0])
    second_header = normalize_headers(raw.iloc[1])

    planned = header_position(
        first_header,
        "плановый сбор",
        sheet_name,
    )
    actual = header_position(
        first_header,
        "итого реализовано",
        sheet_name,
    )
    expenses = header_position(
        first_header,
        "расходы",
        sheet_name,
    )

    return {
        "дата": 0,
        "время": header_position(
            first_header,
            "время",
            sheet_name,
            required=False,
        ),
        "мероприятие": header_position(
            first_header,
            "мероприятие",
            sheet_name,
        ),
        "плановое_количество": planned,
        "плановая_сумма": planned + 1,
        "фактическое_количество": actual,
        "фактическая_сумма": actual + 1,
        "расходы": expenses,
        "гонорар": expenses + 1,
        "РАО": header_position(
            first_header,
            "рао",
            sheet_name,
            required=False,
        ),
        "прибыль": header_position(
            second_header,
            "прибыль",
            sheet_name,
            required=False,
        ),
        "заполненность_зала": header_position(
            second_header,
            "% заполненности зала",
            sheet_name,
            required=False,
        ),
        "примечание": header_position(
            second_header,
            {"примечание", "договор"},
            sheet_name,
            required=False,
        ),
    }


def get_year_month(sheet_name):
    month_name, separator, year_text = sheet_name.strip().rpartition("_")
    month_name = month_name.lower()

    if not separator or month_name not in MONTHS or not year_text.isdigit():
        raise ValueError(f"Неизвестное имя листа: {sheet_name!r}")

    return int(year_text), MONTHS[month_name]


def parse_date(value, year, month):
    if isinstance(value, (datetime, date)):
        return pd.Timestamp(value).normalize()

    text = str(value).strip()
    try:
        return pd.Timestamp(datetime.strptime(text, "%Y-%m-%d"))
    except ValueError:
        pass

    try:
        day_text = text.split()[0]
        day = int(float(day_text))

        return pd.Timestamp(
            year=year,
            month=month,
            day=day,
        )
    except (ValueError, IndexError) as exc:
        raise ValueError(f"Некорректная дата: {value!r}") from exc


def format_time(value):
    if pd.isna(value):
        return pd.NA

    if isinstance(value, (datetime, time)):
        return value.strftime("%H:%M")

    return str(value).strip() or pd.NA


def clean_text_column(series):
    result = series.astype("string").str.strip().str.split().str.join(" ")

    return result.mask(result.eq(""))


def to_numeric_column(series, sheet_name, column_name):
    text = (
        series.astype("string")
        .str.strip()
        .str.replace("\xa0", "", regex=False)
        .str.replace(" ", "", regex=False)
        .str.replace(",", ".", regex=False)
    )

    # data_only=True возвращает ошибки формул Excel как текст. Для вычисляемых
    # полей это отсутствующее значение, а не повод отклонить весь отчёт:
    # ниже прибыль и заполняемость будут пересчитаны из доступных колонок.
    if column_name in {"прибыль", "заполненность_зала"}:
        excel_errors = {"#DIV/0!", "#N/A", "#VALUE!", "#REF!", "#NAME?", "#NUM!", "#NULL!"}
        text = text.mask(text.str.upper().isin(excel_errors))

    result = pd.to_numeric(text, errors="coerce")

    invalid = text.notna() & text.ne("") & result.isna()

    if invalid.any():
        rows = (series.index[invalid] + 1).tolist()

        raise ValueError(
            f"{sheet_name}, колонка {column_name!r}: "
            f"нечисловые значения в строках {rows}"
        )

    return result


def load_events(file_path):
    raw_sheets = pd.read_excel(
        file_path,
        sheet_name=None,
        header=None,
        engine="openpyxl",
    )

    sheets = []

    for sheet_name, raw in raw_sheets.items():
        try:
            year, month = get_year_month(sheet_name)
        except ValueError:
            continue  # лист не из отчёта (тестовый, сводный) — пропускаем

        raw = raw.iloc[:, :13]  # колонки A:M, как в исходном отчёте
        layout = get_layout(raw, sheet_name)

        data_rows = raw.iloc[2:]
        event_column = layout["мероприятие"]

        is_event = data_rows[event_column].map(
            lambda value: isinstance(value, str) and bool(value.strip())
        )

        event_rows = data_rows.loc[is_event]

        missing_date = event_rows[0].isna()
        if missing_date.any():
            rows = (event_rows.index[missing_date] + 1).tolist()
            raise ValueError(
                f"{sheet_name}: у мероприятий в строках {rows} не указана дата"
            )

        if event_rows.empty:
            continue

        sheet = pd.DataFrame(
            {
                name: (event_rows[index] if index is not None else pd.NA)
                for name, index in layout.items()
            }
        )

        sheet["дата"] = event_rows[0].map(
            lambda value: parse_date(value, year, month)
        )
        sheet["день_недели"] = sheet["дата"].map(
            lambda value: WEEKDAYS[value.dayofweek]
        )
        sheet["лист"] = sheet_name
        sheet["строка_excel"] = event_rows.index + 1

        for column in NUMERIC_COLUMNS:
            sheet[column] = to_numeric_column(sheet[column], sheet_name, column)

        for column in TEXT_COLUMNS:
            sheet[column] = clean_text_column(sheet[column])

        sheet["время"] = sheet["время"].map(format_time)

        sheets.append(sheet.dropna(axis=1, how="all"))

    if not sheets:
        return pd.DataFrame(columns=RESULT_COLUMNS)

    df = pd.concat(sheets, ignore_index=True)

    # dropna(axis=1) выше убирает полностью пустые необязательные колонки.
    # Восстанавливаем их перед расчётами, чтобы отчёт без РАО или прибыли
    # обрабатывался так же корректно, как полный отчёт.
    for column in NUMERIC_COLUMNS:
        if column not in df:
            df[column] = pd.Series(np.nan, index=df.index, dtype="float64")

    costs = df[["расходы", "гонорар", "РАО"]].fillna(0).sum(axis=1)

    # Прибыль в отчёте может учитывать РАО и другие удержания, не вынесенные
    # в отдельные колонки. Поэтому сохраняем значение источника, а формулой
    # заполняем только пропуски.
    calculated_profit = df["фактическая_сумма"] - costs
    df["прибыль"] = df["прибыль"].fillna(calculated_profit)

    planned_count = df["плановое_количество"].replace(0, np.nan)
    calculated_fill = df["фактическое_количество"] / planned_count * 100

    # В исходном Excel проценты обычно хранятся как доли (0,845), а редактор
    # принимает привычные проценты (84,5). Поддерживаем оба представления и
    # всегда возвращаем значение в процентах, а не смешиваем шкалы на листе.
    source_fill = df["заполненность_зала"]
    source_fill = source_fill.where(source_fill.abs() > 1.5, source_fill * 100)
    df["заполненность_зала"] = source_fill.fillna(calculated_fill)

    # если в файле не было части колонок, dropna(axis=1) их выкинул —
    # возвращаем пустыми, чтобы структура результата оставалась одинаковой
    for column in RESULT_COLUMNS:
        if column not in df.columns:
            df[column] = pd.NA

    return (
        df[RESULT_COLUMNS]
        .sort_values(["дата", "лист", "строка_excel"], kind="stable")
        .reset_index(drop=True)
    )
