import re
import zipfile

from data.writer.xml import attr


def is_date_format(code: str) -> bool:
    cleaned = re.sub(r'"[^"]*"', "", code or "")
    return bool(re.search(r"[dmyDMY]", cleaned))


def date_style_indexes(archive: zipfile.ZipFile) -> set[int]:
    try:
        xml = archive.read("xl/styles.xml").decode("utf-8")
    except KeyError:
        return set()

    custom: dict[int, str] = {}
    for tag in re.findall(r"<numFmt\b[^>]*>", xml):
        num_fmt_id = attr(tag, "numFmtId")
        if num_fmt_id and num_fmt_id.isdigit():
            custom[int(num_fmt_id)] = attr(tag, "formatCode") or ""

    builtin = set(range(14, 23)) | {45, 46, 47}
    block = re.search(r"<cellXfs\b[^>]*>(.*?)</cellXfs>", xml, re.S)
    if not block:
        return set()

    result: set[int] = set()
    for index, tag in enumerate(re.findall(r"<xf\b[^>]*>", block.group(1))):
        num_fmt = attr(tag, "numFmtId")
        num_fmt_id = int(num_fmt) if num_fmt and num_fmt.isdigit() else 0
        if num_fmt_id in builtin or is_date_format(custom.get(num_fmt_id, "")):
            result.add(index)

    return result
