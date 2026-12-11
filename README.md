# Smart Medicine Availability & Emergency Locator

A centralised healthcare-resource discovery platform. People can find which nearby pharmacies report stock of a medicine (including rare ones), which blood banks report units of a blood group, and which hospitals report free emergency beds. A machine-learning service estimates the risk that a medicine will run short.

> **Disclaimer:** this is an availability discovery and information system, **not** a medical diagnosis or treatment system. All availability is *reported by facilities* and must be confirmed directly with them. Shortage predictions are estimates, not guaranteed outcomes.

## Project status

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, project setup, schema, migrations, seed data | ✅ Done |
| 2 | Authentication, roles, protected routes, role dashboards, user management | ✅ Done |
| 3 | Medicine catalogue, inventory CRUD, search, freshness | ✅ Done |
| 4 | Maps, nearby search, Haversine, rare medicine locator | ✅ Done |
| 5 | Blood and emergency bed modules | ✅ Done |
| 6 | ML pipeline (Random Forest, baseline, KNN) + FastAPI inference | ✅ Done |
| 7 | Admin dashboard, approvals, notifications, audit logs | ✅ Done |
| 8 | Full test suite incl. Playwright E2E | ✅ Done |
| 9 | Documentation and deployment guides | ✅ Done |

## Repository layout

```
smart-medicine-locator/
├── backend/            Express 5 + TypeScript REST API, Prisma ORM
│   ├── prisma/         schema.prisma, migrations/, seed.ts, seed-data/
│   ├── src/            app.ts, server.ts, config/, lib/, middleware/, modules/, docs/
│   └── tests/          Vitest + Supertest (unit + DB integration)
├── frontend/           React 18 + Vite + TypeScript + Tailwind
│   └── src/            components/, pages/, services/, lib/, types/
├── ml-service/         FastAPI + scikit-learn shortage-prediction service
│   ├── app/            API (inference)
│   ├── training/       feature engineering + training pipeline
│   ├── models/         trained artefacts (joblib, metrics.json)
│   └── tests/          pytest
├── e2e/                Playwright end-to-end tests (isolated ports + test DB)
├── database/           setup-local.sql (creates DBs + least-privilege user)
├── docs/               architecture, ER diagram, ML model card, testing, deployment, user guide
├── docker-compose.yml  full stack (see docs/deployment.md)
└── .github/workflows/  CI: backend (MySQL service), frontend, ML
```

See [docs/architecture.md](docs/architecture.md) and [docs/er-diagram.md](docs/er-diagram.md).

## Prerequisites

* Node.js 20+ (developed on Node 24) and npm
* Python 3.11+ (developed on 3.12)
* MySQL 8.0.16+ (CHECK constraints need 8.0.16 or later)

Everything runs locally with no paid services.

## Local setup

All commands are run from the repository root unless noted.

### 1. Database

Create the development + test databases and the `sml_app` user (asks for your MySQL **root** password):

```powershell
mysql -u root -p -e "source database/setup-local.sql"
```

On Windows, if `mysql` is not on your PATH, use the full path, for example `& 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe' -u root -p -e 'source database/setup-local.sql'`.

### 2. Backend

```powershell
cd backend
copy .env.example .env        # then set JWT_SECRET to a long random value
npm install
npm run db:migrate            # applies prisma/migrations
npm run db:seed               # loads demo data (wipes existing rows)
npm run dev                   # http://localhost:4000  (Swagger: /api/docs)
```

### 3. ML service

```powershell
cd ml-service
python -m venv .venv
.venv\Scripts\activate         # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env
# Train the model (export the demand history from MySQL first):
cd ..\backend; npm run ml:export; cd ..\ml-service
python -m training.train      # writes models/shortage_rf.joblib, demand_knn.joblib, metrics.json
uvicorn app.main:app --reload --port 8000
```

Without a trained model the service still starts, and the app reports "No trained model found" instead of showing predictions.

### 4. Frontend

```powershell
cd frontend
copy .env.example .env
npm install
npm run dev                   # http://localhost:5173
```

Or start the API and the web app together from the root after `npm install` there: `npm run dev`.

## Tests

