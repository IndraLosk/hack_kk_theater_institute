import re
from datetime import date, time

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services import cache, storage, xlsx_writer
from app.services.xlsx_parser import XlsxParseError, parse_xlsx

router = APIRouter(tags=["rows"])

DATE_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
DATE_RU = re.compile(r"^(\d{1,2})\.(\d{1,2})\.(\d{4})$")
TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})$")


class RowValue(BaseModel):
    name: str
    value: str = ""


class RowPayload(BaseModel):
    file: str
    sheet: str
    new: bool = False
    columns: list[RowValue] = Field(default_factory=list)


def _coerce(raw: str):
    text = (raw or "").strip()
    if not text:
        return None

    match = DATE_ISO.match(text)
    if match:
        try:
            return date(*(int(part) for part in match.groups()))
        except ValueError:
            return text

    match = DATE_RU.match(text)
    if match:
        day, month, year = (int(part) for part in match.groups())
        try:
            return date(year, month, day)
        except ValueError:
            return text

    match = TIME_RE.match(text)
    if match:
        hours, minutes = (int(part) for part in match.groups())
        if 0 <= hours < 24 and 0 <= minutes < 60:
            return time(hours, minutes)
        return text

    number = text.replace(" ", "").replace("\u00a0", "").replace(",", ".")

    try:
        return int(number)
    except ValueError:
        pass

    try:
        return float(number)
    except ValueError:
        return text


@router.post("/api/rows")
def add_row(payload: RowPayload) -> dict:
    path = storage.path_for(payload.file)
    if path is None:
        raise HTTPException(status_code=404, detail="Файл не найден")

    title = payload.sheet.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Укажите название листа")

    try:
        parsed = cache.get(path.name, path.stat().st_mtime, lambda: parse_xlsx(path.read_bytes()))
    except XlsxParseError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    try:
        if payload.new:
            if any(sheet["name"] == title for sheet in parsed["sheets"]):
                raise HTTPException(status_code=409, detail="Лист с таким названием уже есть")

            cells = [
                (item.name.strip(), _coerce(item.value))
                for item in payload.columns
                if item.name.strip()
            ]
            xlsx_writer.create_sheet(path, title, cells)
        else:
            sheet = next((item for item in parsed["sheets"] if item["name"] == title), None)
            if sheet is None:
                raise HTTPException(status_code=404, detail="Лист не найден")

            known = {column["name"]: column for column in sheet["columns"]}
            values: dict[int, object] = {}

            for item in payload.columns:
                column = known.get(item.name)
                if column is None:
                    continue
                value = _coerce(item.value)
                if value is not None:
                    values[column["index"]] = value

            if not values:
                raise HTTPException(status_code=422, detail="Заполните хотя бы одно поле")

            xlsx_writer.append_row(path, title, values)
    except xlsx_writer.XlsxWriteError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    cache.drop(path.name)
    return {"status": "ok", "file": path.name, "sheet": title}
