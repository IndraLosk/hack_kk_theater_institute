"""Чтение .xlsx: ячейки, шапка, даты и сборка листов."""

from data.xlsx.parser import XlsxParseError, parse_xlsx

__all__ = ["XlsxParseError", "parse_xlsx"]
