"""Feature engineering shared by training and the API.

One function computes features for a single pharmacy x medicine daily series,
so the model is served with exactly the features it was trained on.

Every feature at day t uses only data up to and including day t (no look-ahead).
The label for day t is whether a stockout occurs in days t+1 .. t+W.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

LOOKBACK_DAYS = 28
MIN_HISTORY_DAYS = 14

FEATURE_COLUMNS: list[str] = [
    "closing_stock",
    "days_of_cover",
    "stock_vs_threshold",
    "demand_mean_7",
    "demand_mean_28",
    "demand_std_28",
    "demand_trend",
    "stockout_days_28",
    "restocks_28",
    "days_since_restock",
    "search_sum_7",
    "search_trend",
    "fill_rate_28",
    "day_of_week",
    "month",
    "is_rare",
    "requires_prescription",
]

FEATURE_LABELS: dict[str, str] = {
    "closing_stock": "Current stock",
    "days_of_cover": "Days of stock cover",
    "stock_vs_threshold": "Stock relative to low-stock threshold",
    "demand_mean_7": "Average daily demand (7 days)",
    "demand_mean_28": "Average daily demand (28 days)",
    "demand_std_28": "Demand variability (28 days)",
    "demand_trend": "Demand trend (7 vs 28 days)",
    "stockout_days_28": "Stock-out days in last 28",
    "restocks_28": "Restocks in last 28 days",
    "days_since_restock": "Days since last restock",
    "search_sum_7": "Searches in last 7 days",
    "search_trend": "Search trend (7 vs 28 days)",
    "fill_rate_28": "Share of demand met (28 days)",
    "day_of_week": "Day of week",
    "month": "Month",
    "is_rare": "Rare medicine",
    "requires_prescription": "Prescription medicine",
}

REQUIRED_COLUMNS = ["date", "closing_stock", "units_demanded", "units_sold", "restock_quantity", "search_count", "stockout"]


def series_features(series: pd.DataFrame, *, is_rare: int, requires_prescription: int, low_stock_threshold: float) -> pd.DataFrame:
    """Features for every day of one series. `series` needs REQUIRED_COLUMNS, one row per day."""
    s = series.sort_values("date").reset_index(drop=True).copy()
    s["date"] = pd.to_datetime(s["date"])
    demand = s["units_demanded"].astype(float)
    search = s["search_count"].astype(float)
    restocked = (s["restock_quantity"] > 0).astype(float)

    mean7 = demand.rolling(7, min_periods=3).mean()
    mean28 = demand.rolling(LOOKBACK_DAYS, min_periods=MIN_HISTORY_DAYS).mean()
    search7 = search.rolling(7, min_periods=3).sum()
    search28_daily = search.rolling(LOOKBACK_DAYS, min_periods=MIN_HISTORY_DAYS).mean()
    demand28 = demand.rolling(LOOKBACK_DAYS, min_periods=MIN_HISTORY_DAYS).sum()
    sold28 = s["units_sold"].astype(float).rolling(LOOKBACK_DAYS, min_periods=MIN_HISTORY_DAYS).sum()

    # Days since the most recent restock (capped at the lookback when none is visible).
    idx = pd.Series(np.where(restocked > 0, np.arange(len(s)), np.nan))
    last_restock = idx.ffill()
    since = np.arange(len(s)) - last_restock
    since = since.fillna(LOOKBACK_DAYS).clip(upper=LOOKBACK_DAYS * 2)

    out = pd.DataFrame(
        {
            "date": s["date"],
            "closing_stock": s["closing_stock"].astype(float),
            "days_of_cover": s["closing_stock"].astype(float) / mean7.clip(lower=0.1),
            "stock_vs_threshold": s["closing_stock"].astype(float) / max(float(low_stock_threshold), 1.0),
            "demand_mean_7": mean7,
            "demand_mean_28": mean28,
            "demand_std_28": demand.rolling(LOOKBACK_DAYS, min_periods=MIN_HISTORY_DAYS).std(),
            "demand_trend": mean7 / mean28.clip(lower=0.1),
            "stockout_days_28": s["stockout"].astype(float).rolling(LOOKBACK_DAYS, min_periods=MIN_HISTORY_DAYS).sum(),
            "restocks_28": restocked.rolling(LOOKBACK_DAYS, min_periods=MIN_HISTORY_DAYS).sum(),
            "days_since_restock": since.astype(float),
            "search_sum_7": search7,
            "search_trend": (search7 / 7.0) / search28_daily.clip(lower=0.1),
            "fill_rate_28": (sold28 / demand28.clip(lower=1.0)).clip(upper=1.0),
            "day_of_week": s["date"].dt.dayofweek.astype(float),
            "month": s["date"].dt.month.astype(float),
            "is_rare": float(is_rare),
            "requires_prescription": float(requires_prescription),
        }
    )
    out["days_of_cover"] = out["days_of_cover"].clip(upper=365.0)
    return out


def add_label(features: pd.DataFrame, stockout: pd.Series, window_days: int) -> pd.DataFrame:
    """label = any stockout in the next `window_days` days; rows without a full future window are dropped."""
    so = stockout.reset_index(drop=True).astype(int)
    future = sum(so.shift(-k) for k in range(1, window_days + 1))
    complete = so.shift(-window_days).notna()
    labelled = features.copy()
    labelled["label"] = (future > 0).astype(int)
    return labelled[complete.values]


def build_dataset(history: pd.DataFrame, window_days: int) -> pd.DataFrame:
    """Feature + label rows for every series in an exported demand_history table."""
    frames = []
    for (pharmacy_id, medicine_id), g in history.groupby(["pharmacy_id", "medicine_id"], sort=False):
        g = g.sort_values("date")
        first = g.iloc[0]
        feats = series_features(
            g,
            is_rare=int(first["is_rare"]),
            requires_prescription=int(first["requires_prescription"]),
            low_stock_threshold=float(first["low_stock_threshold"]),
        )
        labelled = add_label(feats, g["stockout"], window_days)
        labelled.insert(0, "pharmacy_id", pharmacy_id)
        labelled.insert(1, "medicine_id", medicine_id)
        frames.append(labelled)
    data = pd.concat(frames, ignore_index=True)
    return data.dropna(subset=FEATURE_COLUMNS).reset_index(drop=True)


def latest_features(history: pd.DataFrame, *, is_rare: int, requires_prescription: int, low_stock_threshold: float, current_stock: float | None = None) -> dict[str, float]:
    """Feature vector for the most recent day, optionally replacing stock with the live inventory count."""
    if len(history) < MIN_HISTORY_DAYS:
        raise ValueError(f"At least {MIN_HISTORY_DAYS} days of history are required, got {len(history)}")
    feats = series_features(history, is_rare=is_rare, requires_prescription=requires_prescription, low_stock_threshold=low_stock_threshold)
    row = feats.iloc[-1].copy()
    if current_stock is not None:
        row["closing_stock"] = float(current_stock)
        row["days_of_cover"] = min(float(current_stock) / max(float(row["demand_mean_7"]), 0.1), 365.0)
        row["stock_vs_threshold"] = float(current_stock) / max(float(low_stock_threshold), 1.0)
    values = {c: float(row[c]) for c in FEATURE_COLUMNS}
    if any(np.isnan(v) for v in values.values()):
        raise ValueError("History is too sparse to compute features")
    return values


def demand_shape(demand: np.ndarray) -> np.ndarray:
    """Scale-free 28-day demand pattern for similarity search: demand divided by its own mean."""
    window = np.asarray(demand[-LOOKBACK_DAYS:], dtype=float)
    if len(window) < LOOKBACK_DAYS:
        raise ValueError(f"{LOOKBACK_DAYS} days of demand are required for pattern matching")
    return window / max(window.mean(), 0.1)
