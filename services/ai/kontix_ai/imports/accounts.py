"""The chart of accounts and the opening balances, from a CSV or an .xlsx.

Chart of accounts (`import_excel`, kind `chart_of_accounts`), columns like
`data/seed/chart-of-accounts.csv`. Each good row's `fields`:

    code      "1200"           name_sq   text      name_en   text
    type      asset | liability | equity | revenue | expense
    parent    "1000" or None   (a code; the app checks it exists)

A file with one generic name column (`name`, `emri`) fills both names. If only one
language is given, the other copies it, so `accounts` never gets an empty name.
Existing codes are skipped later by `confirm_import`, never renamed (plan, section 2).

Opening balances (kind `opening_balances`), columns `code, debit, credit, partner_nui`:

    code "2610"   debit "1000.00"   credit "0.00"   partner_nui "811111111" or None

`summary` has `total_debit`, `total_credit` and `balanced`: an unbalanced file is
still shown, and the draft that comes out of it carries the reason (plan, section 2).
"""

from __future__ import annotations

import re
from decimal import Decimal
from typing import Any

from .common import ParsedRow, ParseResult, RowError, money_str, normalise, parse_money, sha256_hex
from .table import read_table

CODE = re.compile(r"\d+(?:\.\d+)*")
NUI = re.compile(r"\d{9}")
MAX_CODE_LEN = 12
MAX_NAME_LEN = 200

CHART_COLUMNS: dict[str, set[str]] = {
    "code": {"code", "kodi", "accountcode", "kodiillogarise", "llogaria", "account"},
    "name_sq": {"namesq", "emrisq", "emertimisq", "pershkrimisq"},
    "name_en": {"nameen", "emrien", "emertimien", "pershkrimien"},
    "name": {"name", "accountname", "emri", "emertimi", "pershkrimi"},
    "type": {"type", "lloji", "tipi", "kategoria", "class"},
    "parent": {"parent", "parentcode", "parentaccount", "prindi", "kodiiprindit", "llogariaprind"},
}
OPENING_COLUMNS: dict[str, set[str]] = {
    "code": CHART_COLUMNS["code"],
    "debit": {"debit", "debi", "shumadebi"},
    "credit": {"credit", "kredi", "shumakredi"},
    "partner_nui": {"partnernui", "nui", "nuiipartnerit", "partnernuinumber"},
}

_TYPES = {
    "asset": {"asset", "assets", "aktiv", "aktivet", "aktive"},
    "liability": {"liability", "liabilities", "detyrim", "detyrime", "detyrimet", "pasiv", "pasivet"},
    "equity": {"equity", "kapital", "kapitali"},
    "revenue": {"revenue", "revenues", "income", "eardhura", "teardhura", "teardhurat", "ardhura"},
    "expense": {"expense", "expenses", "shpenzim", "shpenzime", "shpenzimet", "kosto"},
}
_TYPE_BY_NAME = {name: kind for kind, names in _TYPES.items() for name in names}


class _BadRow(Exception):
    def __init__(self, code: str, message: str, field: str | None) -> None:
        super().__init__(message)
        self.code, self.message, self.field = code, message, field


def _cell(cells: list[str], mapping: dict[str, int], name: str) -> str:
    index = mapping.get(name)
    return cells[index].strip() if index is not None and index < len(cells) else ""


def _read(data: bytes, kind: str, columns: dict[str, set[str]], accept: Any, what: str, read_row: Any, key: Any, key_label: str) -> ParseResult:
    table, header_at, mapping = read_table(data, columns, accept, what)
    result = ParseResult(kind=kind, file_sha256=sha256_hex(data))
    seen: set[Any] = set()
    for row_no, cells in table[header_at + 1 :]:
        try:
            fields = read_row(lambda name: _cell(cells, mapping, name), mapping)
            identity = key(fields)
            if identity in seen:
                raise _BadRow("duplicate_row", f"The same {key_label} appears twice.", "code")
            seen.add(identity)
        except _BadRow as bad:
            raw = {name: _cell(cells, mapping, name) for name in mapping}
            result.errors.append(RowError(row_no, bad.code, bad.message, bad.field, raw))
            continue
        result.rows.append(ParsedRow(row_no, fields))
    return result


