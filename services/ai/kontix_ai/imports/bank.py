"""Bank statements: a CSV or .xlsx table, or a camt.053 XML (see camt.py).

Each good row becomes a `ParsedRow` whose `fields` match `bank_lines` (#122):

    booking_date  "2026-11-02"       value_date   "2026-11-03" or None
    amount        "-12.30" (plus = money in, minus = money out, never 0)
    currency      "EUR"              counterparty text or None
    reference     text or None       description  text or None
    balance       "1234.50" or None  (the balance after the line, when the file has one)
    line_hash     sha256 hex         (see common.line_hash)

`summary` is for `bank_statements`: `opening_balance`, `closing_balance` (strings or
None when the file doesn't say), `currency`, `iban`, `from_date`, `to_date`,
`line_count`, `order` (`oldest_first` or `newest_first`).

The header names below are our best list of what ProCredit, TEB, BKT and Raiffeisen
Kosovo call their columns, in Albanian and English. Once the sample files of #126
are in, add the real names to `COLUMNS`; nothing else has to change.
"""

from __future__ import annotations

import re
from decimal import Decimal
from typing import Any

from .common import (
    ImportRefused,
    ParsedRow,
    ParseResult,
    RowError,
    line_hash,
    money_str,
    parse_date,
    parse_money,
    sha256_hex,
)
from .table import Table, kind_of, read_table

# Normalised header names (lower case, no accents, letters and digits only).
COLUMNS: dict[str, set[str]] = {
    "booking_date": {"date", "data", "bookingdate", "transactiondate", "postingdate", "dataetransaksionit", "dataeregjistrimit", "dataeveprimit", "datatransaksionit", "datumi"},
    "value_date": {"valuedate", "dataevalutes", "datavalutes", "valutadate"},
    "description": {"description", "text", "details", "narrative", "purpose", "pershkrimi", "pershkrim", "pershkrimiitransaksionit", "qellimiipageses", "arsyeja", "remittanceinformation"},
    "counterparty": {"counterparty", "beneficiary", "payee", "payer", "name", "emri", "perfituesi", "emriperfituesit", "paguesi", "partner", "emriipartnerit"},
    "reference": {"reference", "ref", "referenca", "referencenumber", "nrireferences", "numrireferences", "transactionid", "idetransaksionit", "bankreference"},
    "amount": {"amount", "shuma", "vlera", "iznosi"},
    "debit": {"debit", "debi", "debitamount", "paidout", "withdrawal", "withdrawals", "dalje", "shumadebi"},
    "credit": {"credit", "kredi", "creditamount", "paidin", "deposit", "deposits", "hyrje", "shumakredi"},
    "balance": {"balance", "balanceafter", "runningbalance", "bilanci", "gjendja", "gjendjapas", "saldo"},
    "currency": {"currency", "ccy", "monedha", "mon"},
}
DEFAULT_CURRENCY = "EUR"
_CURRENCY = re.compile(r"[A-Z]{3}")


def _has_columns(mapping: dict[str, int]) -> bool:
    return "booking_date" in mapping and ("amount" in mapping or ("debit" in mapping and "credit" in mapping))


def parse_bank_statement(data: bytes) -> ParseResult:
    """Read a bank statement: camt.053 XML, .xlsx or CSV, told apart by the file's bytes."""
    if kind_of(data) == "xml":
        from .camt import parse_camt053

        return parse_camt053(data)
    return _parse_table(data)


def _cell(cells: list[str], mapping: dict[str, int], name: str) -> str:
    index = mapping.get(name)
    return cells[index].strip() if index is not None and index < len(cells) else ""


def _parse_table(data: bytes) -> ParseResult:
    table, header_at, mapping = read_table(data, COLUMNS, _has_columns, "bank statement")
    result = ParseResult(kind="bank_statement", file_sha256=sha256_hex(data))
    parsed: list[tuple[int, dict[str, Any], Decimal, Decimal | None]] = []

    for row_no, cells in table[header_at + 1 :]:
        try:
            fields, amount, balance = _read_row(cells, mapping)
        except _BadRow as bad:
            raw = {name: _cell(cells, mapping, name) for name in mapping}
            result.errors.append(RowError(row_no, bad.code, bad.message, bad.field, raw))
            continue
        parsed.append((row_no, fields, amount, balance))

    order = _check_balances(parsed, result)
    for row_no, fields, _, _ in parsed:
        fields["line_hash"] = line_hash(result.file_sha256, row_no, fields["reference"])
        result.rows.append(ParsedRow(row_no, fields))
    result.rows.sort(key=lambda r: r.row_no)
    _finish_statement(result, parsed, order)
    return result


class _BadRow(Exception):
    def __init__(self, code: str, message: str, field: str | None) -> None:
        super().__init__(message)
        self.code, self.message, self.field = code, message, field


