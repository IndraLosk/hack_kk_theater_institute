import os
import re
import zipfile
from datetime import date, datetime, time as datetime_time
from pathlib import Path
from xml.sax.saxutils import escape, unescape

from openpyxl import load_workbook

EXCEL_EPOCH = date(1899, 12, 30)
WORKSHEET_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"
WORKSHEET_CONTENT = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
BAD_TITLE = re.compile(r"[\\/*?:\[\]]")


class XlsxWriteError(ValueError):
    pass


def _col_letter(index: int) -> str:
    letters = ""
    number = index + 1
    while number:
        number, remainder = divmod(number - 1, 26)
        letters = chr(65 + remainder) + letters
    return letters


def _col_number(letters: str) -> int:
    value = 0
    for char in letters:
        value = value * 26 + (ord(char) - 64)
    return value - 1


def _attr(tag: str, name: str) -> str | None:
    match = re.search(rf'\b{name}="([^"]*)"', tag)
    return unescape(match.group(1)) if match else None


def _sheet_parts(archive: zipfile.ZipFile) -> dict[str, str]:
    workbook = archive.read("xl/workbook.xml").decode("utf-8")
    rels = archive.read("xl/_rels/workbook.xml.rels").decode("utf-8")

    targets: dict[str, str] = {}
    for tag in re.findall(r"<Relationship\b[^>]*>", rels):
        rid = _attr(tag, "Id")
        target = _attr(tag, "Target")
        if rid and target:
            targets[rid] = target

    parts: dict[str, str] = {}
    for tag in re.findall(r"<sheet\b[^>]*>", workbook):
        name = _attr(tag, "name")
        rid = _attr(tag, "r:id")
        if not name or not rid or rid not in targets:
            continue
        target = targets[rid]
        parts[name] = target.lstrip("/") if target.startswith("/") else f"xl/{target}"

    return parts


def _last_row(xml: str) -> tuple[int, dict[str, str]]:
    numbers = [int(value) for value in re.findall(r'<row\b[^>]*\br="(\d+)"', xml)]
    if not numbers:
        return 0, {}

    last = max(numbers)
    styles: dict[str, str] = {}
    match = re.search(rf'<row\b[^>]*\br="{last}"[^>]*>(.*?)</row>', xml, re.S)
    if match:
        for cell in re.findall(r"<c\b[^>]*", match.group(1)):
            ref = _attr(cell, "r")
            style = _attr(cell, "s")
            if ref and style:
                letters = re.match(r"[A-Z]+", ref)
                if letters:
                    styles[letters.group(0)] = style

    return last, styles


def _number_text(value: float) -> str:
    text = f"{value:.10f}".rstrip("0").rstrip(".")
    return text or "0"


def _is_date_format(code: str) -> bool:
    cleaned = re.sub(r'"[^"]*"', "", code or "")
    return bool(re.search(r"[dmyDMY]", cleaned))


def _date_style_indexes(archive: zipfile.ZipFile) -> set[int]:
    try:
        xml = archive.read("xl/styles.xml").decode("utf-8")
    except KeyError:
        return set()

    custom: dict[int, str] = {}
    for tag in re.findall(r"<numFmt\b[^>]*>", xml):
        num_fmt_id = _attr(tag, "numFmtId")
        if num_fmt_id and num_fmt_id.isdigit():
            custom[int(num_fmt_id)] = _attr(tag, "formatCode") or ""

    builtin = set(range(14, 23)) | {45, 46, 47}
    block = re.search(r"<cellXfs\b[^>]*>(.*?)</cellXfs>", xml, re.S)
    if not block:
        return set()

    result: set[int] = set()
    for index, tag in enumerate(re.findall(r"<xf\b[^>]*>", block.group(1))):
        num_fmt = _attr(tag, "numFmtId")
        num_fmt_id = int(num_fmt) if num_fmt and num_fmt.isdigit() else 0
        if num_fmt_id in builtin or _is_date_format(custom.get(num_fmt_id, "")):
            result.add(index)

    return result


def _cell_xml(
    column: int,
    row: int,
    value,
    style: str | None = None,
    date_styles: set[int] | None = None,
) -> str:
    if value is None:
        return ""

    ref = f"{_col_letter(column)}{row}"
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
        return f"<c{attrs}><v>{_number_text(value)}</v></c>"

    return f'<c{attrs} t="inlineStr"><is><t xml:space="preserve">{escape(str(value))}</t></is></c>'


def _insert_row(xml: str, row: int, cells: str) -> str:
    row_xml = f'<row r="{row}">{cells}</row>'
    if "</sheetData>" in xml:
        return xml.replace("</sheetData>", f"{row_xml}</sheetData>", 1)
    return re.sub(r"<sheetData\s*/>", f"<sheetData>{row_xml}</sheetData>", xml, count=1)


