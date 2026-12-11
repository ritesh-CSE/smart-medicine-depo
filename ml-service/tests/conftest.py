from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import pytest


def simulate(days: int = 120, series: int = 12, seed: int = 7) -> pd.DataFrame:
    """Small (s, S) inventory simulation, so stockouts follow from stock depletion like the seed data."""
    rng = np.random.default_rng(seed)
    rows = []
    start = pd.Timestamp("2026-01-01")
    for sid in range(series):
        base = rng.uniform(2, 15)
        s_min, s_max = base * rng.uniform(2, 5), base * rng.uniform(8, 14)
        stock, pending = int(s_max), []
        for d in range(days):
            restock = sum(q for t, q in pending if t == d)
            pending = [(t, q) for t, q in pending if t != d]
            opening = stock + restock
            demand = int(rng.poisson(base * (1.4 if 40 <= d < 60 else 1.0)))
            sold = min(opening, demand)
            stock = opening - sold
            if stock <= s_min and not pending:
                pending.append((d + int(rng.integers(2, 9)), int(s_max - stock)))
            rows.append(
                {
                    "pharmacy_id": 1 + sid // 4, "medicine_id": 1 + sid, "date": start + pd.Timedelta(days=d), "opening_stock": opening,
                    "units_demanded": demand, "units_sold": sold, "restock_quantity": restock, "closing_stock": stock,
                    "search_count": int(rng.poisson(base / 2)), "stockout": int(demand > opening), "is_rare": int(sid % 5 == 0),
                    "requires_prescription": int(sid % 2), "category_id": 1, "low_stock_threshold": int(s_min), "is_synthetic": 1,
                }
            )
    return pd.DataFrame(rows)


@pytest.fixture(scope="session")
def history() -> pd.DataFrame:
    return simulate()


@pytest.fixture(scope="session")
def trained_dir(tmp_path_factory, history) -> Path:
    from training.train import train

    root = tmp_path_factory.mktemp("ml")
    csv = root / "history.csv"
    history.to_csv(csv, index=False)
    train(csv, root / "models", window_days=7)
    return root / "models"
