"""The extraction schema: the only shape the model may answer in.

`Extraction` is sent to the model as a structured-output JSON schema, and it is
also the format of the test set answers (`testset/NNN.json`).

Design rules:
- Money, quantities and VAT rates are strings ("1234.50"), never JSON numbers,
  so no amount ever passes through a float. Our code turns them into Decimal.
- The schema only has fields the model reads off the page. There is no field
  for an account, a VAT code, an approval or a safe/decide group: our code
  decides those later, so text inside a document cannot set them (OWASP LLM01).
- Every object forbids extra keys, and strict mode rejects a number where a
  string is expected.
- Semantic checks (9-digit NUI, real date, sums) are NOT in the schema; they run
  in `validate.py` and become warnings, so a bad value is reported, not hidden.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

DocumentKind = Literal["invoice", "receipt", "z_report"]
PaymentMethod = Literal["cash", "card"]

_STRICT = ConfigDict(extra="forbid", strict=True)

_MONEY = "Amount as printed, written with a dot and exactly two decimals, no thousands separator, no currency sign, e.g. '1234.50'. null if not printed."


class LineItem(BaseModel):
    model_config = _STRICT

    description: str = Field(description="The line text as printed.")
    quantity: str | None = Field(description="Quantity with a dot decimal, e.g. '2' or '2.5'. null if not printed.")
    unit_price: str | None = Field(description="Unit price as printed. " + _MONEY)
    net: str | None = Field(description="Line amount without VAT. " + _MONEY)
    vat_rate: str | None = Field(description="VAT rate in percent without the % sign, e.g. '18', '8' or '0'. null if not shown.")
    vat_amount: str | None = Field(description="VAT of this line. " + _MONEY)
    gross: str | None = Field(description="Line amount with VAT. " + _MONEY)


class RateTotal(BaseModel):
    model_config = _STRICT

    vat_rate: str = Field(description="VAT rate in percent without the % sign, e.g. '18'.")
    net: str | None = Field(description="Taxable base at this rate. " + _MONEY)
    vat: str | None = Field(description="VAT at this rate. " + _MONEY)
    gross: str | None = Field(description="Total with VAT at this rate. " + _MONEY)


class FieldConfidence(BaseModel):
    """How sure the model is that each value matches the document, from 0 to 1."""

    model_config = _STRICT

    document_kind: float
    supplier_name: float
    supplier_nui: float
    document_number: float
    date: float
    currency: float
    payment_method: float
    line_items: float
    totals_by_rate: float
    total_net: float
    total_vat: float
    total_gross: float


class Extraction(BaseModel):
    model_config = _STRICT

    document_kind: DocumentKind = Field(description="invoice (faturë), receipt (kupon fiskal) or z_report (raporti Z).")
    supplier_name: str | None = Field(description="Name of the business that issued the document (the seller), as printed.")
    supplier_nui: str | None = Field(description="The issuer's NUI (Numri Unik Identifikues / Nr. i biznesit), digits only as printed. Not the VAT number and not the buyer's. null if not shown.")
    document_number: str | None = Field(description="Invoice, receipt or Z report number as printed, without its label.")
    date: str | None = Field(description="Document date as YYYY-MM-DD. Kosovo documents write the day first.")
    currency: str | None = Field(description="ISO 4217 code, e.g. 'EUR' for €.")
    payment_method: PaymentMethod | None = Field(description="cash or card if the document shows it was paid that way; otherwise null (bank transfer is null).")
    line_items: list[LineItem] = Field(description="One entry per printed line. Empty for Z reports.")
    totals_by_rate: list[RateTotal] = Field(description="One entry per VAT rate in the document's VAT summary.")
    total_net: str | None = Field(description="Total without VAT. " + _MONEY)
    total_vat: str | None = Field(description="Total VAT. " + _MONEY)
    total_gross: str | None = Field(description="Total to pay, with VAT. " + _MONEY)
    confidence: FieldConfidence


# Field names that must never appear anywhere in the schema: they would let the
# document (or the model) take a decision that belongs to our code.
FORBIDDEN_DECISION_FIELDS = frozenset(
    {
        "account",
        "account_code",
        "vat_code",
        "grp",
        "group",
        "safe",
        "is_safe",
        "decision",
        "approve",
        "approved",
        "status",
        "post",
        "posted",
        "instructions",
        "notes",
    }
)
