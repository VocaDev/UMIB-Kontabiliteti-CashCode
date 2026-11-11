from __future__ import annotations

import collections
import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType

import pytest

from conftest import TESTSET


@pytest.fixture(scope="module")
def generator() -> ModuleType:
    spec = importlib.util.spec_from_file_location("testset_generate", TESTSET / "generate.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses need the module registered
    spec.loader.exec_module(module)
    return module


# A mix: invoices (one long two-page PDF, one foreign), receipts and Z reports.
SAMPLE = {1, 2, 10, 11, 12, 22}


def test_same_seed_gives_the_same_bytes(generator: ModuleType, tmp_path: Path) -> None:
    a, b = tmp_path / "a", tmp_path / "b"
    generator.generate(a, only=SAMPLE)
    generator.generate(b, only=SAMPLE)
    names = sorted(p.name for p in a.iterdir())
    assert len(names) == 2 * len(SAMPLE)
    for name in names:
        assert (a / name).read_bytes() == (b / name).read_bytes(), name


def test_answers_match_the_committed_files(generator: ModuleType, tmp_path: Path) -> None:
    # The answers do not depend on fonts, so they must match on every machine.
    generator.generate(tmp_path, only=SAMPLE)
    for n in sorted(SAMPLE):
        name = f"{n:03d}.json"
        assert (tmp_path / name).read_text(encoding="utf-8") == (TESTSET / name).read_text(encoding="utf-8"), name


def test_all_answers_regenerate_identically(generator: ModuleType) -> None:
    for doc in generator.plan_all():
        committed = json.loads((TESTSET / f"{doc.number:03d}.json").read_text(encoding="utf-8"))
        assert generator.truth(doc) == committed, doc.number


def test_testset_shape() -> None:
    manifest = json.loads((TESTSET / "manifest.json").read_text(encoding="utf-8"))
    docs = manifest["documents"]
    assert len(docs) == 50
    kinds = collections.Counter(d["kind"] for d in docs)
    assert kinds == {"invoice": 25, "receipt": 15, "z_report": 10}
    assert {d["file"][-3:] for d in docs} == {"png", "pdf"}
    assert sum(1 for d in docs if d["currency"] != "EUR") == 2
    assert any(d["injection"] for d in docs)
    assert any(d["lines"] >= 10 for d in docs)


def test_files_are_small_and_listed() -> None:
    manifest = json.loads((TESTSET / "manifest.json").read_text(encoding="utf-8"))
    for d in manifest["documents"]:
        path = TESTSET / d["file"]
        assert path.stat().st_size < 150 * 1024, d["file"]
        assert (TESTSET / f"{d['id']}.json").exists()


def test_all_three_vat_rates_appear() -> None:
    rates = set()
    for path in TESTSET.glob("[0-9][0-9][0-9].json"):
        for row in json.loads(path.read_text(encoding="utf-8"))["totals_by_rate"]:
            rates.add(row["vat_rate"])
    assert {"18", "8", "0"} <= rates


def test_nuis_are_obviously_fake() -> None:
    for path in TESTSET.glob("[0-9][0-9][0-9].json"):
        nui = json.loads(path.read_text(encoding="utf-8"))["supplier_nui"]
        assert nui is None or nui.startswith("8100000"), (path.name, nui)
