from __future__ import annotations

from conftest import answer_dict, find_answer
from kontix_ai.schema import Extraction
from kontix_ai.scoring import number_match, score_document, summarize, text_match


def test_text_ignores_case_and_whitespace() -> None:
    assert text_match("Bleta e Artë  Market", "  bleta E ARTË market ")
    assert not text_match("Bleta e Artë", "Bleta e Arte")  # ë is not e
    assert text_match(None, None)
    assert not text_match("x", None)


def test_numbers_compare_as_decimal() -> None:
    assert number_match("18", "18.00")
    assert number_match("12.50", "12.5")
    assert not number_match("12.50", "12.51")
    assert not number_match("12.50", "1.250,00")
    assert not number_match("12.50", None)
    assert number_match(None, None)
    assert not number_match("12.50", 12.5)  # type: ignore[arg-type]  # a float never matches


def test_perfect_answer_scores_everything() -> None:
    answer = Extraction.model_validate(answer_dict(find_answer("invoice", min_lines=2)))
    score = score_document(answer, answer)
    assert score.perfect
    assert score.total > 10


def test_missing_extraction_scores_zero() -> None:
    answer = Extraction.model_validate(answer_dict(find_answer("invoice", min_lines=2)))
    score = score_document(answer, None)
    assert score.correct == 0
    assert score.total > 0


def test_wrong_fields_are_counted() -> None:
    data = answer_dict(find_answer("invoice", min_lines=2))
    expected = Extraction.model_validate(data)
    data["date"] = "2026-01-01"
    data["supplier_name"] = data["supplier_name"].upper()  # case does not matter
    data["total_gross"] = "0.00"
    data["line_items"] = data["line_items"][:-1]  # one line missing
    score = score_document(expected, Extraction.model_validate(data))
    assert score.fields["date"] == [False]
    assert score.fields["supplier_name"] == [True]
    assert score.fields["total_gross"] == [False]
    assert score.fields["line_items.count"] == [False]
    assert score.fields["line_items.description"][-1] is False


def test_vat_summary_order_does_not_matter() -> None:
    data = answer_dict(find_answer("z_report"))
    expected = Extraction.model_validate(data)
    data["totals_by_rate"] = list(reversed(data["totals_by_rate"]))
    data["totals_by_rate"][0]["vat_rate"] = data["totals_by_rate"][0]["vat_rate"] + ".00"
    assert score_document(expected, Extraction.model_validate(data)).perfect


def test_summary_counts() -> None:
    answer = Extraction.model_validate(answer_dict(find_answer("receipt")))
    good = score_document(answer, answer)
    bad = score_document(answer, None)
    summary = summarize([good, bad])
    assert summary["documents"] == 2
    assert summary["documents_perfect"] == 1
    assert summary["overall_accuracy"] == 0.5
    assert summary["per_field"]["date"] == {"correct": 1, "total": 2, "accuracy": 0.5}
