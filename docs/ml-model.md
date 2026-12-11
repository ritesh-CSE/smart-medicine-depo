# Shortage prediction model card

## Purpose

Estimate, for one medicine at one pharmacy, the probability of **at least one stock-out day within the next 7 days** (`FORECAST_WINDOW_DAYS`). The estimate helps pharmacy owners prioritise reordering, and helps administrators see medicines at risk across pharmacies.

It is a decision aid, not a forecast of real supply. The model never recommends substitute medicines.

## Data

* **Source:** `medicine_demand_history`, exported by `npm run ml:export` (backend) to `ml-service/data/demand_history.csv`. The ML service never connects to MySQL; database credentials stay in the backend.
* **Demo data is 100% synthetic** (`is_synthetic = 1`). It comes from a seeded inventory simulation with Poisson demand, seasonality, an (s, S) reorder policy, supplier delays and supply shocks (`backend/prisma/seed-data/simulation.ts`). Metrics below describe how well the model learns those simulated dynamics, **not real-world accuracy**. Before any real use, retrain on genuine sales and stock records and re-evaluate.
* **Current training run:** 229 pharmacy × medicine series, 22,900 labelled rows. Test period starts 2026-11-07. Positive rate is 10.6% in train and 8.7% in test.

## Label

`label(t) = 1` if any day in `t+1 … t+7` is a stock-out (demand exceeded opening stock). Rows without a complete 7-day future are dropped.

## Features (computed by `training/features.py`, shared by training and serving)

All features at day *t* use data up to and including *t* only. A test asserts that truncating the future does not change past features.

| Feature | Meaning |
|---|---|
| `closing_stock` | Units on hand (live inventory count at prediction time) |
| `days_of_cover` | Stock ÷ 7-day average demand |
| `stock_vs_threshold` | Stock ÷ the pharmacy's low-stock threshold |
| `demand_mean_7`, `demand_mean_28`, `demand_std_28` | Recent demand level and variability |
| `demand_trend` | 7-day vs 28-day demand |
| `stockout_days_28` | Stock-out days in the last 28 |
| `restocks_28`, `days_since_restock` | Replenishment pattern |
| `search_sum_7`, `search_trend` | In-app search interest |
| `fill_rate_28` | Share of demand met |
| `day_of_week`, `month` | Seasonality |
| `is_rare`, `requires_prescription` | Medicine attributes |

At prediction time the backend sends the last 56 days of history and replaces the final day's stock with the **live inventory quantity**, so estimates react to the owner's latest stock update.

## Models

| Role | Model |
|---|---|
| **Main** | `RandomForestClassifier` (300 trees, max depth 12, min 5 samples per leaf, `class_weight="balanced_subsample"`, seed 42) |
| **Baseline** | Days-of-cover reorder rule: score = 7 / (7 + days of cover). It flags a shortage when stock covers less than the window. |
| **Similar patterns** | `NearestNeighbors` (Euclidean) over scale-free 28-day demand shapes (demand ÷ its own mean), sampled weekly. Used **only** to show similar historical patterns and whether a stock-out followed, never to produce the risk score. |

## Evaluation (chronological hold-out, threshold 0.5)

The split is by date. Training rows whose label window reaches into the test period are removed, so no future information leaks into training.

| Metric | Random Forest | Baseline |
|---|---|---|
| ROC-AUC | **0.847** | 0.825 |
| PR-AUC | **0.442** | 0.370 |
| Precision | **0.388** | 0.153 |
| Recall | 0.538 | **0.927** |
| F1 | **0.451** | 0.263 |
| Brier score (lower is better) | **0.097** | 0.281 |

The baseline catches more stock-outs but raises about 2,000 false alarms (2,036 false positives against the Random Forest's 337). The Random Forest ranks risk better on every threshold-free metric. After evaluation, the served model is refit on all labelled rows. `metrics.json` is regenerated on every training run, and the admin and owner pages show the live values.

**Most influential inputs:** stock vs threshold (24%), days of cover (21%), closing stock (15%) and days since restock (6%).

## Risk levels and actions

* **Risk level:** LOW below 0.35, MEDIUM from 0.35 to below 0.65, HIGH at 0.65 or above.
* **Restock urgency:**
  * IMMEDIATE: HIGH risk and under 3 days of cover.
  * SOON: HIGH risk, or MEDIUM risk with under 7 days of cover.
  * ROUTINE: any other MEDIUM risk.
  * NONE: LOW risk.
* **Explanations:** each estimate lists plain-language indicators, such as "stock covers 1.2 days" or "5 stock-out days in the last 28". These are ordered by the model's global feature importance. They describe the inputs; they are **not** causal explanations, and the UI says so.

## Limitations

* Trained on synthetic data; real demand has promotions, outbreaks, recalls and reporting gaps that the simulation does not model.
* Search counts reflect only this platform's users.
* A medicine needs at least 14 days of history (28 for pattern matching). Newer listings are skipped with a reason instead of being guessed.
* Probabilities from a class-weighted forest are relative risk scores, not calibrated frequencies.
* If the ML service is down, the API returns 503 and stores nothing. No fallback prediction is invented.

## Retraining

```powershell
cd backend;  npm run ml:export
cd ..\ml-service;  .venv\Scripts\python -m training.train
curl.exe -X POST http://localhost:8000/model/reload   # or restart the service
```
