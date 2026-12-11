from fastapi.testclient import TestClient

from app.main import app, store


def test_health_reports_ok_and_forecast_window():
    with TestClient(app) as client:
        body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["forecastWindowDays"] >= 1
    assert isinstance(body["modelArtifacts"], list)
    assert body["modelLoaded"] == store.loaded


def test_unknown_route_returns_404():
    with TestClient(app) as client:
        assert client.get("/does-not-exist").status_code == 404
