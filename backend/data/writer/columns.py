"""Добавление и удаление столбцов в XML листа."""

import re
import zipfile
from pathlib import Path

from data.writer.archive import sheet_parts, write_archive
from data.writer.errors import XlsxWriteError
from data.writer.xml import attr, cell_xml, col_letter, col_number, update_dimension

CELL_RE = re.compile(r'<c\b[^>]*?\br="([A-Z]+)(\d+)"[^>]*?(?:/>|>.*?</c>)', re.S)
MERGE_RE = re.compile(r'<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/>')
COL_RE = re.compile(r"<col\b[^>]*?/>")
DIMENSION_RE = re.compile(r'<dimension ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/>')
ROW_RE = re.compile(r'<row\b[^>]*?\br="(\d+)"[^>]*?(?:/>|>.*?</row>)', re.S)


def delete_columns(path: Path, sheet: str, indexes: list[int]) -> None:
    if not indexes:
        return

    xml, part = _read_sheet(path, sheet)

    for index in sorted(set(indexes), reverse=True):
        xml = _preserve_merged_labels(xml, index)
        xml = _drop_cells(xml, index)
        xml = _drop_merges(xml, index)
        xml = _drop_widths(xml, index)
        xml = _drop_dimension(xml, index)

    write_archive(path, {part: xml.encode("utf-8")}, {})


def add_columns(
    path: Path,
    sheet: str,
    header_row: int,
    names: list[str],
    start_index: int,
) -> None:
    if not names:
        return

    xml, part = _read_sheet(path, sheet)
    style = _header_style(xml, header_row)
    last_index = start_index + len(names) - 1

    cells = "".join(
        cell_xml(start_index + offset, header_row, name, style)
        for offset, name in enumerate(names)
    )

    xml = _append_to_row(xml, header_row, cells, last_index)
    xml = update_dimension(xml, header_row, last_index)

    write_archive(path, {part: xml.encode("utf-8")}, {})


def _read_sheet(path: Path, sheet: str) -> tuple[str, str]:
    with zipfile.ZipFile(path) as archive:
        parts = sheet_parts(archive)
        part = parts.get(sheet)
        if part is None:
            raise XlsxWriteError("Лист не найден")
        return archive.read(part).decode("utf-8"), part


def _row_block(xml: str, row: int) -> str | None:
    match = re.search(rf'<row\b[^>]*?\br="{row}"[^>]*?(?:/>|>.*?</row>)', xml, re.S)
    return match.group(0) if match else None


def _header_style(xml: str, header_row: int) -> str | None:
    block = _row_block(xml, header_row)
    if block is None:
        return None

    styles = [attr(tag, "s") for tag in re.findall(r"<c\b[^>]*", block)]
    known = [style for style in styles if style]
    return known[-1] if known else None


def _append_to_row(xml: str, row: int, cells: str, last_index: int) -> str:
    match = re.search(rf'<row\b[^>]*?\br="{row}"[^>]*?(?:/>|>.*?</row>)', xml, re.S)
    if match is None:
        raise XlsxWriteError("Не найдена строка заголовков")

    block = match.group(0)
    opening = block[:-2] if block.endswith("/>") else block[: -len("</row>")]
    opening = _bump_spans(opening.rstrip("/") if block.endswith("/>") else opening, last_index)
    if block.endswith("/>"):
        opening += ">"

    return xml[: match.start()] + opening + cells + "</row>" + xml[match.end() :]


def _bump_spans(opening: str, last_index: int) -> str:
    def replace(match: re.Match) -> str:
        end = int(match.group(1))
        return f'spans="1:{max(end, last_index + 1)}"'

    return re.sub(r'spans="1:(\d+)"', replace, opening, count=1)


def _preserve_merged_labels(xml: str, index: int) -> str:
    """Переносит текст объединённого заголовка, если удаляется его первая колонка."""
    for merge in list(MERGE_RE.finditer(xml)):
        start_col, start_row, end_col, end_row = merge.groups()
        start = col_number(start_col)
        end = col_number(end_col)
        if start != index or end <= start:
            continue

        source_ref = f"{start_col}{start_row}"
        target_ref = f"{col_letter(start + 1)}{start_row}"
        source_pattern = rf'<c\b[^>]*?\br="{source_ref}"[^>]*?(?:/>|>.*?</c>)'
        target_pattern = rf'<c\b[^>]*?\br="{target_ref}"[^>]*?(?:/>|>.*?</c>)'
        source = re.search(source_pattern, xml, re.S)
        if source is None or not re.search(r"<(?:v|f|is)\b", source.group(0)):
            continue

        # В объединённом диапазоне непервая ячейка обычно пустая, но может
        # иметь собственный стиль. Убираем её, чтобы не оставить два ref.
        xml = re.sub(target_pattern, "", xml, count=1, flags=re.S)
        source = re.search(source_pattern, xml, re.S)
        if source is None:
            continue
        moved = re.sub(
            rf'\br="{source_ref}"',
            f'r="{target_ref}"',
            source.group(0),
            count=1,
        )
        xml = xml[: source.start()] + moved + xml[source.end() :]

    return xml


def _drop_cells(xml: str, index: int) -> str:
    def replace(match: re.Match) -> str:
        letters, row = match.group(1), match.group(2)
        position = col_number(letters)

        if position == index:
            return ""
        if position > index:
            ref = f'r="{col_letter(position - 1)}{row}"'
            return re.sub(r'\br="[A-Z]+\d+"', ref, match.group(0), count=1)
        return match.group(0)

    return CELL_RE.sub(replace, xml)


def _drop_merges(xml: str, index: int) -> str:
    def replace(match: re.Match) -> str:
        start_col, start_row, end_col, end_row = match.groups()
        start = col_number(start_col)
        end = col_number(end_col)

        if end < index:
            return match.group(0)
        if start > index:
            return (
                f'<mergeCell ref="{col_letter(start - 1)}{start_row}:'
                f'{col_letter(end - 1)}{end_row}"/>'
            )
        if start == end:
            return ""
        new_end = end - 1
        if start == new_end and start_row == end_row:
            return ""
        return f'<mergeCell ref="{start_col}{start_row}:{col_letter(new_end)}{end_row}"/>'

    return MERGE_RE.sub(replace, xml)


def _drop_widths(xml: str, index: int) -> str:
    def replace(match: re.Match) -> str:
        tag = match.group(0)
        start = int(attr(tag, "min") or 1)
        end = int(attr(tag, "max") or start)

        if end - 1 < index:
            return tag
        if start - 1 > index:
            return _resize(tag, start - 1, end - 1)
        if start == end:
            return ""
        return _resize(tag, start, end - 1)

    return COL_RE.sub(replace, xml)


def _resize(tag: str, start: int, end: int) -> str:
    tag = re.sub(r'\bmin="\d+"', f'min="{start}"', tag, count=1)
    return re.sub(r'\bmax="\d+"', f'max="{end}"', tag, count=1)


def _drop_dimension(xml: str, index: int) -> str:
    def replace(match: re.Match) -> str:
        start_col, start_row, end_col, end_row = match.groups()
        end = col_number(end_col)
        new_end = end - 1 if end >= index else end
        new_end = max(new_end, 0)
        return f'<dimension ref="{start_col}{start_row}:{col_letter(new_end)}{end_row}"/>'

    return DIMENSION_RE.sub(replace, xml, count=1)
