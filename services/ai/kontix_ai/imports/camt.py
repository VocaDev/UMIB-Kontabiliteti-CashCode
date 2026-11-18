"""camt.053 (ISO 20022 bank statement) to the same rows as `bank.py`.

The XML is read with `defusedxml`, which refuses a DTD and with it entity bombs
("billion laughs") and external entities. One `<Stmt>` per file: a file with
several statements is refused, because one file is one `bank_statements` row.
Pending entries are not special-cased: camt.053 is the booked end-of-day report.
"""

from __future__ import annotations

import re
from datetime import date
from decimal import Decimal
from typing import Any
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError
from defusedxml.ElementTree import fromstring as safe_fromstring

from .bank import DEFAULT_CURRENCY
from .common import (
    ImportRefused,
    ParsedRow,
    ParseResult,
    RowError,
    line_hash,
    money_str,
    parse_date,
    sha256_hex,
)
from .table import check_size

_AMOUNT = re.compile(r"\d+(?:\.\d+)?")


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _children(el: Element, name: str) -> list[Element]:
    return [c for c in el if _local(c.tag) == name]


def _find(el: Element | None, *path: str) -> Element | None:
    for name in path:
        if el is None:
            return None
        found = _children(el, name)
        el = found[0] if found else None
    return el


def _text(el: Element | None, *path: str) -> str | None:
    node = _find(el, *path)
    text = (node.text or "").strip() if node is not None else ""
    return text or None


def _amount(el: Element | None) -> tuple[Decimal, str]:
    """An `<Amt Ccy="EUR">1234.50</Amt>`: camt always uses a dot, so `1.234` is 1.234, not 1234."""
    text = (el.text or "").strip() if el is not None else ""
    if not _AMOUNT.fullmatch(text):
        raise ValueError(f"not an amount: {text!r}")
    value = Decimal(text)
    if value != value.quantize(Decimal("0.01")):
        raise ValueError("more than two decimals")
    return value, (el.get("Ccy") or DEFAULT_CURRENCY).upper()  # type: ignore[union-attr]


def _signed(el: Element, value: Decimal, reverse: bool = False) -> Decimal:
    indicator = _text(el, "CdtDbtInd")
    if indicator not in ("CRDT", "DBIT"):
        raise ValueError(f"CdtDbtInd must be CRDT or DBIT, got {indicator!r}")
    negative = (indicator == "DBIT") != reverse
    return -value if negative else value


def _date(el: Element | None, *path: str) -> date | None:
    text = _text(el, *path, "Dt") or _text(el, *path, "DtTm")
    return parse_date(text[:10]) if text else None


def _balance(stmt: Element, *codes: str) -> Decimal | None:
    for code in codes:
        for bal in _children(stmt, "Bal"):
            if _text(bal, "Tp", "CdOrPrtry", "Cd") == code:
                value, _ = _amount(_find(bal, "Amt"))
                return _signed(bal, value)
    return None