| Service | Command | Notes |
|---|---|---|
| Backend | `cd backend; npm test` | Migrates and re-seeds the separate `smart_medicine_locator_test` database. It never touches the dev DB. |
| Frontend | `cd frontend; npm test` | Vitest + Testing Library (jsdom) |
| ML | `cd ml-service; .venv\Scripts\python -m pytest` | pytest |
| End-to-end | `npm run test:e2e` (repository root, after `npm install`) | Playwright starts its own API, web and ML servers on ports 4100/5174/8100 against the **test** database. Set `ML_PYTHON` if your venv is elsewhere. |

The latest full run, with 186 backend, 47 frontend, 19 ML and 20 E2E tests all passing, is recorded in [docs/testing.md](docs/testing.md).

## Development-only demo accounts

All demo accounts share the password **`Demo@12345`** (override with `SEED_DEMO_PASSWORD` before seeding).
**These are for local development only. Never seed demo data or use these credentials in production.** The seed refuses to run when `NODE_ENV=production` unless `ALLOW_DEMO_SEED=true`.

| Role | Email |
|---|---|
| Administrator | `admin@demo.local` |
| Normal user | `user@demo.local` |
| Pharmacy owner (2 approved + 1 pending pharmacy) | `pharmacy@demo.local` |
| Hospital operator | `hospital@demo.local` |
| Blood bank operator | `bloodbank@demo.local` |

Additional owners/operators exist (`owner2..5@demo.local`, `hospital2/3@demo.local`, `bloodbank2@demo.local`, `user2@demo.local`) so that facilities are spread across accounts.

## About the demo data

* **Facilities are fictional.** All names start with "Demo". Coordinates are approximate neighbourhood-level points in Ahmedabad, chosen only so maps and distances look realistic. Every facility has `is_demo = true` and `location_verified = false`, and phone numbers follow an obviously fake pattern.
* **Medicines:** generic names and strengths are real compounds. **Brand names and manufacturers are fictional**, so no real product or company is misrepresented.
* **Demand history is synthetic** (`is_synthetic = true`). It is produced by a seeded, reproducible inventory simulation (`backend/prisma/seed-data/simulation.ts`): Poisson daily demand with seasonality, an (s, S) reorder policy, supplier delays and market-wide supply shocks. Stock-outs therefore come from the simulated dynamics, not random labels. This is what the Phase 6 model trains on.
* Some inventory rows are deliberately **stale** (last verified > 72 h ago) to exercise the freshness rules.

## Authentication and authorisation

* **Passwords** are hashed with bcrypt (`BCRYPT_ROUNDS`, default 10). Policy: 8-72 characters with an uppercase letter, a lowercase letter and a digit.
* **JWT** (HS256, fixed issuer/audience, `JWT_EXPIRES_IN`) is sent as `Authorization: Bearer <token>`. The SPA keeps only the token in `localStorage`; all data stays in MySQL.
* **Every request re-reads the user** from the database, so disabling an account or changing a role takes effect immediately, not when the token expires.
* **Role checks run on the server** (`authorize(...roles)` middleware). The frontend route guards only improve navigation.
* **ADMIN cannot be self-registered.** Request bodies are strict, so unknown fields such as `isActive` or `passwordHash` are rejected.
* **Login errors are generic** ("Invalid email or password") with similar timing for unknown emails. A disabled account is reported only after the correct password is given.
* **Login, registration and password change** have a stricter rate limit (`AUTH_RATE_LIMIT_MAX`).
* **Audit log:** registrations, profile and password changes, and admin activation/deactivation are recorded in `audit_logs`.

| Role | Dashboard route | Role-restricted endpoints |
|---|---|---|
| USER | `/dashboard/user` | (favourites and recent searches are open to every signed-in user) |
| PHARMACY_OWNER | `/dashboard/pharmacy`, `/owner/inventory`, `/owner/analytics`, `/owner/pharmacies/new` | `GET /api/pharmacies/mine`, `POST /api/pharmacies`, `/api/inventory/*` except search (own pharmacies only) |
| HOSPITAL_OPERATOR | `/dashboard/hospital`, `/operator/beds`, `/operator/blood`, `/operator/hospitals/new`, `/operator/blood-banks/new` | `GET /api/hospitals/mine`, `GET /api/blood-banks/mine`, `POST /api/hospitals`, `PUT /api/hospitals/:id/beds/:categoryId`, `POST /api/hospitals/:id/verify`, blood bank writes (own facilities only) |
| BLOOD_BANK_OPERATOR | `/dashboard/blood-bank`, `/operator/blood`, `/operator/blood-banks/new` | `GET /api/blood-banks/mine`, `POST /api/blood-banks`, `PUT /api/blood-banks/:id/inventory/:bloodGroup`, `POST /api/blood-banks/:id/verify` (own banks only) |
| ADMIN | `/admin`, `/admin/users`, `/admin/medicines` | `/api/admin/*`, `POST`/`PUT /api/medicines`, any pharmacy's inventory |

