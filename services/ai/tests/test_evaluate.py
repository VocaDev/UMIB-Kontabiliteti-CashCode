from __future__ import annotations

from pathlib import Path

import pytest

from kontix_ai import evaluate


def test_dry_run_prints_a_markdown_table_per_field(capsys: pytest.CaptureFixture[str], tmp_path: Path) -> None:
    assert evaluate.main(["--dry-run", "--limit", "3", "--report", str(tmp_path / "r.json")]) == 0
    lines = capsys.readouterr().out.splitlines()
    table = [line for line in lines if line.startswith("|")]
    assert table[0].split("|")[1:-1] == [f" {'field':<26} ", f" {'correct':>7} ", f" {'total':>5} ", f" {'accuracy':>8} "]
    assert set(table[1].replace("|", "").replace(":", "")) == {"-"}  # the separator row
    assert any(row.startswith("| supplier_nui ") and row.endswith("100.0% |") for row in table[2:])
    assert len({row.count("|") for row in table}) == 1  # every row has the same columns
    assert (tmp_path / "r.json").is_file()

