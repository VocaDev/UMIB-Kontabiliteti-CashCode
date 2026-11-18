"""Shared pieces of the import parsers (#123).

The parsers are pure: bytes in, typed records out. No database, no network, no
writes. They only produce a *draft* of what the file contains; confirming it
(`confirm_import`, #122) is a person's decision in the app.

Conventions every parser follows:
- Money is a decimal *string* with two decimals (`"-1234.50"`), never a float.
- Dates are ISO strings (`"2026-11-02"`).
- `row_no` is the row's place in the file: the physical line of a CSV, the row of
  a sheet, the entry number of a camt.053. Row 0 means "the whole file".
- A bad row never stops the file: it becomes a `RowError` with a stable `code`.
- A file that must not be read at all (formulas, an XML entity bomb, a wrong
  header, too big) raises `ImportRefused`.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

MAX_BYTES = 10 * 1024 * 1024  # same limit as the document upload (files.py)
MAX_ROWS = 20_000


class ImportRefused(Exception):
    """The whole file is refused. `code` is stable and safe to show to the user."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class RowError:
    row_no: int  # 0 = the whole file
    code: str
    message: str
    field: str | None = None
    raw: dict[str, str] | None = None  # the cells as read, for the preview


@dataclass(frozen=True)
class ParsedRow:
    row_no: int
    fields: dict[str, Any]  # JSON-ready: strings, ints, None


@dataclass
class ParseResult:
    """What a parser returns. `kind` is `bank_statement`, `chart_of_accounts` or `opening_balances`."""

    kind: str
    file_sha256: str
    rows: list[ParsedRow] = field(default_factory=list)
    errors: list[RowError] = field(default_factory=list)
    summary: dict[str, Any] = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return not self.errors

    def to_import_rows(self) -> list[dict[str, Any]]:
        """The shape of an `import_rows` row: `row_no`, `fields` (jsonb) and `error_code`."""
        out = [{"row_no": r.row_no, "fields": r.fields, "error_code": None} for r in self.rows]
        out += [
            {"row_no": e.row_no, "fields": {"raw": e.raw or {}, "message": e.message, "field": e.field}, "error_code": e.code}
            for e in self.errors
        ]
        return sorted(out, key=lambda r: r["row_no"])


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def line_hash(file_sha256: str, row_no: int, reference: str | None) -> str:
    """Identity of a bank line: the statement, its row number and the bank reference.

    The row number is what keeps two equal 2,00 coffees on one day apart. The same
    file imported twice gives the same hashes, so the second import is skipped.
    """
    return sha256_hex(f"{file_sha256}|{row_no}|{reference or ''}".encode())


def normalise(text: str) -> str:
    """Lower-case, no accents, only letters and digits: `Përshkrimi` -> `pershkrimi`."""
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(c for c in decomposed if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", stripped.lower())


# --- money ---------------------------------------------------------------

_MONEY_CHARS = re.compile(r"[\d.,]+")


def _money_digits(body: str) -> tuple[str, str]:
    """Split `1.234,56`, `1,234.56`, `1234,56`, `1.234` ... into (whole digits, fraction digits)."""
    if not _MONEY_CHARS.fullmatch(body) or not any(c.isdigit() for c in body):
        raise ValueError("not a number")
    dot, comma = body.count("."), body.count(",")
    if dot and comma:
        dec_pos = max(body.rfind("."), body.rfind(","))
        dec_char, thou_char = body[dec_pos], "," if body[dec_pos] == "." else "."
        whole, frac = body[:dec_pos], body[dec_pos + 1 :]
        if dec_char in whole or not re.fullmatch(rf"\d{{1,3}}(?:{re.escape(thou_char)}\d{{3}})+", whole):
            raise ValueError("misplaced separators")
        return whole.replace(thou_char, ""), frac
    sep = "." if dot else "," if comma else ""
    if not sep:
        return body, ""
    if body.count(sep) > 1:  # `1.234.567`: the separator can only be a thousands mark
        if not re.fullmatch(rf"\d{{1,3}}(?:{re.escape(sep)}\d{{3}})+", body):
            raise ValueError("misplaced separators")
        return body.replace(sep, ""), ""
    whole, frac = body.split(sep)
    if len(frac) == 3 and re.fullmatch(r"[1-9]\d{0,2}", whole):  # `1.234` / `1,234` is 1234
        return whole + frac, ""
    if not whole and not frac:
        raise ValueError("not a number")
    return whole or "0", frac


def parse_money(text: str) -> Decimal:
    """Read an amount as people type it in Kosovo: `1.234,56`, `-12,30`, `(12,30)`, `12,30-`, `1 234.50 EUR`.

    Never goes through a float. More than two decimals is an error unless the extra
    digits are zeros. Raises ValueError.
    """
    s = re.sub(r"(?i)eur|€|[\s  '’]", "", text)
    s = s.replace("−", "-")  # unicode minus
    negative = False
    if s.startswith("(") and s.endswith(")"):
        negative, s = True, s[1:-1]
    if s.endswith("-"):
        negative, s = True, s[:-1]
    elif s.endswith("+"):
        s = s[:-1]
    if s.startswith("-"):
        negative, s = True, s[1:]
    elif s.startswith("+"):
        s = s[1:]
    whole, frac = _money_digits(s)
    if len(frac) > 2:
        if frac[2:].strip("0"):
            raise ValueError("more than two decimals")
        frac = frac[:2]
    try:
        value = Decimal(f"{whole}.{frac or '0'}")
    except InvalidOperation as exc:
        raise ValueError("not a number") from exc
    return -value if negative else value


def money_str(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.01')):.2f}"


# --- dates ---------------------------------------------------------------

_TIME_TAIL = r"(?:[ T]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?"
_DATE_PATTERNS = (
    (re.compile(rf"(\d{{4}})-(\d{{1,2}})-(\d{{1,2}}){_TIME_TAIL}"), "ymd"),
    (re.compile(rf"(\d{{1,2}})[./-](\d{{1,2}})[./-](\d{{4}}){_TIME_TAIL}"), "dmy"),
    (re.compile(rf"(\d{{1,2}})[./](\d{{1,2}})[./](\d{{2}}){_TIME_TAIL}"), "dmy2"),
    (re.compile(r"(\d{4})(\d{2})(\d{2})"), "ymd"),
)


def parse_date(text: str) -> date:
    """`2026-11-02`, `02.11.2026`, `2/11/2026`, `02.11.26`, `20261102`, with an optional time. Day first, as in Kosovo. Raises ValueError."""
    s = text.strip()
    for pattern, order in _DATE_PATTERNS:
        m = pattern.fullmatch(s)
        if not m:
            continue
        a, b, c = (int(g) for g in m.groups())
        y, mo, d = (a, b, c) if order == "ymd" else (c, b, a)
        if order == "dmy2":
            y += 2000
        if not 1990 <= y <= 2100:
            raise ValueError("year out of range")
        return date(y, mo, d)  # raises ValueError for 31.02.
    raise ValueError("not a date")