def parse_camt053(data: bytes) -> ParseResult:
    check_size(data)
    try:
        root = safe_fromstring(data, forbid_dtd=True)
    except DefusedXmlException as exc:
        raise ImportRefused("xml_refused", "The XML has a DTD or entities, which are not allowed.") from exc
    except ParseError as exc:
        raise ImportRefused("bad_xml", "The file is not valid XML.") from exc

    if _local(root.tag) != "Document" or "camt.053" not in root.tag:
        raise ImportRefused("not_camt053", "The XML is not a camt.053 bank statement.")
    stmts = [s for group in _children(root, "BkToCstmrStmt") for s in _children(group, "Stmt")]
    if not stmts:
        raise ImportRefused("no_rows", "The camt.053 file has no statement.")
    if len(stmts) > 1:
        raise ImportRefused("multiple_statements", "The file has more than one statement. Upload one statement per file.")
    stmt = stmts[0]

    result = ParseResult(kind="bank_statement", file_sha256=sha256_hex(data))
    entries = _children(stmt, "Ntry")
    if len(entries) > 20_000:
        raise ImportRefused("too_many_rows", "The file has more than 20000 entries.")

    amounts: list[Decimal] = []
    currencies: set[str] = set()
    for row_no, entry in enumerate(entries, start=1):
        try:
            fields = _read_entry(entry)
        except _BadEntry as bad:
            result.errors.append(RowError(row_no, bad.code, bad.message, None, {"entry": str(row_no)}))
            continue
        fields["line_hash"] = line_hash(result.file_sha256, row_no, fields["reference"])
        amounts.append(Decimal(fields["amount"]))
        currencies.add(fields["currency"])
        result.rows.append(ParsedRow(row_no, fields))

    try:
        opening = _balance(stmt, "OPBD", "PRCD")
        closing = _balance(stmt, "CLBD")
    except ValueError as exc:
        raise ImportRefused("bad_balance", f"A balance in the file is not readable: {exc}.") from exc
    if len(currencies) > 1:
        result.errors.append(RowError(0, "mixed_currency", f"One statement must have one currency, found {', '.join(sorted(currencies))}."))
    if opening is not None and closing is not None and not result.errors and opening + sum(amounts, Decimal(0)) != closing:
        result.errors.append(RowError(0, "balance_mismatch", "The opening balance plus the lines does not equal the closing balance."))

    dates = sorted(r.fields["booking_date"] for r in result.rows)
    result.summary = {
        "opening_balance": money_str(opening) if opening is not None else None,
        "closing_balance": money_str(closing) if closing is not None else None,
        "currency": next(iter(currencies), _text(stmt, "Acct", "Ccy") or DEFAULT_CURRENCY) if len(currencies) <= 1 else None,
        "iban": _text(stmt, "Acct", "Id", "IBAN"),
        "from_date": dates[0] if dates else None,
        "to_date": dates[-1] if dates else None,
        "line_count": len(result.rows),
        "order": "oldest_first",
    }
    return result


class _BadEntry(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code, self.message = code, message


def _read_entry(entry: Element) -> dict[str, Any]:
    try:
        value, currency = _amount(_find(entry, "Amt"))
    except ValueError as exc:
        raise _BadEntry("bad_amount", f"Not an amount: {exc}.") from exc
    reversal = (_text(entry, "RvslInd") or "").lower() == "true"  # a reversed booking flips the sign
    try:
        amount = _signed(entry, value, reverse=reversal)
    except ValueError as exc:
        raise _BadEntry("bad_indicator", f"{exc}.") from exc
    if amount == 0:
        raise _BadEntry("zero_amount", "A bank line cannot be 0.")
    try:
        booking = _date(entry, "BookgDt") or _date(entry, "ValDt")
        value_date = _date(entry, "ValDt")
    except ValueError as exc:
        raise _BadEntry("bad_date", f"Not a date: {exc}.") from exc
    if booking is None:
        raise _BadEntry("bad_date", "The entry has no booking date.")

    details = _find(entry, "NtryDtls", "TxDtls")
    party = "Dbtr" if amount > 0 else "Cdtr"  # money in comes from the debtor, money out goes to the creditor
    counterparty = _text(details, "RltdPties", party, "Nm") or _text(details, "RltdPties", party, "Pty", "Nm")
    reference = (
        _text(entry, "AcctSvcrRef")
        or _text(entry, "NtryRef")
        or _text(details, "Refs", "AcctSvcrRef")
        or next((r for r in (_text(details, "Refs", "EndToEndId"),) if r and r != "NOTPROVIDED"), None)
    )
    rmt = _find(details, "RmtInf")
    remittance = [(u.text or "").strip() for u in (_children(rmt, "Ustrd") if rmt is not None else [])]
    description = " ".join(t for t in remittance if t) or _text(entry, "AddtlNtryInf") or _text(details, "AddtlTxInf")
    return {
        "booking_date": booking.isoformat(),
        "value_date": value_date.isoformat() if value_date else None,
        "amount": money_str(amount),
        "currency": currency,
        "counterparty": counterparty,
        "reference": reference,
        "description": description,
        "balance": None,
    }
