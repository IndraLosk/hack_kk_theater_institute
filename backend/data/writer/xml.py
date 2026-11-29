import re
from datetime import date, datetime, time as datetime_time
from xml.sax.saxutils import escape, unescape

EXCEL_EPOCH = date(1899, 12, 30)


def col_letter(index: int) -> str:
    letters = ""
    number = index + 1
    while number:
        number, remainder = divmod(number - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters


def col_number(letters: str) -> int:
    value = 0
    for char in letters:
        value = value * 26 + (ord(char) - 64)
    return value - 1


def attr(tag: str, name: str) -> str | None:
    match = re.search(rf'\b{name}="([^"]*)"', tag)
    return unescape(match.group(1)) if match else None


def number_text(value: float) -> str:
    text = f"{value:.10f}".rstrip("0").rstrip(".")
    return text or "0"


def cell_xml(
    column: int,
    row: int,
    value,
    style: str | None = None,
    date_styles: set[int] | None = None,
) -> str:
    if value is None:
        return ""

    ref = f"{col_letter(column)}{row}"
    attrs = f' r="{ref}"'
    if style:
        attrs += f' s="{style}"'

    if isinstance(value, datetime):
        value = value.date()

    if isinstance(value, date):
        if style and style.isdigit() and date_styles and int(style) in date_styles:
            return f"<c{attrs}><v>{(value - EXCEL_EPOCH).days}</v></c>"
        return f'<c{attrs} t="inlineStr"><is><t>{escape(value.isoformat())}</t></is></c>'

    if isinstance(value, datetime_time):
        return f'<c{attrs} t="inlineStr"><is><t>{value.strftime("%H:%M")}</t></is></c>'

    if isinstance(value, bool):
        return f'<c{attrs} t="b"><v>{1 if value else 0}</v></c>'

    if isinstance(value, int):
        return f"<c{attrs}><v>{value}</v></c>"

    if isinstance(value, float):
        return f"<c{attrs}><v>{number_text(value)}</v></c>"

    return f'<c{attrs} t="inlineStr"><is><t xml:space="preserve">{escape(str(value))}</t></is></c>'


def insert_row(xml: str, row: int, cells: str) -> str:
    row_xml = f'<row r="{row}">{cells}</row>'

    # Целевой номер может уже быть у пустой форматированной строки. Её нужно
    # заменить, иначе duplicate row r="..." по-разному читается разными
    # движками Excel: openpyxl обычный видит новую запись, read_only — пустую.
    for match in re.finditer(r'<row\b[^>]*?\br="(\d+)"[^>]*?(?:/>|>.*?</row>)', xml, re.S):
        existing = int(match.group(1))
        if existing == row:
            return xml[: match.start()] + row_xml + xml[match.end() :]
        if existing > row:
            return xml[: match.start()] + row_xml + xml[match.start() :]

    if "</sheetData>" in xml:
        return xml.replace("</sheetData>", f"{row_xml}</sheetData>", 1)
    return re.sub(r"<sheetData\s*/>", f"<sheetData>{row_xml}</sheetData>", xml, count=1)


def update_dimension(xml: str, row: int, column: int) -> str:
    def replace(match: re.Match) -> str:
        start, end_col, end_row = match.group(1), match.group(2), int(match.group(3))
        if col_number(col_letter(column)) > col_number(end_col):
            end_col = col_letter(column)
        return f'<dimension ref="{start}:{end_col}{max(end_row, row)}"/>'

    return re.sub(r'<dimension ref="([A-Z]+\d+):([A-Z]+)(\d+)"/>', replace, xml, count=1)
