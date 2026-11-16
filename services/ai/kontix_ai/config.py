"""Settings for the AI service, read from environment variables.

All tunable values live here, so no module hard-codes a VAT rate, a limit or a model.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation

DEFAULT_MODEL = "claude-opus-5-5"
DEFAULT_EFFORT = "medium"
# Kosovo VAT rates in percent: standard 18, reduced 8, and 0 (exports, exempt).
# This is only the default; AI_VAT_RATES overrides it. Later the rates will come
# from the company's VAT settings in the database.
DEFAULT_VAT_RATES = "18,8,0"
DEFAULT_CURRENCY = "EUR"

EFFORT_LEVELS = ("low", "medium", "high", "xhigh", "max")


def _parse_rates(raw: str) -> frozenset[Decimal]:
    rates: set[Decimal] = set()
    for part in raw.split(","):
        part = part.strip()
        if not part:
            continue
        try:
            rates.add(Decimal(part))
        except InvalidOperation as exc:
            raise ValueError(f"AI_VAT_RATES has an invalid rate: {part!r}") from exc
    if not rates:
        raise ValueError("AI_VAT_RATES is empty")
    return frozenset(rates)


@dataclass(frozen=True)
class Settings:
    model: str = DEFAULT_MODEL
    effort: str = DEFAULT_EFFORT
    vat_rates: frozenset[Decimal] = field(default_factory=lambda: _parse_rates(DEFAULT_VAT_RATES))
    home_currency: str = DEFAULT_CURRENCY
    # File limits, checked before any API call (improvement plan 1.3).
    max_file_bytes: int = 10 * 1024 * 1024
    max_pdf_pages: int = 10
    # Images larger than this on the long edge are scaled down before sending;
    # the model reads at most 2576 px on the long edge.
    max_image_edge: int = 2576
    # Lines must add up to the totals within this amount.
    money_tolerance: Decimal = Decimal("0.01")
    max_output_tokens: int = 16000
    # Shared token for POST /wake. Empty means /wake refuses every call.
    service_token: str = ""

    @classmethod
    def from_env(cls) -> "Settings":
        effort = os.environ.get("AI_EFFORT", DEFAULT_EFFORT).strip() or DEFAULT_EFFORT
        if effort not in EFFORT_LEVELS:
            raise ValueError(f"AI_EFFORT must be one of {EFFORT_LEVELS}, got {effort!r}")
        return cls(
            model=os.environ.get("AI_MODEL", "").strip() or DEFAULT_MODEL,
            effort=effort,
            vat_rates=_parse_rates(os.environ.get("AI_VAT_RATES", "") or DEFAULT_VAT_RATES),
            # Stripped: a token pasted into a dashboard often carries a trailing newline,
            # and a whitespace-only value must count as "not configured".
            service_token=os.environ.get("AI_SERVICE_TOKEN", "").strip(),
        )