def _code(get: Any) -> str:
    code = get("code")
    if not code:
        raise _BadRow("missing_code", "The account code is empty.", "code")
    if not CODE.fullmatch(code) or len(code) > MAX_CODE_LEN:
        raise _BadRow("bad_account_code", f"Not an account code (digits only): {code!r}.", "code")
    return code


def _chart_row(get: Any, mapping: dict[str, int]) -> dict[str, Any]:
    code = _code(get)
    generic = get("name")
    name_sq = get("name_sq") or generic or get("name_en")
    name_en = get("name_en") or generic or get("name_sq")
    if not name_sq:
        raise _BadRow("missing_name", "The account has no name.", "name")
    if max(len(name_sq), len(name_en)) > MAX_NAME_LEN:
        raise _BadRow("name_too_long", f"A name is longer than {MAX_NAME_LEN} characters.", "name")
    kind = _TYPE_BY_NAME.get(normalise(get("type")))
    if kind is None:
        raise _BadRow("bad_type", f"Unknown type {get('type')!r}. Use asset, liability, equity, revenue or expense.", "type")
    parent = get("parent") or None
    if parent is not None:
        if not CODE.fullmatch(parent) or len(parent) > MAX_CODE_LEN:
            raise _BadRow("bad_parent", f"Not an account code: {parent!r}.", "parent")
        if parent == code:
            raise _BadRow("bad_parent", "An account cannot be its own parent.", "parent")
    return {"code": code, "name_sq": name_sq, "name_en": name_en, "type": kind, "parent": parent}


def parse_chart_of_accounts(data: bytes) -> ParseResult:
    def accept(mapping: dict[str, int]) -> bool:
        return "code" in mapping and "type" in mapping and bool({"name", "name_sq", "name_en"} & mapping.keys())

    return _read(data, "chart_of_accounts", CHART_COLUMNS, accept, "chart of accounts file", _chart_row, lambda f: f["code"], "account code")


def _amount_cell(get: Any, name: str) -> Decimal:
    text = get(name)
    if not text:
        return Decimal(0)
    try:
        value = parse_money(text)
    except ValueError as exc:
        raise _BadRow("bad_amount", f"Not an amount in {name}: {exc}.", name) from exc
    if value < 0:
        raise _BadRow("negative_amount", f"{name} cannot be negative.", name)
    return value


def _opening_row(get: Any, mapping: dict[str, int]) -> dict[str, Any]:
    code = _code(get)
    debit, credit = _amount_cell(get, "debit"), _amount_cell(get, "credit")
    if debit and credit:
        raise _BadRow("both_in_out", "A row has either a debit or a credit, not both.", "debit")
    if not debit and not credit:
        raise _BadRow("zero_amount", "The row has no debit and no credit.", "debit")
    nui = get("partner_nui") or None
    if nui is not None and not NUI.fullmatch(nui):
        raise _BadRow("bad_nui", f"A NUI has exactly 9 digits, got {nui!r}.", "partner_nui")
    return {"code": code, "debit": money_str(debit), "credit": money_str(credit), "partner_nui": nui}


def parse_opening_balances(data: bytes) -> ParseResult:
    def accept(mapping: dict[str, int]) -> bool:
        return {"code", "debit", "credit"} <= mapping.keys()

    result = _read(data, "opening_balances", OPENING_COLUMNS, accept, "opening balances file", _opening_row, lambda f: (f["code"], f["partner_nui"]), "account and partner")
    debit = sum((Decimal(r.fields["debit"]) for r in result.rows), Decimal(0))
    credit = sum((Decimal(r.fields["credit"]) for r in result.rows), Decimal(0))
    result.summary = {
        "total_debit": money_str(debit),
        "total_credit": money_str(credit),
        "balanced": debit == credit,
        "line_count": len(result.rows),
    }
    return result
