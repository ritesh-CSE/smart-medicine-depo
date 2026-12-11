import json

import joblib

from training.features import FEATURE_COLUMNS


def test_training_writes_artifacts_and_metrics(trained_dir):
    metrics = json.loads((trained_dir / "metrics.json").read_text())
    for key in ("randomForest", "baseline", "featureImportances", "dataset"):
        assert key in metrics
    assert 0 <= metrics["randomForest"]["rocAuc"] <= 1
    assert metrics["dataset"]["trainRows"] > 0 and metrics["dataset"]["testRows"] > 0
    rf = joblib.load(trained_dir / "shortage_rf.joblib")
    assert rf["featureColumns"] == FEATURE_COLUMNS
    assert type(rf["model"]).__name__ == "RandomForestClassifier"


def test_split_is_chronological(trained_dir):
    metrics = json.loads((trained_dir / "metrics.json").read_text())
    assert metrics["dataset"]["testFrom"] > "2026-01-01"


def test_model_learns_signal_beyond_chance(trained_dir):
    metrics = json.loads((trained_dir / "metrics.json").read_text())
    assert metrics["randomForest"]["rocAuc"] > 0.6


def test_knn_index_records_outcomes(trained_dir):
    index = joblib.load(trained_dir / "demand_knn.joblib")
    assert index["meta"] and {"pharmacyId", "medicineId", "stockoutFollowed"} <= set(index["meta"][0])