def _update_dimension(xml: str, row: int, column: int) -> str:
    def replace(match: re.Match) -> str:
        start, end_col, end_row = match.group(1), match.group(2), int(match.group(3))
        if _col_number(_col_letter(column)) > _col_number(end_col):
            end_col = _col_letter(column)
        return f'<dimension ref="{start}:{end_col}{max(end_row, row)}"/>'

    return re.sub(r'<dimension ref="([A-Z]+\d+):([A-Z]+)(\d+)"/>', replace, xml, count=1)


def _write(path: Path, replacements: dict[str, bytes], additions: dict[str, bytes]) -> None:
    temp = path.with_name(f"{path.stem}.tmp{path.suffix}")

    with zipfile.ZipFile(path) as source, zipfile.ZipFile(temp, "w", zipfile.ZIP_DEFLATED) as target:
        for info in source.infolist():
            data = replacements.get(info.filename, source.read(info.filename))
            target.writestr(info, data)
        for name, data in additions.items():
            target.writestr(name, data)

    try:
        workbook = load_workbook(temp)
        workbook.close()
    except Exception as exc:  # noqa: BLE001
        temp.unlink(missing_ok=True)
        raise XlsxWriteError("Не удалось сохранить файл: результат повреждён") from exc

    os.replace(temp, path)


def append_row(path: Path, sheet: str, values: dict[int, object]) -> None:
    if not values:
        raise XlsxWriteError("Нечего сохранять")

    with zipfile.ZipFile(path) as archive:
        parts = _sheet_parts(archive)
        target = parts.get(sheet)
        if target is None:
            raise XlsxWriteError("Лист не найден")

        xml = archive.read(target).decode("utf-8")
        row, styles = _last_row(xml)
        if row == 0:
            raise XlsxWriteError("На листе нет строк")

        date_styles = _date_style_indexes(archive)

        row += 1
        cells = "".join(
            _cell_xml(index, row, value, styles.get(_col_letter(index)), date_styles)
            for index, value in sorted(values.items())
        )
        if not cells:
            raise XlsxWriteError("Нечего сохранять")

        updated = _update_dimension(_insert_row(xml, row, cells), row, max(values))

    _write(path, {target: updated.encode("utf-8")}, {})


def create_sheet(path: Path, title: str, cells: list[tuple[str, object]]) -> None:
    title = (title or "").strip()
    if not title:
        raise XlsxWriteError("Укажите название листа")
    if len(title) > 31:
        raise XlsxWriteError("Название листа длиннее 31 символа")
    if BAD_TITLE.search(title):
        raise XlsxWriteError("В названии листа нельзя использовать \\ / * ? : [ ]")
    if not cells:
        raise XlsxWriteError("Добавьте хотя бы один столбец")

    with zipfile.ZipFile(path) as archive:
        names = set(archive.namelist())
        workbook = archive.read("xl/workbook.xml").decode("utf-8")
        rels = archive.read("xl/_rels/workbook.xml.rels").decode("utf-8")
        content_types = archive.read("[Content_Types].xml").decode("utf-8")

        existing = [unescape(_attr(tag, "name") or "") for tag in re.findall(r"<sheet\b[^>]*>", workbook)]
        if title in existing:
            raise XlsxWriteError("Лист с таким названием уже есть")

        number = 1
        while f"xl/worksheets/sheet{number}.xml" in names:
            number += 1
        part = f"xl/worksheets/sheet{number}.xml"

        sheet_ids = [int(_attr(tag, "sheetId") or 0) for tag in re.findall(r"<sheet\b[^>]*>", workbook)]
        rids = [int(match.group(1)) for match in re.finditer(r'Id="rId(\d+)"', rels)]

        sheet_id = max(sheet_ids + [0]) + 1
        rid = f"rId{max(rids + [0]) + 1}"

        header = "".join(_cell_xml(position, 1, name, None) for position, (name, _) in enumerate(cells))
        values = "".join(_cell_xml(position, 2, value, None) for position, (_, value) in enumerate(cells))

        sheet_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData><row r="1">{header}</row><row r="2">{values}</row></sheetData>'
            "</worksheet>"
        )

        workbook = workbook.replace(
            "</sheets>",
            f'<sheet name="{escape(title, {chr(34): "&quot;"})}" sheetId="{sheet_id}" r:id="{rid}"/></sheets>',
            1,
        )
        rels = rels.replace(
            "</Relationships>",
            f'<Relationship Id="{rid}" Type="{WORKSHEET_REL}" Target="worksheets/sheet{number}.xml"/>'
            "</Relationships>",
            1,
        )
        content_types = content_types.replace(
            "</Types>",
            f'<Override PartName="/{part}" ContentType="{WORKSHEET_CONTENT}"/></Types>',
            1,
        )

    _write(
        path,
        {
            "xl/workbook.xml": workbook.encode("utf-8"),
            "xl/_rels/workbook.xml.rels": rels.encode("utf-8"),
            "[Content_Types].xml": content_types.encode("utf-8"),
        },
        {part: sheet_xml.encode("utf-8")},
    )