All endpoints are documented in Swagger at `http://localhost:4000/api/docs`.

## Medicine availability (Phase 3)

**Public pages:** `/search` (availability search), `/medicines/:id` (detail), `/pharmacies/:id` (pharmacy profile). Search needs no account; signed-in users can save pharmacies.

**Stock status** is derived on the server for every row (`backend/src/modules/inventory/stockStatus.ts`):

| Rule (in order) | Status |
|---|---|
| Last verified more than `STOCK_STALE_HOURS` (72 h) ago | `UNVERIFIED_STALE`: the quantity is **not** returned as confirmed stock |
| Marked unavailable, quantity 0, or batch past its expiry date | `OUT_OF_STOCK` |
| Quantity at or below the item's low-stock threshold | `LOW_STOCK` |
| Otherwise | `IN_STOCK` |

Rows verified between `STOCK_FRESH_HOURS` (24 h) and 72 h ago keep their status but are flagged "call to confirm". Batches expiring within 30 days are flagged.

**Search** (`GET /api/inventory/search`) matches name, generic and brand names (case-insensitive, partial) across approved pharmacies and active medicines only. It supports category, status, price-range, rare-only and radius filters. Relevance ranking: stock status, then text-match quality, then distance (Haversine, straight line), then freshness. Location comes from the browser's geolocation API or coordinates the user types in; it is never guessed. First-page searches are written to `medicine_search_logs`. Results refresh every 30 s.

**No substitution advice:** the detail page lists other products with the same generic name, under a notice that this is for information only and is not a substitution recommendation.

**Inventory management** (pharmacy owners for their own pharmacies; admins for any):
* Every create, update and verify runs in a transaction that also writes `inventory_history` and `audit_logs`.
* Updates lock the row (`SELECT … FOR UPDATE`) so concurrent edits record the correct previous quantity.
* Each change is classified (restock, quantity adjustment, price change, batch update, marked (un)available, verified).
* Saving or pressing "Confirm current" refreshes `last_verified_at`.
* In-app notifications: the owner gets `RESTOCK_NEEDED` when an item turns low or out of stock. Users who saved the pharmacy get `AVAILABILITY_CHANGED` when an item comes back in stock. No email or SMS is sent.

**Pharmacy registration** creates the pharmacy as `PENDING` with `location_verified = false` and notifies admins in-app. Changing coordinates later clears `location_verified`. Editing a `REJECTED` pharmacy resubmits it as `PENDING`.

**Analytics** (`/owner/analytics`) shows the stock summary, daily demand vs. units sold, top medicines and search interest. For demo pharmacies the demand series comes from the synthetic simulation and is labelled as such on the page.

## Maps and rare medicine locator (Phase 4)

**Pages:** `/nearby` (map and list of nearby facilities), `/rare` (browse rare medicines) and `/rare/:id` (locate one rare medicine). Search results (`/search`) have a list/map toggle, and pharmacy pages show a small map.

**Maps** use Leaflet with OpenStreetMap tiles, with attribution shown on every map. The map code is lazy-loaded, so pages without a map don't download it. For production traffic, follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) or switch to a commercial tile provider (one URL in `frontend/src/components/map/FacilityMapInner.tsx`).

**Location handling:**
* Location comes only from the browser's geolocation API (after the user grants permission) or from coordinates the user types in. Nothing is guessed, and no default location is assumed.
* The chosen location is kept in memory for the current visit and shared between pages. It is never written to `localStorage` or the URL.
* The API uses the coordinates for that request only. The exception is search logs, which store the coordinates of the search for demand analytics, as documented in Phase 3.
* Facility pins say "Map position not verified" unless an administrator has verified the location. All demo facilities are unverified.

