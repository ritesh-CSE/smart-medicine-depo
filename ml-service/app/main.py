"""FastAPI service for medicine shortage prediction.

Predictions are probabilities estimated by a model trained on the data in
medicine_demand_history. In the demo that data is synthetic, so outputs are
illustrations of the method, not forecasts of real-world supply.
"""
from __future__ import annotations

from contextlib import asynccontextmanager

import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.model_store import ModelNotLoaded, ModelStore
from app.schemas import BatchRequest, PredictRequest, SimilarRequest
from training.features import latest_features

settings = get_settings()
store = ModelStore(settings.resolved_model_dir)


@asynccontextmanager
async def lifespan(_: FastAPI):
    store.load()
    yield


app = FastAPI(
    title="Smart Medicine Locator - Shortage Prediction Service",
    version="1.0.0",
    description="Estimates the probability that a pharmacy runs out of a medicine within the forecast window. Estimates, not guarantees.",
    lifespan=lifespan,
)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origin_list, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])


def _unavailable(error: Exception) -> HTTPException:
    return HTTPException(status_code=503, detail=str(error))


@app.get("/health", tags=["System"])
def health() -> dict:
    model_dir = settings.resolved_model_dir
    rf = store.rf
    return {
        "status": "ok",
        "forecastWindowDays": int(rf["windowDays"]) if rf else settings.forecast_window_days,
        "modelLoaded": store.loaded,
        "modelVersion": rf["version"] if rf else None,
        "modelArtifacts": sorted(p.name for p in model_dir.glob("*.joblib")) if model_dir.exists() else [],
        "loadError": store.load_error,
    }


@app.get("/model/info", tags=["Model"])
def model_info() -> dict:
    try:
        rf = store.require()
    except ModelNotLoaded as e:
        raise _unavailable(e) from e
    return {"modelName": "RandomForestClassifier", "modelVersion": rf["version"], **rf["metrics"]}


@app.post("/model/reload", tags=["Model"])
def reload_model() -> dict:
    store.load()
    return health()


def _features(req: PredictRequest) -> dict[str, float]:
    history = pd.DataFrame([d.model_dump() for d in req.history])
    history["stockout"] = history["stockout"].astype(int)
    return latest_features(
        history,
        is_rare=int(req.is_rare),
        requires_prescription=int(req.requires_prescription),
        low_stock_threshold=req.low_stock_threshold,
        current_stock=req.current_stock,
    )


def _result(req: PredictRequest, features: dict[str, float], explained) -> dict:
    rf = store.require()
    return {
        "key": req.key,
        "probability": explained.probability,
        "riskLevel": explained.risk_level,
        "restockUrgency": explained.restock_urgency,
        "forecastWindowDays": int(rf["windowDays"]),
        "contributingFactors": explained.factors,
        "baseline": explained.baseline,
        "features": {k: round(v, 4) for k, v in features.items()},
        "modelName": "RandomForestClassifier",
        "modelVersion": rf["version"],
    }


@app.post("/predict", tags=["Prediction"])
def predict(req: PredictRequest) -> dict:
    try:
        features = _features(req)
        (explained,) = store.predict([features])
        return _result(req, features, explained)
    except ModelNotLoaded as e:
        raise _unavailable(e) from e
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


@app.post("/predict/batch", tags=["Prediction"])
def predict_batch(req: BatchRequest) -> dict:
    try:
        store.require()
    except ModelNotLoaded as e:
        raise _unavailable(e) from e
    ready, errors = [], []
    for item in req.items:
        try:
            ready.append((item, _features(item)))
        except ValueError as e:
            errors.append({"key": item.key, "error": str(e)})
    results = []
    if ready:
        explained = store.predict([f for _, f in ready])
        results = [_result(item, f, e) for (item, f), e in zip(ready, explained)]
    return {"results": results, "errors": errors}


@app.post("/similar", tags=["Similar demand patterns"])
def similar(req: SimilarRequest) -> dict:
    exclude = (req.exclude_pharmacy_id, req.exclude_medicine_id) if req.exclude_pharmacy_id and req.exclude_medicine_id else None
    try:
        return store.similar(req.demand, req.k, exclude)
    except ModelNotLoaded as e:
        raise _unavailable(e) from e
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
