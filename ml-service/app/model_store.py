"""Loads trained artefacts once and turns feature vectors into explained predictions."""
from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from training.features import FEATURE_COLUMNS, FEATURE_LABELS, demand_shape


class ModelNotLoaded(RuntimeError):
    pass


@dataclass
class Explained:
    probability: float
    risk_level: str
    restock_urgency: str
    factors: list[dict[str, Any]]
    baseline: dict[str, Any]


def risk_level(probability: float, thresholds: dict[str, float]) -> str:
    if probability >= thresholds["high"]:
        return "HIGH"
    if probability >= thresholds["medium"]:
        return "MEDIUM"
    return "LOW"


def restock_urgency(level: str, days_of_cover: float, window_days: int) -> str:
    if level == "HIGH" and days_of_cover < 3:
        return "IMMEDIATE"
    if level == "HIGH" or (level == "MEDIUM" and days_of_cover < window_days):
        return "SOON"
    if level == "MEDIUM":
        return "ROUTINE"
    return "NONE"


def explain(f: dict[str, float], importances: dict[str, float], window_days: int) -> list[dict[str, Any]]:
    """Plain-language indicators behind a prediction. They describe the inputs the model weighs most;
    they are not a causal analysis."""
    out: list[dict[str, Any]] = []

    def add(feature: str, direction: str, text: str) -> None:
        out.append({"feature": feature, "label": FEATURE_LABELS[feature], "value": round(f[feature], 2), "direction": direction, "weight": round(importances.get(feature, 0.0), 4), "description": text})

    cover = f["days_of_cover"]
    if cover < window_days:
        add("days_of_cover", "increases", f"Current stock covers about {cover:.1f} days of recent demand, less than the {window_days}-day forecast window.")
    elif cover >= 2 * window_days:
        add("days_of_cover", "decreases", f"Current stock covers about {min(cover, 365):.0f} days of recent demand.")
    if f["stock_vs_threshold"] < 1:
        add("stock_vs_threshold", "increases", "Stock is below the pharmacy's low-stock threshold.")
    if f["demand_trend"] >= 1.2:
        add("demand_trend", "increases", f"Demand over the last 7 days is {round((f['demand_trend'] - 1) * 100)}% above the 28-day average.")
    elif f["demand_trend"] <= 0.8:
        add("demand_trend", "decreases", f"Demand over the last 7 days is {round((1 - f['demand_trend']) * 100)}% below the 28-day average.")
    if f["search_trend"] >= 1.3:
        add("search_trend", "increases", f"Searches for this medicine are rising ({f['search_sum_7']:.0f} in the last 7 days).")
    if f["stockout_days_28"] > 0:
        add("stockout_days_28", "increases", f"{f['stockout_days_28']:.0f} stock-out day(s) in the last 28 days.")
    if f["fill_rate_28"] < 0.95:
        add("fill_rate_28", "increases", f"Only {f['fill_rate_28'] * 100:.0f}% of demand was met over the last 28 days.")
    if f["days_since_restock"] >= 21:
        add("days_since_restock", "increases", f"No restock recorded in the last {f['days_since_restock']:.0f} days.")
    if f["is_rare"] >= 1:
        add("is_rare", "increases", "Rare medicines have thinner supply chains.")
    out.sort(key=lambda x: -x["weight"])
    return out


class ModelStore:
    def __init__(self, model_dir: Path):
        self.model_dir = model_dir
        self._lock = threading.Lock()
        self.rf: dict[str, Any] | None = None
        self.knn: dict[str, Any] | None = None
        self.load_error: str | None = None

    def load(self) -> None:
        with self._lock:
            try:
                self.rf = joblib.load(self.model_dir / "shortage_rf.joblib")
                self.knn = joblib.load(self.model_dir / "demand_knn.joblib")
                self.load_error = None
            except FileNotFoundError:
                self.rf, self.knn = None, None
                self.load_error = "No trained model found. Run `python -m training.train`."

    @property
    def loaded(self) -> bool:
        return self.rf is not None and self.knn is not None

    def require(self) -> dict[str, Any]:
        if self.rf is None:
            raise ModelNotLoaded(self.load_error or "Model not loaded")
        return self.rf

    def predict(self, rows: list[dict[str, float]]) -> list[Explained]:
        rf = self.require()
        window = int(rf["windowDays"])
        frame = pd.DataFrame(rows, columns=FEATURE_COLUMNS)
        probs = rf["model"].predict_proba(frame)[:, 1]
        results = []
        for f, p in zip(rows, probs):
            level = risk_level(float(p), rf["riskThresholds"])
            base_score = window / (window + f["days_of_cover"])
            results.append(
                Explained(
                    probability=round(float(p), 4),
                    risk_level=level,
                    restock_urgency=restock_urgency(level, f["days_of_cover"], window),
                    factors=explain(f, rf["featureImportances"], window),
                    baseline={"name": "Days-of-cover reorder rule", "score": round(base_score, 4), "predictsShortage": base_score >= 0.5},
                )
            )
        return results

    def similar(self, demand: list[float], k: int, exclude: tuple[int, int] | None) -> dict[str, Any]:
        if self.knn is None:
            raise ModelNotLoaded(self.load_error or "Model not loaded")
        shape = demand_shape(np.asarray(demand, dtype=float)).reshape(1, -1)
        index = self.knn["knn"]
        distances, idx = index.kneighbors(shape, n_neighbors=index.n_neighbors)
        neighbours = []
        for d, i in zip(distances[0], idx[0]):
            meta = self.knn["meta"][int(i)]
            if exclude and (meta["pharmacyId"], meta["medicineId"]) == exclude:
                continue
            neighbours.append({**meta, "distance": round(float(d), 4)})
            if len(neighbours) == k:
                break
        followed = sum(1 for n in neighbours if n["stockoutFollowed"])
        return {"neighbours": neighbours, "stockoutShare": round(followed / len(neighbours), 4) if neighbours else None, "windowDays": self.knn["windowDays"], "lookbackDays": self.knn["lookbackDays"]}
