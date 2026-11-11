from __future__ import annotations

import hmac
from typing import Any

import pytest
from fastapi.testclient import TestClient

from kontix_ai import app as app_module

TOKEN = "test-token-not-a-secret"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("AI_SERVICE_TOKEN", TOKEN)
    return TestClient(app_module.app)


def test_health(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_wake_with_the_right_token(client: TestClient) -> None:
    response = client.post("/wake", headers={"Authorization": f"Bearer {TOKEN}"})
    assert response.status_code == 202


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Authorization": "Bearer wrong"},
        {"Authorization": f"Bearer {TOKEN}x"},
        {"Authorization": TOKEN},  # no Bearer prefix
        {"Authorization": f"Basic {TOKEN}"},
        {"Authorization": "Bearer "},
    ],
)
def test_wake_rejects_bad_tokens(client: TestClient, headers: dict[str, str]) -> None:
    assert client.post("/wake", headers=headers).status_code == 401


def test_wake_refuses_everything_without_a_configured_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("AI_SERVICE_TOKEN", raising=False)
    client = TestClient(app_module.app)
    assert client.post("/wake", headers={"Authorization": "Bearer "}).status_code == 401
    assert client.post("/wake", headers={"Authorization": "Bearer anything"}).status_code == 401


def test_token_check_is_constant_time(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[Any] = []
    real = hmac.compare_digest

    def spy(a: Any, b: Any) -> bool:
        calls.append((a, b))
        return real(a, b)

    monkeypatch.setattr(app_module.hmac, "compare_digest", spy)
    client.post("/wake", headers={"Authorization": "Bearer wrong"})
    assert len(calls) == 1


def test_wake_is_post_only(client: TestClient) -> None:
    assert client.get("/wake").status_code == 405
