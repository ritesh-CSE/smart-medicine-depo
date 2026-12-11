import numpy as np
import pandas as pd
import pytest

from training.features import FEATURE_COLUMNS, MIN_HISTORY_DAYS, add_label, build_dataset, demand_shape, latest_features, series_features


def one_series(history, medicine_id=2):
    return history[history["medicine_id"] == medicine_id].reset_index(drop=True)


def test_features_do_not_look_ahead(history):
    s = one_series(history)
    full = series_features(s, is_rare=0, requires_prescription=0, low_stock_threshold=10)
    truncated = series_features(s.iloc[:60], is_rare=0, requires_prescription=0, low_stock_threshold=10)
    pd.testing.assert_frame_equal(full.iloc[:60].reset_index(drop=True), truncated.reset_index(drop=True))


def test_days_of_cover_uses_seven_day_demand(history):
    s = one_series(history)
    f = series_features(s, is_rare=0, requires_prescription=0, low_stock_threshold=10).iloc[30]
    expected = s.loc[30, "closing_stock"] / max(s["units_demanded"].iloc[24:31].mean(), 0.1)
    assert f["days_of_cover"] == pytest.approx(min(expected, 365))


def test_label_marks_stockout_in_following_window():
    stockout = pd.Series([0] * 10 + [1] + [0] * 9)
    feats = pd.DataFrame({"x": range(20)})
    labelled = add_label(feats, stockout, window_days=3)
    assert list(labelled["label"].iloc[6:11]) == [0, 1, 1, 1, 0]
    assert len(labelled) == 17  # the last 3 days have no complete future window


def test_dataset_has_all_features_and_no_nans(history):
    data = build_dataset(history, 7)
    assert set(FEATURE_COLUMNS) <= set(data.columns)
    assert not data[FEATURE_COLUMNS].isna().any().any()
    assert set(data["label"].unique()) <= {0, 1}


def test_latest_features_overrides_stock_with_live_count(history):
    s = one_series(history)
    f = latest_features(s, is_rare=0, requires_prescription=1, low_stock_threshold=20, current_stock=0)
    assert f["closing_stock"] == 0 and f["days_of_cover"] == 0 and f["stock_vs_threshold"] == 0


def test_latest_features_rejects_short_history(history):
    with pytest.raises(ValueError):
        latest_features(one_series(history).iloc[: MIN_HISTORY_DAYS - 1], is_rare=0, requires_prescription=0, low_stock_threshold=10)


def test_demand_shape_is_scale_free():
    a = np.arange(1, 29, dtype=float)
    assert np.allclose(demand_shape(a), demand_shape(a * 10))