def _read_row(cells: list[str], mapping: dict[str, int]) -> tuple[dict[str, Any], Decimal, Decimal | None]:
    """One row: (fields, amount, balance). Raises _BadRow."""

    def get(name: str) -> str:
        return _cell(cells, mapping, name)

    try:
        booking = parse_date(get("booking_date"))
    except ValueError:
        raise _BadRow("bad_date", f"Not a date: {get('booking_date')!r}.", "booking_date")
    value_date = None
    if get("value_date"):
        try:
            value_date = parse_date(get("value_date")).isoformat()
        except ValueError:
            raise _BadRow("bad_date", f"Not a date: {get('value_date')!r}.", "value_date")

    try:
        if "amount" in mapping:
            if not get("amount"):
                raise _BadRow("missing_amount", "The amount is empty.", "amount")
            amount = parse_money(get("amount"))
        else:
            debit = parse_money(get("debit")) if get("debit") else Decimal(0)
            credit = parse_money(get("credit")) if get("credit") else Decimal(0)
            if debit and credit:
                raise _BadRow("both_in_out", "The row has both a debit and a credit.", "debit")
            if not debit and not credit:
                raise _BadRow("missing_amount", "The row has no debit and no credit.", "debit")
            amount = credit - abs(debit)  # banks print debits as positive or negative numbers
    except ValueError as exc:
        raise _BadRow("bad_amount", f"Not an amount: {exc}.", "amount" if "amount" in mapping else "debit")
    if amount == 0:
        raise _BadRow("zero_amount", "A bank line cannot be 0.", "amount")

    balance = None
    if get("balance"):
        try:
            balance = parse_money(get("balance"))
        except ValueError:
            raise _BadRow("bad_balance", f"Not a balance: {get('balance')!r}.", "balance")

    currency = (get("currency") or DEFAULT_CURRENCY).upper()
    if not _CURRENCY.fullmatch(currency):
        raise _BadRow("bad_currency", f"Not a currency code: {currency!r}.", "currency")

    fields = {
        "booking_date": booking.isoformat(),
        "value_date": value_date,
        "amount": money_str(amount),
        "currency": currency,
        "counterparty": get("counterparty") or None,
        "reference": get("reference") or None,
        "description": get("description") or None,
        "balance": money_str(balance) if balance is not None else None,
    }
    return fields, amount, balance


def _check_balances(parsed: list[tuple[int, dict[str, Any], Decimal, Decimal | None]], result: ParseResult) -> str:
    """When every line has the balance after it, the running balance must add up.

    Statements come oldest first or newest first; the direction that adds up wins.
    If neither does, each line that breaks the chain (read oldest first) becomes an
    error. Returns `oldest_first` or `newest_first`.
    """
    if len(parsed) < 2 or any(balance is None for *_, balance in parsed):
        return "oldest_first"
    forward = [parsed[i][3] == parsed[i - 1][3] + parsed[i][2] for i in range(1, len(parsed))]  # type: ignore[operator]
    if all(forward):
        return "oldest_first"
    if all(parsed[i][3] + parsed[i - 1][2] == parsed[i - 1][3] for i in range(1, len(parsed))):  # type: ignore[operator]
        return "newest_first"
    for i in range(len(parsed) - 1, 0, -1):
        if not forward[i - 1]:
            row_no, fields, _, _ = parsed.pop(i)
            result.errors.append(
                RowError(row_no, "balance_mismatch", "The balance after this line does not equal the previous balance plus the amount.", "balance", {k: str(v or "") for k, v in fields.items()})
            )
    return "oldest_first"


def _finish_statement(result: ParseResult, parsed: list[tuple[int, dict[str, Any], Decimal, Decimal | None]], order: str) -> None:
    currencies = {fields["currency"] for _, fields, _, _ in parsed}
    if len(currencies) > 1:
        result.errors.append(RowError(0, "mixed_currency", f"One statement must have one currency, found {', '.join(sorted(currencies))}."))
    if not parsed and not result.errors:
        raise ImportRefused("no_rows", "The file has a header but no lines.")
    opening = closing = None
    if parsed and all(balance is not None for *_, balance in parsed):
        first, last = (parsed[0], parsed[-1]) if order == "oldest_first" else (parsed[-1], parsed[0])
        opening = money_str(first[3] - first[2])  # type: ignore[operator]
        closing = money_str(last[3])  # type: ignore[arg-type]
    dates = sorted(fields["booking_date"] for _, fields, _, _ in parsed)
    result.summary = {
        "opening_balance": opening,
        "closing_balance": closing,
        "currency": next(iter(currencies), DEFAULT_CURRENCY) if len(currencies) <= 1 else None,
        "iban": None,
        "from_date": dates[0] if dates else None,
        "to_date": dates[-1] if dates else None,
        "line_count": len(parsed),
        "order": order,
    }
