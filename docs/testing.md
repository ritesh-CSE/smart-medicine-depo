# Testing

| Layer | Tool | Location | What it covers |
|---|---|---|---|
| Backend unit + integration | Vitest + Supertest | `backend/tests/` | Validation, RBAC on every module, auth, stock/blood/bed rules, DB CHECK constraints, row-locked updates, history + audit, approvals, predictions (ML client mocked), notifications |
| Frontend components/pages | Vitest + Testing Library (jsdom) | `frontend/src/**/*.test.tsx` | Forms and validation, disclaimers, stale-data handling, map/list views, prediction and approval UIs |
| ML | pytest | `ml-service/tests/` | No look-ahead in features, label construction, training artefacts, beats-chance check, API validation, 503 without a model, KNN exclusion |
| End-to-end | Playwright (Chromium) | `e2e/tests/` | Real browser against the real API, MySQL and ML service: public search, blood/beds, RBAC, registration, stock/bed/blood updates, model run, approval workflow, broadcast |

## Running

```powershell
cd backend;     npm test                      # uses smart_medicine_locator_test (migrated + re-seeded)
cd frontend;    npm test
cd ml-service;  .venv\Scripts\python -m pytest -q
# from the repository root (needs a trained model in ml-service/models):
$env:ML_PYTHON = "ml-service\.venv\Scripts\python.exe"; npm run test:e2e
```

* The E2E suite starts its own servers on ports **4100** (API), **5174** (web) and **8100** (ML). It reuses a running ML service on 8100 outside CI.
* The API server re-seeds the **test** database on start, so E2E runs never change development data.
* Backend tests and E2E tests share the test database: run them one after the other, not at the same time.
* The HTML report is written to `e2e/playwright-report/`.

## Last full run (2026-12-11, Windows 11, Node 24, Python 3.12)

| Suite | Result |
|---|---|
| Backend | 186 / 186 passed (14 files) |
| Frontend | 47 / 47 passed (14 files) |
| ML | 19 / 19 passed |
| E2E (Playwright, Chromium) | 20 / 20 passed |
| Frontend production build | succeeded |
