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


def test_wake_rejects_a_token_that_is_only_a_prefix_of_the_real_one(client: TestClient) -> None:
    assert client.post("/wake", headers={"Authorization": f"Bearer {TOKEN[:-1]}"}).status_code == 401


def test_wake_rejects_a_non_ascii_header_without_crashing(client: TestClient) -> None:
    response = client.post("/wake", headers={"Authorization": "Bearer tökën".encode("latin-1")})
    assert response.status_code == 401


def test_wake_401_says_bearer_and_leaks_nothing(client: TestClient) -> None:
    response = client.post("/wake", headers={"Authorization": "Bearer wrong"})
    assert response.headers["www-authenticate"] == "Bearer"
    assert TOKEN not in response.text


def test_wake_ignores_surrounding_whitespace_in_the_configured_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AI_SERVICE_TOKEN", f"{TOKEN}\n")
    client = TestClient(app_module.app)
    assert client.post("/wake", headers={"Authorization": f"Bearer {TOKEN}"}).status_code == 202


@pytest.mark.parametrize("configured", ["", " ", "\n", "  \t "])
def test_wake_refuses_everything_when_the_token_is_blank(monkeypatch: pytest.MonkeyPatch, configured: str) -> None:
    monkeypatch.setenv("AI_SERVICE_TOKEN", configured)
    client = TestClient(app_module.app)
    assert client.post("/wake").status_code == 401
    assert client.post("/wake", headers={"Authorization": "Bearer "}).status_code == 401
    assert client.post("/wake", headers={"Authorization": f"Bearer {configured}"}).status_code == 401


def test_health_returns_only_status_and_version(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-fake-key-for-test")
    monkeypatch.setenv("AI_MODEL", "some-model")
    response = client.get("/health")
    assert set(response.json()) == {"status", "version"}
    for secret in (TOKEN, "sk-ant-fake-key-for-test", "some-model"):
        assert secret not in response.text


def test_health_needs_no_token(client: TestClient) -> None:
    assert client.get("/health").status_code == 200


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_the_api_description_is_not_published(client: TestClient, path: str) -> None:
    assert client.get(path).status_code == 404


@pytest.mark.parametrize("name, value", [("AI_EFFORT", "turbo"), ("AI_VAT_RATES", "18,abc")])
def test_the_service_does_not_start_with_a_bad_setting(
    monkeypatch: pytest.MonkeyPatch, name: str, value: str
) -> None:
    monkeypatch.setenv(name, value)
    with pytest.raises(ValueError):
        with TestClient(app_module.app):  # entering the client runs the startup, as uvicorn does
            pass


def test_wake_is_post_only(client: TestClient) -> None:
    assert client.get("/wake").status_code == 405


def test_wake_starts_a_pass_and_a_wrong_token_does_not(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    woken: list[int] = []

    class FakeRunner:
        def wake(self) -> bool:
            woken.append(1)
            return True

    monkeypatch.setattr(app_module, "get_runner", lambda: FakeRunner())
    assert client.post("/wake", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert woken == []
    assert client.post("/wake", headers={"Authorization": f"Bearer {TOKEN}"}).status_code == 202
    assert woken == [1]
