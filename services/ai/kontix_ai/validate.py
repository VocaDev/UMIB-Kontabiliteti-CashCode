"""Checks on an extraction, done by our code after the model answers.

Every problem becomes a `ValidationWarning` on the result. Nothing is corrected here:
a wrong total stays wrong and is reported, so a human sees it.
"""

from __future__ import annotations

import re
from datetime import date
from decimal import Decimal, InvalidOperation

from pydantic import BaseModel

from .config import Settings
from .schema import Extraction

MONEY_RE = re.compile(r"^-?\d+\.\d{2}$")
QUANTITY_RE = re.compile(r"^-?\d+(\.\d{1,3})?$")
RATE_RE = re.compile(r"^\d+(\.\d{1,2})?$")
NUI_RE = re.compile(r"^\d{9}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CURRENCY_RE = re.compile(r"^[A-Z]{3}$")


class ValidationWarning(BaseModel):
    code: str
    field: str
    message: str


def parse_money(value: str | None) -> Decimal | None:
    """Return the Decimal for a well-formed money string, else None."""
    if value is None or not MONEY_RE.match(value):
        return None
    return Decimal(value)


def _parse(value: str | None, pattern: re.Pattern[str]) -> Decimal | None:
    if value is None or not pattern.match(value):
        return None
    try:
        return Decimal(value)
    except InvalidOperation:
        return None


def validate_extraction(extraction: Extraction, settings: Settings) -> list[ValidationWarning]:
    warnings: list[ValidationWarning] = []
    tol = settings.money_tolerance

    def warn(code: str, field: str, message: str) -> None:
        warnings.append(ValidationWarning(code=code, field=field, message=message))

    # --- identity fields -------------------------------------------------
    if extraction.supplier_nui is None:
        warn("nui_missing", "supplier_nui", "No NUI was read from the document.")
    elif not NUI_RE.match(extraction.supplier_nui):
        warn("nui_format", "supplier_nui", f"NUI must be exactly 9 digits, got {extraction.supplier_nui!r}.")

    if extraction.date is None:
        warn("date_missing", "date", "No date was read from the document.")
    else:
        try:
            if not DATE_RE.match(extraction.date):
                raise ValueError
            date.fromisoformat(extraction.date)
        except ValueError:
            warn("date_invalid", "date", f"Not a real date in YYYY-MM-DD form: {extraction.date!r}.")

    if extraction.currency is None:
        warn("currency_missing", "currency", "No currency was read from the document.")
    elif not CURRENCY_RE.match(extraction.currency):
        warn("currency_format", "currency", f"Currency must be a 3-letter ISO code, got {extraction.currency!r}.")

    if extraction.document_number is None:
        warn("number_missing", "document_number", "No document number was read.")

    # --- formats ---------------------------------------------------------
    def money(value: str | None, field: str) -> Decimal | None:
        if value is None:
            return None
        parsed = parse_money(value)
        if parsed is None:
            warn("money_format", field, f"Amount must look like '1234.50', got {value!r}.")
        return parsed

    def rate(value: str | None, field: str) -> Decimal | None:
        if value is None:
            return None
        parsed = _parse(value, RATE_RE)
        if parsed is None:
            warn("vat_rate_format", field, f"VAT rate must be a percent like '18', got {value!r}.")
        elif parsed not in settings.vat_rates:
            allowed = ", ".join(str(r) for r in sorted(settings.vat_rates))
            warn("vat_rate_unknown", field, f"VAT rate {value}% is not one of the configured rates ({allowed}).")
        return parsed

    total_net = money(extraction.total_net, "total_net")
    total_vat = money(extraction.total_vat, "total_vat")
    total_gross = money(extraction.total_gross, "total_gross")
    if extraction.total_gross is None:
        warn("total_missing", "total_gross", "No total to pay was read.")

    # --- lines -----------------------------------------------------------
    line_net: list[Decimal | None] = []
    line_vat: list[Decimal | None] = []
    line_gross: list[Decimal | None] = []
    for i, line in enumerate(extraction.line_items):
        f = f"line_items[{i}]"
        qty = None
        if line.quantity is not None:
            qty = _parse(line.quantity, QUANTITY_RE)
            if qty is None:
                warn("quantity_format", f + ".quantity", f"Quantity must look like '2' or '2.5', got {line.quantity!r}.")
        price = money(line.unit_price, f + ".unit_price")
        net = money(line.net, f + ".net")
        vat = money(line.vat_amount, f + ".vat_amount")
        gross = money(line.gross, f + ".gross")
        r = rate(line.vat_rate, f + ".vat_rate")
        line_net.append(net)
        line_vat.append(vat)
        line_gross.append(gross)

        if qty is not None and price is not None and (net is not None or gross is not None):
            product = qty * price
            # The unit price is net on invoices and VAT-inclusive on receipts.
            if not any(v is not None and abs(product - v) <= tol for v in (net, gross)):
                warn("line_arithmetic", f, f"Quantity x unit price ({product}) does not match the line amount.")
        if net is not None and vat is not None and gross is not None and abs(net + vat - gross) > tol:
            warn("line_arithmetic", f, f"Net {net} + VAT {vat} is not the line total {gross}.")
        if net is not None and vat is not None and r is not None and abs(net * r / 100 - vat) > tol:
            warn("line_vat_mismatch", f, f"VAT {vat} is not {r}% of {net}.")

    def check_sum(values: list[Decimal | None], total: Decimal | None, field: str) -> None:
        if total is None or not values or any(v is None for v in values):
            return
        s = sum(values, Decimal("0"))
        if abs(s - total) > tol:
            warn("line_sum_mismatch", field, f"Lines add up to {s}, but {field} is {total}.")

    if extraction.line_items:
        check_sum(line_net, total_net, "total_net")
        check_sum(line_vat, total_vat, "total_vat")
        check_sum(line_gross, total_gross, "total_gross")

    # --- VAT summary -----------------------------------------------------
    rate_net: list[Decimal | None] = []
    rate_vat: list[Decimal | None] = []
    rate_gross: list[Decimal | None] = []
    seen_rates: set[Decimal] = set()
    for i, rt in enumerate(extraction.totals_by_rate):
        f = f"totals_by_rate[{i}]"
        r = rate(rt.vat_rate, f + ".vat_rate")
        net = money(rt.net, f + ".net")
        vat = money(rt.vat, f + ".vat")
        gross = money(rt.gross, f + ".gross")
        rate_net.append(net)
        rate_vat.append(vat)
        rate_gross.append(gross)
        if r is not None:
            if r in seen_rates:
                warn("rate_duplicate", f, f"VAT rate {r}% appears twice in the summary.")
            seen_rates.add(r)
        if net is not None and vat is not None and gross is not None and abs(net + vat - gross) > tol:
            warn("rate_arithmetic", f, f"Net {net} + VAT {vat} is not {gross}.")
        if net is not None and vat is not None and r is not None:
            # VAT rounded per line can drift by up to a cent per line.
            lines_at_rate = sum(
                1 for li in extraction.line_items if _parse(li.vat_rate, RATE_RE) == r
            )
            allowed = tol * max(1, lines_at_rate)
            if abs(net * r / 100 - vat) > allowed:
                warn("rate_vat_mismatch", f, f"VAT {vat} is not {r}% of {net}.")

    if extraction.totals_by_rate:
        for values, total, field in (
            (rate_net, total_net, "total_net"),
            (rate_vat, total_vat, "total_vat"),
            (rate_gross, total_gross, "total_gross"),
        ):
            if total is None or any(v is None for v in values):
                continue
            s = sum(values, Decimal("0"))  # type: ignore[arg-type]
            if abs(s - total) > tol:
                warn("rate_sum_mismatch", field, f"VAT summary adds up to {s}, but {field} is {total}.")

    if total_net is not None and total_vat is not None and total_gross is not None:
        if abs(total_net + total_vat - total_gross) > tol:
            warn("total_arithmetic", "total_gross", f"Net {total_net} + VAT {total_vat} is not {total_gross}.")

    # --- confidence ------------------------------------------------------
    for name, value in extraction.confidence.model_dump().items():
        if not 0 <= value <= 1:
            warn("confidence_range", f"confidence.{name}", f"Confidence must be between 0 and 1, got {value}.")

    return warnings