**Distance:** the Haversine great-circle distance (`backend/src/lib/geo.ts`), labelled "straight line" in the UI because it is not road distance. `GET /api/locator/nearby` first narrows candidates with an index-friendly lat/lng bounding box (`boundingBox`), then filters and sorts by exact Haversine distance. A test compares the results with a brute-force scan.

**Rare medicine locator** (`GET /api/locator/rare/:id`):
* Searches only the exact medicine selected: no same-generic products, no alternatives (`substitutionPolicy` in the response).
* Pharmacies reporting confirmed stock (in stock or low) come first, nearest first. Stale and out-of-stock listings follow. Stale rows never show a confirmed quantity.
* With a location, the summary gives the nearest available pharmacy and cumulative counts within 5/10/25/50 km.
* Every lookup is logged as a `RARE` search, which feeds Phase 6 demand features.
* The page shows practical guidance: call ahead, carry the prescription, and ask your doctor about alternatives.

## Blood availability and emergency beds (Phase 5)

**Public pages:** `/blood` (search by blood group), `/beds` (search by ward type), `/blood-banks/:id` and `/hospitals/:id`. Each has a list/map view and works with or without a location. Hospitals and blood banks on `/nearby` now link to their detail pages.

**Blood (`GET /api/blood/search?bloodGroup=...`):**
* A blood group is required, and results show **only that group**. The app never suggests compatible groups; that is a clinical decision for the treating doctor and transfusion team.
* Counts are labelled "reported by the blood bank". Every response carries a disclaimer: availability does not guarantee issue, and blood is released only against a requisition after cross-matching.
* **No donor information exists in the system.** The schema stores only aggregate units per group, and operators are told not to put personal details in notes.
* Status per group: `AVAILABLE`, `LOW` (≤ `BLOOD_LOW_UNITS`, default 5), `NONE` (0 units) or `UNVERIFIED_STALE` (not verified within `BLOOD_STALE_HOURS`, default 24). For stale rows the public API returns `units: null`, so an old count is never shown as current.

**Beds (`GET /api/beds/search`):**
* Filter by ward type, emergency department and "free beds only"; sort by availability, distance, free beds or freshness.
* Status: `AVAILABLE`, `FULL` or `UNVERIFIED_STALE` (not updated within `BEDS_STALE_HOURS`, default 12). Stale rows return `availableBeds: null`.
* Every page shows that reported availability **does not guarantee admission**, plus a banner telling people in an emergency to call 112 (India) or go to the nearest emergency department instead of waiting.
* **Consistency** is enforced in three layers. The form blocks occupied > total. The API validates the same rule and computes `availableBeds` itself (clients never send it). MySQL CHECK constraints (`chk_beds_consistent`: occupied + available = total; non-negative counts) reject anything else, which the API maps to `400 INTEGRITY_VIOLATION`.

**Operator workflow:**
* `/operator/blood?bank=` lets an operator set units per group with an optional note, use "Confirm all unchanged" to re-verify every group, and page through the change history.
* `/operator/beds?hospital=` lets an operator set total and occupied beds per ward (free beds preview live), confirm all as unchanged, and see history.
* Updates lock the row (`SELECT … FOR UPDATE`), then write history and an audit log entry in the same transaction. A blood group dropping to LOW or NONE creates an in-app restock notification for the operator.
* Hospitals and blood banks are registered at `/operator/hospitals/new` and `/operator/blood-banks/new`. New facilities start as `PENDING` (admins are notified) and are hidden from public search until approved. Locations stay unverified. Changing coordinates later clears verification, and editing a rejected facility resubmits it.
* Hospital operators can register a blood bank linked to one of their own hospitals.
* Admins can see full counts on detail pages but do not edit stock through the operator screens.

## Shortage prediction (Phase 6)

**Pages:** `/owner/predictions` (pharmacy owners) and `/admin/predictions` (admins).

**Model:**
* A Random Forest estimates the chance that each medicine runs out within 7 days, from recent demand, searches, restocks and the live stock count.
* It is shown next to a days-of-cover baseline with hold-out metrics (ROC-AUC 0.847 vs 0.825, F1 0.451 vs 0.263 on the current training run).
* k-nearest neighbours is used only to show similar historical demand patterns and whether a stock-out followed.
* Full details are in the [model card](docs/ml-model.md).

