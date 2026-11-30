from __future__ import annotations

from decimal import Decimal
from typing import Any

import pytest

from conftest import TESTSET, answer_dict, find_answer
from kontix_ai.config import Settings
from kontix_ai.schema import Extraction
from kontix_ai.validate import validate_extraction


def codes(data: dict[str, Any], settings: Settings | None = None) -> list[str]:
    extraction = Extraction.model_validate(data)
    return [w.code for w in validate_extraction(extraction, settings or Settings())]


def test_every_answer_in_the_testset_is_consistent(settings: Settings) -> None:
    for path in sorted(TESTSET.glob("[0-9][0-9][0-9].json")):
        extraction = Extraction.model_validate_json(path.read_text(encoding="utf-8"))
        found = [w.code for w in validate_extraction(extraction, settings)]
        expected = ["nui_missing"] if extraction.currency != "EUR" else []
        assert found == expected, (path.name, found)


@pytest.mark.parametrize("nui", ["81000001", "8100000111", "81000001A", "810 000 011", ""])
def test_bad_nui(nui: str) -> None:
    data = answer_dict(find_answer("invoice"))
    data["supplier_nui"] = nui
    assert "nui_format" in codes(data)


@pytest.mark.parametrize("value", ["2026-02-30", "2026-13-01", "05.10.2026", "2026-1-5", "yesterday"])
def test_bad_date(value: str) -> None:
    data = answer_dict(find_answer("receipt"))
    data["date"] = value
    assert "date_invalid" in codes(data)


def test_real_leap_day_is_fine() -> None:
    data = answer_dict(find_answer("receipt"))
    data["date"] = "2028-02-29"
    assert "date_invalid" not in codes(data)


def test_lines_that_do_not_add_up() -> None:
    data = answer_dict(find_answer("invoice", min_lines=2))
    data["total_net"] = str(Decimal(data["total_net"]) + Decimal("1.00"))
    found = codes(data)
    assert "line_sum_mismatch" in found
    assert "rate_sum_mismatch" in found
    assert "total_arithmetic" in found


def test_one_cent_rounding_is_tolerated() -> None:
    data = answer_dict(find_answer("invoice", min_lines=2))
    data["total_gross"] = str(Decimal(data["total_gross"]) + Decimal("0.01"))
    assert codes(data) == []
    data["total_gross"] = str(Decimal(data["total_gross"]) + Decimal("0.01"))
    assert "total_arithmetic" in codes(data)


def test_receipt_lines_are_checked_on_the_gross_amount() -> None:
    data = answer_dict(find_answer("receipt", min_lines=2))
    data["line_items"][0]["gross"] = str(Decimal(data["line_items"][0]["gross"]) + Decimal("5.00"))
    found = codes(data)
    assert "line_sum_mismatch" in found
    assert "line_arithmetic" in found


@pytest.mark.parametrize("value", ["12.5", "12", "1.234,50", "12.505", "€12.50"])
def test_bad_money_format(value: str) -> None:
    data = answer_dict(find_answer("invoice"))
    data["total_gross"] = value
    assert "money_format" in codes(data)


def test_vat_rate_outside_the_configured_set() -> None:
    data = answer_dict(find_answer("invoice"))
    data["line_items"][0]["vat_rate"] = "20"
    assert "vat_rate_unknown" in codes(data)


def test_vat_rates_come_from_config() -> None:
    data = answer_dict(find_answer("invoice"))
    data["line_items"][0]["vat_rate"] = "20"
    custom = Settings(vat_rates=frozenset({Decimal("18"), Decimal("8"), Decimal("0"), Decimal("20")}))
    assert "vat_rate_unknown" not in codes(data, custom)


def test_vat_rates_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_VAT_RATES", "18, 8, 0, 5")
    assert Settings.from_env().vat_rates == frozenset({Decimal("18"), Decimal("8"), Decimal("0"), Decimal("5")})


def test_validation_never_changes_the_values() -> None:
    data = answer_dict(find_answer("invoice", min_lines=2))
    data["supplier_nui"] = "81000001"
    data["total_gross"] = "1.234,50"
    extraction = Extraction.model_validate(data)
    before = extraction.model_dump()
    validate_extraction(extraction, Settings())
    assert extraction.model_dump() == before


def test_confidence_out_of_range() -> None:
    data = answer_dict(find_answer("invoice"))
    data["confidence"]["date"] = 1.5
    assert "confidence_range" in codes(data)
