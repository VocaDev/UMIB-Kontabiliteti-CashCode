"""Shared fixtures. No test may reach the network or need an API key."""

from __future__ import annotations

import io
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import anthropic
import pytest
from PIL import Image, ImageDraw

from kontix_ai.config import Settings
from kontix_ai.schema import Extraction

TESTSET = Path(__file__).resolve().parent.parent / "testset"


@pytest.fixture(autouse=True)
def no_real_client(monkeypatch: pytest.MonkeyPatch) -> None:
    """Fail loudly if any code path builds a real Anthropic client."""

    def forbidden(*args: Any, **kwargs: Any) -> None:
        raise AssertionError("tests must not create a real Anthropic client")

    monkeypatch.setattr(anthropic, "Anthropic", forbidden)
    for name in ("ANTHROPIC_API_KEY", "AI_MODEL", "AI_EFFORT", "AI_VAT_RATES", "AI_SERVICE_TOKEN", "AI_DAILY_LIMIT", "DATABASE_URL", "SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def settings() -> Settings:
    return Settings()


def load_answer(doc_id: str) -> Extraction:
    return Extraction.model_validate_json((TESTSET / f"{doc_id}.json").read_text(encoding="utf-8"))


def answer_dict(doc_id: str) -> dict[str, Any]:
    return json.loads((TESTSET / f"{doc_id}.json").read_text(encoding="utf-8"))


def find_answer(kind: str, *, min_lines: int = 0) -> str:
    """The id of the first test document of a kind."""
    for path in sorted(TESTSET.glob("[0-9][0-9][0-9].json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if data["document_kind"] == kind and len(data["line_items"]) >= min_lines and data["currency"] == "EUR":
            return path.stem
    raise LookupError(kind)


def png_with_text(lines: list[str], size: tuple[int, int] = (900, 400)) -> bytes:
    img = Image.new("L", size, 255)
    draw = ImageDraw.Draw(img)
    for i, line in enumerate(lines):
        draw.text((20, 20 + 30 * i), line, fill=0)
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return buf.getvalue()


def fake_response(
    text: str | None,
    *,
    stop_reason: str = "end_turn",
    category: str | None = None,
    fallback: bool = False,
    model: str = "claude-opus-5-5",
) -> SimpleNamespace:
    content: list[SimpleNamespace] = [SimpleNamespace(type="thinking", thinking="")]
    if text is not None:
        content.append(SimpleNamespace(type="text", text=text))
    iterations = [SimpleNamespace(type="message"), SimpleNamespace(type="fallback_message")] if fallback else None
    return SimpleNamespace(
        stop_reason=stop_reason,
        stop_details=SimpleNamespace(type="refusal", category=category, explanation=None) if stop_reason == "refusal" else None,
        model=model,
        content=content,
        usage=SimpleNamespace(
            input_tokens=1200, output_tokens=300, cache_read_input_tokens=0, cache_creation_input_tokens=900,
            iterations=iterations,
        ),
        _request_id="req_test",
    )


class FakeClient:
    """Stands in for anthropic.Anthropic: records each call and returns a canned response."""

    def __init__(self, response: SimpleNamespace) -> None:
        self.response = response
        self.calls: list[dict[str, Any]] = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs: Any) -> SimpleNamespace:
        self.calls.append(kwargs)
        return self.response
