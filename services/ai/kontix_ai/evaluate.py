"""Run the extractor on the test set and measure how often it is right.

    python -m kontix_ai.evaluate --dry-run          # no API calls: checks the test set
    python -m kontix_ai.evaluate --limit 5          # first 5 documents
    python -m kontix_ai.evaluate --report out.json  # full run, report to out.json

The JSON report goes outside the repo by default (the system temp folder),
because it is a run result, not source code.
"""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

from .config import Settings
from .extract import ExtractionResult, extract_document
from .files import DocumentRejected, prepare_document
from .schema import Extraction
from .scoring import DocumentScore, score_document, summarize
from .validate import validate_extraction

DEFAULT_TESTSET = Path(__file__).resolve().parent.parent / "testset"

# USD per million tokens (input, output), for the cost estimate only.
# Cache reads cost 0.1x input and cache writes 1.25x input.
PRICES: dict[str, tuple[Decimal, Decimal]] = {
    "claude-opus-5-5": (Decimal("4"), Decimal("20")),
    "claude-opus-5": (Decimal("5"), Decimal("25")),
    "claude-opus-4-8": (Decimal("5"), Decimal("25")),
    "claude-sonnet-5-5": (Decimal("2"), Decimal("10")),
}


@dataclass
class Case:
    id: str
    path: Path
    answer: Extraction


def load_testset(folder: Path) -> list[Case]:
    cases = []
    for answer_path in sorted(folder.glob("[0-9][0-9][0-9].json")):
        doc_id = answer_path.stem
        files = [p for p in folder.glob(f"{doc_id}.*") if p.suffix.lower() in (".png", ".pdf", ".jpg", ".jpeg", ".webp")]
        if len(files) != 1:
            raise SystemExit(f"{doc_id}: expected one document file next to {answer_path.name}, found {len(files)}")
        answer = Extraction.model_validate_json(answer_path.read_text(encoding="utf-8"))
        cases.append(Case(doc_id, files[0], answer))
    if not cases:
        raise SystemExit(f"no test documents found in {folder}")
    return cases


def estimate_cost(model: str | None, r: ExtractionResult) -> Decimal | None:
    if model is None or model not in PRICES:
        return None
    price_in, price_out = PRICES[model]
    tokens_in = (
        Decimal(r.input_tokens)
        + Decimal(r.cache_read_tokens) * Decimal("0.1")
        + Decimal(r.cache_write_tokens) * Decimal("1.25")
    )
    return (tokens_in * price_in + Decimal(r.output_tokens) * price_out) / Decimal(1_000_000)


def dry_run(cases: list[Case], settings: Settings) -> dict[str, Any]:
    """Check every file against the limits and every answer against the validator."""
    rows = []
    scores: list[DocumentScore] = []
    for case in cases:
        row: dict[str, Any] = {"id": case.id, "file": case.path.name, "kind": case.answer.document_kind}
        try:
            prepared = prepare_document(case.path.read_bytes(), settings)
            row["limits"] = "ok"
            row["pages"] = prepared.pages
        except DocumentRejected as exc:
            row["limits"] = exc.code
        row["answer_warnings"] = [w.code for w in validate_extraction(case.answer, settings)]
        scores.append(score_document(case.answer, case.answer))
        rows.append(row)
    summary = summarize(scores)
    rejected = [r["id"] for r in rows if r["limits"] != "ok"]
    print(f"dry run: {len(cases)} documents, no API calls")
    print(f"  files within limits: {len(cases) - len(rejected)}/{len(cases)}" + (f" (rejected: {rejected})" if rejected else ""))
    for r in rows:
        if r["answer_warnings"]:
            print(f"  {r['id']}: answer warnings {r['answer_warnings']}")
    print(f"  scorer self-check (answer vs answer): {summary['overall_accuracy']:.2%}")
    return {"mode": "dry_run", "summary": summary, "documents": rows}


