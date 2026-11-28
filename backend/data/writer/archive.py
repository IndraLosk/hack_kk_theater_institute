import os
import re
import zipfile
from pathlib import Path
from xml.sax.saxutils import unescape

from openpyxl import load_workbook

from data.writer.errors import XlsxWriteError
from data.writer.xml import attr


def sheet_parts(archive: zipfile.ZipFile) -> dict[str, str]:
    workbook = archive.read("xl/workbook.xml").decode("utf-8")
    rels = archive.read("xl/_rels/workbook.xml.rels").decode("utf-8")

    targets: dict[str, str] = {}
    for tag in re.findall(r"<Relationship\b[^>]*>", rels):
        rid = attr(tag, "Id")
        target = attr(tag, "Target")
        if rid and target:
            targets[rid] = target

    parts: dict[str, str] = {}
    for tag in re.findall(r"<sheet\b[^>]*>", workbook):
        name = attr(tag, "name")
        rid = attr(tag, "r:id")
        if not name or not rid or rid not in targets:
            continue
        target = targets[rid]
        parts[name] = target.lstrip("/") if target.startswith("/") else f"xl/{target}"

    return parts


def last_row(xml: str) -> tuple[int, dict[str, str]]:
    numbers = [int(value) for value in re.findall(r'<row\b[^>]*\br="(\d+)"', xml)]
    if not numbers:
        return 0, {}

    last = max(numbers)
    styles: dict[str, str] = {}
    match = re.search(rf'<row\b[^>]*\br="{last}"[^>]*>(.*?)</row>', xml, re.S)
    if match:
        for cell in re.findall(r"<c\b[^>]*", match.group(1)):
            ref = attr(cell, "r")
            style = attr(cell, "s")
            if ref and style:
                letters = re.match(r"[A-Z]+", ref)
                if letters:
                    styles[letters.group(0)] = style

    return last, styles


def write_archive(
    path: Path,
    replacements: dict[str, bytes],
    additions: dict[str, bytes],
) -> None:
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
