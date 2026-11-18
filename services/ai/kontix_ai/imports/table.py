"""Read a CSV file into rows of text, and find the header row.

The result is a list of `(row_no, [cell, ...])`. Excel (.xlsx) is not read yet: it
needs openpyxl, a new dependency that waits for the TeamLead's yes (#123).

Refused here (`ImportRefused`): files over the limits, formulas, Excel and XML
files, and text that is not a table at all.
"""

from __future__ import annotations

import csv
import io
import re
from collections.abc import Collection
from typing import Any

from .common import MAX_BYTES, MAX_ROWS, ImportRefused, normalise

Cells = list[str]
Table = list[tuple[int, Cells]]

HEADER_SCAN_ROWS = 25
DELIMITERS = (";", ",", "\t", "|")

# `=SUM(A1)`, `@SUM(A1)`, `+cmd|' /C calc'!A0`, `-HYPERLINK(...)`. A plain "-12,30" or "- note" is fine.
_FORMULA = re.compile(r"[=@]|[+-][A-Za-z]+[(|!]")


def check_size(data: bytes) -> None:
    if not data or not data.strip():
        raise ImportRefused("empty_file", "The file is empty.")
    if len(data) > MAX_BYTES:
        raise ImportRefused("file_too_large", "The file is larger than 10 MB.")


def kind_of(data: bytes) -> str:
    """`xlsx`, `xml`, `xls` or `csv`, read from the file's first bytes, never from its name."""
    if data.startswith(b"PK\x03\x04"):
        return "xlsx"
    if data.startswith(b"\xd0\xcf\x11\xe0"):
        return "xls"
    if data.lstrip(b"\xef\xbb\xbf \t\r\n").startswith(b"<"):
        return "xml"
    return "csv"


def guard_cell(text: str, row_no: int) -> None:
    if _FORMULA.match(text.lstrip(" \t\r\n")):
        raise ImportRefused("formula_refused", f"Row {row_no} has a formula. Paste the values only and upload the file again.")


def decode_text(data: bytes) -> str:
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1250")  # Windows Central European: has ë and ç


def _csv_rows(text: str, delimiter: str) -> Table:
    rows: Table = []
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    previous = 0
    try:
        for cells in reader:
            start, previous = previous + 1, reader.line_num  # line_num counts physical lines, also in quoted cells
            cells = [c.strip() for c in cells]
            if not any(cells):
                continue
            for cell in cells:
                guard_cell(cell, start)
            rows.append((start, cells))
            if len(rows) > MAX_ROWS:
                raise ImportRefused("too_many_rows", f"The file has more than {MAX_ROWS} rows.")
    except csv.Error as exc:
        raise ImportRefused("bad_csv", f"The file is not a readable CSV: {exc}") from exc
    return rows


def find_header(
    table: Table, aliases: dict[str, Collection[str]], accept: Any
) -> tuple[int, dict[str, int]] | None:
    """Look in the first rows for one whose cells name the columns.

    `aliases` maps a field to the normalised header names that mean it (`normalise()`),
    `accept(mapping)` says whether enough fields were found. Returns the position of
    the header in `table` and `{field: column index}`, or None.
    """
    for position, (_, cells) in enumerate(table[:HEADER_SCAN_ROWS]):
        mapping: dict[str, int] = {}
        for column, cell in enumerate(cells):
            name = normalise(cell)
            for field_name, names in aliases.items():
                if field_name not in mapping and name in names:
                    mapping[field_name] = column
        if accept(mapping):
            return position, mapping
    return None


def read_table(
    data: bytes, aliases: dict[str, Collection[str]], accept: Any, what: str
) -> tuple[Table, int, dict[str, int]]:
    """Open a CSV and find its header. Returns the table, the header's position and the column map.

    For CSV the delimiter is not guessed from the first line (a bank's preamble can
    hide it): each of `; , tab |` is tried, the most frequent first, and the first
    that gives a header wins. `what` names the file in the error, e.g. "bank statement".
    """
    check_size(data)
    kind = kind_of(data)
    if kind != "csv":
        raise ImportRefused("unsupported_file", f"A {kind} file is not supported yet for a {what}. Save it as CSV.")
    text = decode_text(data)
    for delimiter in sorted(DELIMITERS, key=lambda d: -text.count(d)):
        if text.count(delimiter) == 0:
            continue
        table = _csv_rows(text, delimiter)
        found = find_header(table, aliases, accept)
        if found:
            return table, found[0], found[1]
    raise ImportRefused("bad_header", f"The {what} has no row with the expected column names.")
