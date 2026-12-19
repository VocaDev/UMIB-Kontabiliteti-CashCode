from pathlib import Path

import pytest

from kontix_ai.imports import parse_bank_statement, parse_chart_of_accounts, parse_opening_balances


ROOT = Path(__file__).resolve().parents[3]
TEMPLATES = [
    ("chart-of-accounts.csv", parse_chart_of_accounts),
    ("opening-balances.csv", parse_opening_balances),
    ("bank-statement.csv", parse_bank_statement),
]


@pytest.mark.parametrize(("filename", "parser"), TEMPLATES)
def test_public_import_template_parses_without_row_errors(filename, parser):
    result = parser((ROOT / "public" / "templates" / filename).read_bytes())

    assert result.rows
    assert not result.errors