def live_run(cases: list[Case], settings: Settings, workers: int) -> dict[str, Any]:
    import anthropic

    client = anthropic.Anthropic()

    def run(case: Case) -> tuple[Case, ExtractionResult | None, str | None, float]:
        start = time.monotonic()
        try:
            return case, extract_document(case.path.read_bytes(), client=client, settings=settings), None, time.monotonic() - start
        except DocumentRejected as exc:
            return case, None, f"rejected: {exc.code}", time.monotonic() - start
        except anthropic.APIError as exc:
            return case, None, f"{type(exc).__name__}: {exc}", time.monotonic() - start

    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        outcomes = list(pool.map(run, cases))

    rows = []
    scores = []
    total_cost = Decimal(0)
    cost_known = True
    for case, result, error, seconds in outcomes:
        actual = result.extraction if result else None
        score = score_document(case.answer, actual)
        scores.append(score)
        row: dict[str, Any] = {
            "id": case.id,
            "file": case.path.name,
            "kind": case.answer.document_kind,
            "seconds": round(seconds, 1),
            "error": error,
            "correct": score.correct,
            "total": score.total,
            "wrong_fields": sorted({name for name, oks in score.fields.items() if not all(oks)}),
        }
        if result is not None:
            cost = estimate_cost(result.model_used or settings.model, result)
            if cost is None:
                cost_known = False
            else:
                total_cost += cost
            row.update({
                "model_used": result.model_used,
                "fallback_used": result.fallback_used,
                "stop_reason": result.stop_reason,
                "refusal_category": result.refusal_category,
                "warnings": [w.model_dump() for w in result.warnings],
                "input_tokens": result.input_tokens,
                "output_tokens": result.output_tokens,
                "cache_read_tokens": result.cache_read_tokens,
                "cache_write_tokens": result.cache_write_tokens,
                "extraction": actual.model_dump() if actual else None,
            })
        rows.append(row)
        status = "ERROR " + error if error else f"{score.correct}/{score.total}"
        print(f"  {case.id} {case.answer.document_kind:<8} {status}")

    summary = summarize(scores)
    summary["errors"] = sum(1 for r in rows if r["error"])
    summary["input_tokens"] = sum(r.get("input_tokens", 0) for r in rows)
    summary["output_tokens"] = sum(r.get("output_tokens", 0) for r in rows)
    summary["estimated_cost_usd"] = str(total_cost.quantize(Decimal("0.0001"))) if cost_known else None
    return {"mode": "live", "summary": summary, "documents": rows}


def print_summary(report: dict[str, Any]) -> None:
    s = report["summary"]
    # A Markdown table, so the output can be pasted into a PR as it is.
    print()
    print(f"| {'field':<26} | {'correct':>7} | {'total':>5} | {'accuracy':>8} |")
    print(f"|{'-' * 28}|{'-' * 9}:|{'-' * 7}:|{'-' * 9}:|")
    for name, f in s["per_field"].items():
        print(f"| {name:<26} | {f['correct']:>7} | {f['total']:>5} | {f['accuracy']:>8.1%} |")
    print()
    print(f"overall accuracy: {s['overall_accuracy']:.2%} ({s['fields_correct']}/{s['fields_total']} fields)")
    print(f"documents fully correct: {s['documents_perfect']}/{s['documents']}")
    if report["mode"] == "live":
        print(f"errors: {s['errors']}, tokens in/out: {s['input_tokens']}/{s['output_tokens']}, "
              f"estimated cost: {'$' + s['estimated_cost_usd'] if s['estimated_cost_usd'] else 'unknown'}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Evaluate the extractor on the AI test set.")
    parser.add_argument("--testset", type=Path, default=DEFAULT_TESTSET, help="folder with NNN.json answers")
    parser.add_argument("--limit", type=int, default=None, help="only the first N documents")
    parser.add_argument("--dry-run", action="store_true", help="no API calls: check files, answers and the scorer")
    parser.add_argument("--report", type=Path, default=None, help="where to write the JSON report")
    parser.add_argument("--workers", type=int, default=4, help="parallel API calls (default 4)")
    args = parser.parse_args(argv)

    settings = Settings.from_env()
    cases = load_testset(args.testset)
    if args.limit is not None:
        cases = cases[: args.limit]

    if args.dry_run:
        report = dry_run(cases, settings)
    else:
        print(f"evaluating {len(cases)} documents with {settings.model} (effort {settings.effort})")
        report = live_run(cases, settings, args.workers)
    report["model"] = settings.model
    report["effort"] = settings.effort
    report["created"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    print_summary(report)

    path = args.report or Path(tempfile.gettempdir()) / "kontix-ai-eval" / f"report-{time.strftime('%Y%m%d-%H%M%S')}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"report: {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
