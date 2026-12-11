# Architecture

```mermaid
flowchart LR
    subgraph Browser
        FE["React + Vite SPA<br/>TanStack Query · Leaflet · Recharts"]
    end
    subgraph Node["Backend (Express + TypeScript)"]
        MW["helmet · CORS · rate limit<br/>JWT auth · RBAC · Zod"]
        API["REST modules<br/>auth · medicines · inventory · locator · blood · beds<br/>predictions · admin ops · notifications · audit"]
        PR["Prisma ORM"]
    end
    subgraph Py["ML service (FastAPI)"]
        INF["/predict, /predict/batch (Random Forest)<br/>/similar (KNN)"]
        TR["training pipeline<br/>features · RF · baseline · KNN"]
        ART[("joblib model artefacts")]
    end
    DB[("MySQL 8")]
    OSM["OpenStreetMap tiles"]

    FE -- "HTTPS JSON /api/*" --> MW --> API --> PR --> DB
    API -- "HTTP JSON (private network)" --> INF --> ART
    DB -. "npm run ml:export (CSV)" .-> TR --> ART
    FE -- tiles --> OSM
```

## Key decisions

| Area | Decision | Why |
|---|---|---|
| Repo layout | Monorepo: `frontend/`, `backend/`, `ml-service/`, `database/`, `docs/` | One place for the project, each service deploys independently |
| API | Express 5 + TypeScript, modules per domain (`src/modules/*`) | Express 5 forwards async errors to the error handler |
| Validation | Zod for env vars and request bodies | One schema gives both runtime checks and TypeScript types |
| DB access | Prisma 6 with MySQL; CHECK constraints added in SQL | Typed queries, parameterised SQL (no injection), migrations |
| Response format | `{ success, data, meta? }` / `{ success: false, error: { code, message, details? } }` | Consistent handling in the frontend |
| Freshness | `last_verified_at` on every stock row + configurable thresholds (`STOCK_FRESH_HOURS`, `STOCK_STALE_HOURS`, ...) | Stale data is never shown as confirmed stock |
| Sync | TanStack Query polling + refetch on focus | Simple and honest: the data is as fresh as the last refresh |
| ML | Separate FastAPI service, called only by the backend | Python ecosystem for scikit-learn; the platform still works if the ML service is down |
| Roles | Single `role` enum on `users` | Each account has exactly one role in this domain |
| Demo data | `is_demo`, `location_verified = false`, `is_synthetic` flags | Simulated data is never presented as verified real-world data |
| Approvals | Every facility starts `PENDING`; admin transitions are enforced server-side (409 for illegal ones); rejections and suspensions need a reason | Nothing unreviewed reaches public search; owners learn why |
| Audit | `recordAudit()` writes in the same transaction as the change; the log is read-only in the API | Changes and their audit trail cannot drift apart |
| Notifications | In-app rows only (`notifications` table) | No email or SMS provider is configured, so the app never claims to send them |
| ML training data | The backend exports CSV; the ML service never holds DB credentials | Smaller attack surface; training is reproducible from a file |
| Prediction storage | Each run is stored in `shortage_predictions` with model version and inputs | Estimates are auditable and comparable across model versions |
| Testing | Vitest/Supertest on a separate test DB, pytest, and Playwright on isolated ports | Tests never touch development data |

## Request flow: shortage estimate

1. An owner clicks **Estimate all medicines**, which sends `POST /api/predictions/pharmacies/:id/run`.
2. The backend checks that the caller owns the pharmacy (or is an admin).
3. It loads the last 56 days of `medicine_demand_history` and the live inventory for each listed medicine.
4. It sends `POST /predict/batch` to the ML service. Items with too little history come back as per-item errors and are reported as skipped.
5. It stores the results and writes an audit row. If any result is HIGH, it sends a `SHORTAGE_RISK` notification to the owner.
6. If the ML service is unreachable, the API returns 503 and stores nothing.

See also [ml-model.md](ml-model.md), [testing.md](testing.md) and [deployment.md](deployment.md).
