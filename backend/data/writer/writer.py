import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape, unescape

from data.writer.archive import last_row, sheet_parts, write_archive
from data.writer.errors import XlsxWriteError
from data.writer.styles import date_style_indexes
from data.writer.xml import cell_xml, col_letter, insert_row, update_dimension

DOCUMENT_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
WORKSHEET_REL = f"{DOCUMENT_REL_NS}/worksheet"
WORKSHEET_CONTENT = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
BAD_TITLE = re.compile(r"[\\/*?:\[\]]")


def append_row(path: Path, sheet: str, values: dict[int, object]) -> None:
    if not values:
        raise XlsxWriteError("Нечего сохранять")

    with zipfile.ZipFile(path) as archive:
        parts = sheet_parts(archive)
        target = parts.get(sheet)
        if target is None:
            raise XlsxWriteError("Лист не найден")

        xml = archive.read(target).decode("utf-8")
        row, styles = last_row(xml)
        if row == 0:
            raise XlsxWriteError("На листе нет строк")

        date_styles = date_style_indexes(archive)

        row += 1
        cells = "".join(
            cell_xml(index, row, value, styles.get(col_letter(index)), date_styles)
            for index, value in sorted(values.items())
        )
        if not cells:
            raise XlsxWriteError("Нечего сохранять")

        updated = update_dimension(insert_row(xml, row, cells), row, max(values))

    write_archive(path, {target: updated.encode("utf-8")}, {})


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

        existing = [
            unescape(tag_name)
            for tag_name in (
                _sheet_name(tag) for tag in re.findall(r"<sheet\b[^>]*>", workbook)
            )
            if tag_name
        ]
        if title.casefold() in {name.casefold() for name in existing}:
            raise XlsxWriteError("Лист с таким названием уже есть")

        number = 1
        while f"xl/worksheets/sheet{number}.xml" in names:
            number += 1
        part = f"xl/worksheets/sheet{number}.xml"

        sheet_ids = [int(_sheet_id(tag) or 0) for tag in re.findall(r"<sheet\b[^>]*>", workbook)]
        rids = [int(match.group(1)) for match in re.finditer(r'Id="rId(\d+)"', rels)]

        sheet_id = max(sheet_ids + [0]) + 1
        rid = f"rId{max(rids + [0]) + 1}"

        header = "".join(
            cell_xml(position, 1, name, None) for position, (name, _) in enumerate(cells)
        )
        values = "".join(
            cell_xml(position, 2, value, None) for position, (_, value) in enumerate(cells)
        )

        sheet_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData><row r="1">{header}</row><row r="2">{values}</row></sheetData>'
            "</worksheet>"
        )

        workbook = workbook.replace(
            "</sheets>",
            f'<sheet xmlns:r="{DOCUMENT_REL_NS}" '
            f'name="{escape(title, {chr(34): "&quot;"})}" '
            f'sheetId="{sheet_id}" r:id="{rid}"/></sheets>',
            1,
        )
        rels = rels.replace(
            "</Relationships>",
            f'<Relationship Id="{rid}" Type="{WORKSHEET_REL}" '
            f'Target="worksheets/sheet{number}.xml"/></Relationships>',
            1,
        )
        content_types = content_types.replace(
            "</Types>",
            f'<Override PartName="/{part}" ContentType="{WORKSHEET_CONTENT}"/></Types>',
            1,
        )

    write_archive(
        path,
        {
            "xl/workbook.xml": workbook.encode("utf-8"),
            "xl/_rels/workbook.xml.rels": rels.encode("utf-8"),
            "[Content_Types].xml": content_types.encode("utf-8"),
        },
        {part: sheet_xml.encode("utf-8")},
    )


def _sheet_name(tag: str) -> str | None:
    match = re.search(r'\bname="([^"]*)"', tag)
    return unescape(match.group(1)) if match else None


def _sheet_id(tag: str) -> str | None:
    match = re.search(r'\bsheetId="([^"]*)"', tag)
    return match.group(1) if match else None
