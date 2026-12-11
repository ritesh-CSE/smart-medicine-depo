import pytest
from fastapi.testclient import TestClient

from app import main
from app.model_store import ModelStore


@pytest.fixture()
def client(trained_dir, monkeypatch):
    store = ModelStore(trained_dir)
    store.load()
    monkeypatch.setattr(main, "store", store)
    return TestClient(main.app)


def payload(history, medicine_id=3, days=40, **extra):
    s = history[history["medicine_id"] == medicine_id].iloc[:days]
    rows = [
        {"date": str(r.date.date()), "closing_stock": int(r.closing_stock), "units_demanded": int(r.units_demanded), "units_sold": int(r.units_sold),
         "restock_quantity": int(r.restock_quantity), "search_count": int(r.search_count), "stockout": bool(r.stockout)}
        for r in s.itertuples()
    ]
    return {"history": rows, "low_stock_threshold": 10, **extra}


def test_predict_returns_probability_level_and_factors(client, history):
    body = client.post("/predict", json=payload(history, current_stock=0)).json()
    assert 0 <= body["probability"] <= 1
    assert body["riskLevel"] in {"LOW", "MEDIUM", "HIGH"}
    assert body["restockUrgency"] in {"NONE", "ROUTINE", "SOON", "IMMEDIATE"}
    assert body["baseline"]["predictsShortage"] is True  # zero stock means zero cover
    assert any(f["feature"] == "days_of_cover" and f["direction"] == "increases" for f in body["contributingFactors"])


def test_empty_stock_is_riskier_than_full_stock(client, history):
    empty = client.post("/predict", json=payload(history, current_stock=0)).json()["probability"]
    full = client.post("/predict", json=payload(history, current_stock=5000)).json()["probability"]
    assert empty > full


def test_predict_validates_input(client, history):
    assert client.post("/predict", json=payload(history, days=10)).status_code == 422
    bad = payload(history)
    bad["history"][0]["units_demanded"] = -1
    assert client.post("/predict", json=bad).status_code == 422


def test_batch_reports_per_item_errors(client, history):
    good = payload(history, key="a")
    short = payload(history, key="b")
    short["history"] = short["history"][:14]
    short["history"][5]["units_demanded"] = 0
    body = client.post("/predict/batch", json={"items": [good, short]}).json()
    assert {r["key"] for r in body["results"]} | {e["key"] for e in body["errors"]} == {"a", "b"}
    assert "a" in {r["key"] for r in body["results"]}


def test_similar_excludes_the_query_series(client, history):
    demand = history[history["medicine_id"] == 3]["units_demanded"].iloc[:60].tolist()
    body = client.post("/similar", json={"demand": demand, "k": 3, "exclude_pharmacy_id": 1, "exclude_medicine_id": 3}).json()
    assert len(body["neighbours"]) == 3
    assert all((n["pharmacyId"], n["medicineId"]) != (1, 3) for n in body["neighbours"])
    assert 0 <= body["stockoutShare"] <= 1


def test_missing_model_returns_503(tmp_path, monkeypatch, history):
    empty = ModelStore(tmp_path)
    empty.load()
    monkeypatch.setattr(main, "store", empty)
    response = TestClient(main.app).post("/predict", json=payload(history))
    assert response.status_code == 503