**Flow:**
1. The backend collects the last 56 days of history from MySQL.
2. It calls the FastAPI service (`/predict/batch`, `/similar`).
3. It stores each result in `shortage_predictions` and writes an audit entry.
4. It sends an in-app `SHORTAGE_RISK` notification when medicines are high risk.

**Honesty rules:**
* Every page states that estimates are not guarantees and that the demo model is trained on synthetic data.
* Explanations are described as indicators, not causes.
* No substitutions are suggested.
* If the ML service is down, the API returns 503 and stores nothing.

**RBAC:** owners can run and read estimates only for their own pharmacies. In similar-pattern results, other owners' pharmacies appear as "Another pharmacy".

## Admin approvals, notifications and audit (Phase 7)

**`/admin/approvals`** is the queue for each facility type (pharmacies, hospitals, blood banks):
* Each review shows the submitted details, the owner and a map of the submitted pin.
* **Transitions** are enforced server-side:
  * PENDING → APPROVED or REJECTED;
  * APPROVED → SUSPENDED;
  * SUSPENDED → APPROVED.
* A rejected facility returns to PENDING only when its owner edits and resubmits it.
* Rejecting or suspending requires a reason, which the owner sees.
* Approved facilities appear in public search. Suspended and rejected ones disappear from it.
* **Location verification** is a separate admin action. Pins stay "unverified" until an admin checks them, and changing coordinates resets verification.

**Notifications** are in-app only, since no email or SMS provider is configured:
* approval decisions;
* restock alerts;
* availability changes for saved pharmacies;
* shortage risk;
* admin broadcasts from `/admin/broadcast` (all users or selected roles; links must be in-app paths).

**`/admin/audit`** is a read-only, filterable log:
* It covers registrations, stock, blood and bed updates, verifications, approvals, location checks, prediction runs, broadcasts and user status changes.
* Each change and its audit row are written in the same database transaction.

## Testing and deployment (Phases 8 and 9)

* [docs/testing.md](docs/testing.md): test strategy, commands and the last full run.
* [docs/deployment.md](docs/deployment.md): Docker Compose, managed-service deployment and a production checklist (secrets, no demo data, CORS, TLS, ML isolation, tile policy).
* [docs/user-guide.md](docs/user-guide.md): what each role can do.
* CI (`.github/workflows/ci.yml`) runs the backend suite against a MySQL service, plus the frontend tests and build and the ML tests.

## Configuration

Freshness thresholds and other settings are environment variables, validated at start-up by Zod (`backend/src/config/env.ts`). See `backend/.env.example` for the full list.

## Troubleshooting

* **`EPERM: operation not permitted, rename ... query_engine-windows.dll.node`** during `npm run build` or `prisma generate` on Windows: a running API dev server has the Prisma engine loaded. Stop `npm run dev`, then run the command again.

| Symptom | Fix |
|---|---|
| `spawn ... schema-engine-windows.exe ENOENT` from Prisma, or `ensurepip` failing while creating the venv on Windows | The project sits in a very deep folder and hits Windows' 260-character path limit. Move it to a shorter path (e.g. `C:\dev\smart-medicine-locator`), or enable long paths (`LongPathsEnabled` registry setting). As a stop-gap, point Prisma at the 8.3 short path of the engine with `PRISMA_SCHEMA_ENGINE_BINARY`. The backend test suite does this automatically. |
| `Access denied for user 'sml_app'` | Run `database/setup-local.sql` as root, and check `DATABASE_URL` in `backend/.env`. |
| `Invalid environment configuration` on start-up | The message lists each invalid variable; compare with `backend/.env.example`. |
| Landing page shows "Cannot reach the server" | Start the backend and check `VITE_API_BASE_URL` in `frontend/.env`. |
| `pip install` succeeds but `import sklearn` fails (missing files deep under `.venv\Lib\site-packages`) | Same Windows path-length limit: scikit-learn has very long internal paths. Create the venv in a short folder (e.g. `python -m venv C:\venvs\sml`), install `ml-service/requirements.txt` there, and use that interpreter (set `ML_PYTHON` for the E2E suite). |
| Shortage-risk page says "No trained model found" | Run `npm run ml:export` in `backend`, then `python -m training.train` in `ml-service`, then restart the ML service or `POST /model/reload`. |
| Shortage-risk page says the prediction service is unavailable | Start the ML service (`uvicorn app.main:app --port 8000`) and check `ML_SERVICE_URL` in `backend/.env`. |
