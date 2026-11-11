"""Compare an extraction with the correct answer, field by field.

- Strings: equal after collapsing whitespace and ignoring case.
- Money, quantities and VAT rates: equal as Decimal ("18" equals "18.00").
  A value that is not a valid number never matches.
- Dates: exact string match (both must be YYYY-MM-DD).
- Line items are compared by position; a missing or extra line counts as wrong.
- The VAT summary is compared by rate, ignoring order.
- Confidence is not scored.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Any

from .schema import Extraction

_WS = re.compile(r"\s+")

TEXT_FIELDS = ("document_kind", "supplier_name", "supplier_nui", "document_number", "currency", "payment_method")
DATE_FIELDS = ("date",)
MONEY_FIELDS = ("total_net", "total_vat", "total_gross")
LINE_TEXT_FIELDS = ("description",)
LINE_NUMBER_FIELDS = ("quantity", "unit_price", "net", "vat_rate", "vat_amount", "gross")
RATE_NUMBER_FIELDS = ("net", "vat", "gross")


def normalize_text(value: str | None) -> str | None:
    if value is None:
        return None
    return _WS.sub(" ", unicodedata.normalize("NFC", value)).strip().casefold()


def _decimal(value: Any) -> Decimal | None:
    # Only strings count: a float or int in the answer is itself a mistake.
    if not isinstance(value, str):
        return None
    try:
        d = Decimal(value)
    except InvalidOperation:
        return None
    return d if d.is_finite() else None


def text_match(expected: str | None, actual: str | None) -> bool:
    return normalize_text(expected) == normalize_text(actual)


def number_match(expected: str | None, actual: str | None) -> bool:
    if expected is None or actual is None:
        return expected is None and actual is None
    e, a = _decimal(expected), _decimal(actual)
    return e is not None and a is not None and e == a


def date_match(expected: str | None, actual: str | None) -> bool:
    return expected == actual


@dataclass
class DocumentScore:
    # field name -> list of booleans (one per comparison)
    fields: dict[str, list[bool]] = field(default_factory=dict)

    def add(self, name: str, ok: bool) -> None:
        self.fields.setdefault(name, []).append(ok)

    @property
    def correct(self) -> int:
        return sum(sum(v) for v in self.fields.values())

    @property
    def total(self) -> int:
        return sum(len(v) for v in self.fields.values())

    @property
    def perfect(self) -> bool:
        return self.correct == self.total


def score_document(expected: Extraction, actual: Extraction | None) -> DocumentScore:
    """Score one document. A missing extraction gets every field wrong."""
    score = DocumentScore()
    exp = expected.model_dump()
    act = actual.model_dump() if actual is not None else None

    for name in TEXT_FIELDS:
        score.add(name, act is not None and text_match(exp[name], act[name]))
    for name in DATE_FIELDS:
        score.add(name, act is not None and date_match(exp[name], act[name]))
    for name in MONEY_FIELDS:
        score.add(name, act is not None and number_match(exp[name], act[name]))

    exp_lines = exp["line_items"]
    act_lines = act["line_items"] if act is not None else []
    score.add("line_items.count", len(exp_lines) == len(act_lines))
    for i in range(max(len(exp_lines), len(act_lines))):
        e = exp_lines[i] if i < len(exp_lines) else None
        a = act_lines[i] if i < len(act_lines) else None
        for name in LINE_TEXT_FIELDS:
            ok = e is not None and a is not None and text_match(e[name], a[name])
            score.add(f"line_items.{name}", ok)
        for name in LINE_NUMBER_FIELDS:
            ok = e is not None and a is not None and number_match(e[name], a[name])
            score.add(f"line_items.{name}", ok)

    def by_rate(rows: list[dict[str, Any]]) -> dict[Decimal | str, dict[str, Any]]:
        out: dict[Decimal | str, dict[str, Any]] = {}
        for row in rows:
            key = _decimal(row["vat_rate"])
            out[key if key is not None else f"invalid:{row['vat_rate']}"] = row
        return out

    exp_rates = by_rate(exp["totals_by_rate"])
    act_rates = by_rate(act["totals_by_rate"]) if act is not None else {}
    score.add("totals_by_rate.rates", set(exp_rates) == set(act_rates))
    for key in set(exp_rates) | set(act_rates):
        e, a = exp_rates.get(key), act_rates.get(key)
        for name in RATE_NUMBER_FIELDS:
            ok = e is not None and a is not None and number_match(e[name], a[name])
            score.add(f"totals_by_rate.{name}", ok)

    return score


def summarize(scores: list[DocumentScore]) -> dict[str, Any]:
    """Per-field accuracy over all documents, plus the overall accuracy."""
    per_field: dict[str, list[int]] = {}
    for s in scores:
        for name, oks in s.fields.items():
            bucket = per_field.setdefault(name, [0, 0])
            bucket[0] += sum(oks)
            bucket[1] += len(oks)
    correct = sum(c for c, _ in per_field.values())
    total = sum(t for _, t in per_field.values())
    return {
        "documents": len(scores),
        "documents_perfect": sum(1 for s in scores if s.perfect),
        "overall_accuracy": round(correct / total, 4) if total else 0.0,
        "fields_correct": correct,
        "fields_total": total,
        "per_field": {
            name: {"correct": c, "total": t, "accuracy": round(c / t, 4) if t else 0.0}
            for name, (c, t) in sorted(per_field.items())
        },
    }
