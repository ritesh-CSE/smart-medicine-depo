"""Train the shortage model, evaluate it against a baseline, and build the KNN pattern index.

    python -m training.train [--data data/demand_history.csv] [--window 7]

Outputs (in MODEL_DIR):
    shortage_rf.joblib   Random Forest classifier + metadata (main model)
    demand_knn.joblib    Nearest-neighbour index of 28-day demand shapes (similar patterns only)
    metrics.json         Hold-out metrics for the model and the baseline
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import average_precision_score, brier_score_loss, confusion_matrix, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.neighbors import NearestNeighbors

from app.config import SERVICE_ROOT, get_settings
from training.features import FEATURE_COLUMNS, LOOKBACK_DAYS, build_dataset, demand_shape

RANDOM_STATE = 42
RISK_THRESHOLDS = {"medium": 0.35, "high": 0.65}


def baseline_scores(frame: pd.DataFrame, window_days: int) -> np.ndarray:
    """Reorder-point heuristic: the fewer days of stock cover relative to the window, the higher the risk."""
    cover = frame["days_of_cover"].to_numpy()
    return window_days / (window_days + cover)


def evaluate(y_true: np.ndarray, scores: np.ndarray, threshold: float = 0.5) -> dict:
    pred = (scores >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, pred, labels=[0, 1]).ravel()
    return {
        "rocAuc": round(float(roc_auc_score(y_true, scores)), 4),
        "prAuc": round(float(average_precision_score(y_true, scores)), 4),
        "precision": round(float(precision_score(y_true, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, pred, zero_division=0)), 4),
        "brier": round(float(brier_score_loss(y_true, np.clip(scores, 0, 1))), 4),
        "threshold": threshold,
        "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def time_split(data: pd.DataFrame, window_days: int, test_fraction: float = 0.2):
    """Chronological split. Training rows whose label window reaches into the test period are dropped (no leakage)."""
    dates = np.sort(data["date"].unique())
    cutoff = dates[int(len(dates) * (1 - test_fraction))]
    gap_start = pd.Timestamp(cutoff) - pd.Timedelta(days=window_days)
    train = data[data["date"] < gap_start]
    test = data[data["date"] >= cutoff]
    return train, test, pd.Timestamp(cutoff)


def build_pattern_index(history: pd.DataFrame, window_days: int, stride: int = 7) -> dict:
    shapes, meta = [], []
    for (pharmacy_id, medicine_id), g in history.groupby(["pharmacy_id", "medicine_id"], sort=False):
        g = g.sort_values("date").reset_index(drop=True)
        demand = g["units_demanded"].to_numpy(dtype=float)
        stockout = g["stockout"].to_numpy(dtype=int)
        for end in range(LOOKBACK_DAYS, len(g) - window_days + 1, stride):
            shapes.append(demand_shape(demand[:end]))
            meta.append(
                {
                    "pharmacyId": int(pharmacy_id),
                    "medicineId": int(medicine_id),
                    "windowEnd": str(pd.Timestamp(g.loc[end - 1, "date"]).date()),
                    "meanDailyDemand": round(float(demand[end - LOOKBACK_DAYS:end].mean()), 2),
                    "stockoutFollowed": bool(stockout[end:end + window_days].any()),
                }
            )
    matrix = np.vstack(shapes)
    knn = NearestNeighbors(n_neighbors=min(25, len(matrix)), metric="euclidean").fit(matrix)
    return {"knn": knn, "meta": meta, "lookbackDays": LOOKBACK_DAYS, "windowDays": window_days}


def train(data_path: Path, model_dir: Path, window_days: int) -> dict:
    history = pd.read_csv(data_path, parse_dates=["date"])
    if history.empty:
        raise SystemExit(f"No rows in {data_path}. Run `npm run ml:export` in backend/ first.")
    synthetic_share = float(history["is_synthetic"].mean()) if "is_synthetic" in history else 1.0

    data = build_dataset(history, window_days)
    train_df, test_df, cutoff = time_split(data, window_days)
    x_train, y_train = train_df[FEATURE_COLUMNS], train_df["label"].to_numpy()
    x_test, y_test = test_df[FEATURE_COLUMNS], test_df["label"].to_numpy()

    model = RandomForestClassifier(
        n_estimators=300,
        max_depth=12,
        min_samples_leaf=5,
        class_weight="balanced_subsample",
        n_jobs=-1,
        random_state=RANDOM_STATE,
    )
    model.fit(x_train, y_train)
    rf_scores = model.predict_proba(x_test)[:, 1]
    base_scores = baseline_scores(test_df, window_days)

    importances = sorted(zip(FEATURE_COLUMNS, model.feature_importances_), key=lambda p: -p[1])
    metrics = {
        "trainedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "forecastWindowDays": window_days,
        "dataset": {
            "rows": int(len(data)),
            "series": int(data.groupby(["pharmacy_id", "medicine_id"]).ngroups),
            "trainRows": int(len(train_df)),
            "testRows": int(len(test_df)),
            "testFrom": str(cutoff.date()),
            "positiveRateTrain": round(float(y_train.mean()), 4),
            "positiveRateTest": round(float(y_test.mean()), 4),
            "syntheticShare": round(synthetic_share, 4),
        },
        "randomForest": evaluate(y_test, rf_scores),
        "baseline": {"name": "Days-of-cover reorder rule", **evaluate(y_test, base_scores)},
        "featureImportances": [{"feature": f, "importance": round(float(v), 4)} for f, v in importances],
        "riskThresholds": RISK_THRESHOLDS,
    }

    # Refit on all labelled data for serving, now that hold-out metrics are recorded.
    final = RandomForestClassifier(**model.get_params()).fit(data[FEATURE_COLUMNS], data["label"].to_numpy())
    version = f"rf-{datetime.now(timezone.utc):%Y%m%d%H%M}"
    model_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model": final,
            "featureColumns": FEATURE_COLUMNS,
            "windowDays": window_days,
            "version": version,
            "riskThresholds": RISK_THRESHOLDS,
            "featureImportances": dict(importances),
            "trainingMedians": data[FEATURE_COLUMNS].median().to_dict(),
            "metrics": metrics,
        },
        model_dir / "shortage_rf.joblib",
    )
    joblib.dump(build_pattern_index(history, window_days), model_dir / "demand_knn.joblib")
    metrics["modelVersion"] = version
    (model_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return metrics


def main() -> None:
    settings = get_settings()
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, default=SERVICE_ROOT / "data" / "demand_history.csv")
    parser.add_argument("--window", type=int, default=settings.forecast_window_days)
    parser.add_argument("--model-dir", type=Path, default=settings.resolved_model_dir)
    args = parser.parse_args()
    m = train(args.data, args.model_dir, args.window)
    rf, base = m["randomForest"], m["baseline"]
    print(f"[train] {m['dataset']['rows']} rows, {m['dataset']['series']} series, test from {m['dataset']['testFrom']}")
    print(f"[train] Random Forest  ROC-AUC {rf['rocAuc']}  PR-AUC {rf['prAuc']}  F1 {rf['f1']}  recall {rf['recall']}")
    print(f"[train] Baseline       ROC-AUC {base['rocAuc']}  PR-AUC {base['prAuc']}  F1 {base['f1']}  recall {base['recall']}")
    print(f"[train] saved model {m['modelVersion']} to {args.model_dir}")


if __name__ == "__main__":
    main()
