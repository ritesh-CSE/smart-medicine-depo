# Deployment guide

The stack has four parts:

* MySQL 8 database;
* Node API (`backend/`);
* static React build (`frontend/`), served by any web server or CDN;
* Python ML service (`ml-service/`), which must be reachable **only by the API**.

## Option A: Docker Compose (single host)

> The Dockerfiles and `docker-compose.yml` were written for this project but **were not built in the development environment, because Docker was not installed there**. Build and smoke-test them before relying on them.

```powershell
copy .env.docker.example .env      # then replace every value; generate JWT_SECRET with 48 random bytes
docker compose up -d --build       # db, ml, api (port 4000), web (port 8080)
```

* The API container runs `prisma migrate deploy` on every start.
* With `SEED_DEMO_DATA=true` **and** an empty database, the container loads demo data. The seed refuses to run with `NODE_ENV=production`.
* The ML service starts without a model and reports "No trained model found". To train it, export the data, train, and restart:

```powershell
docker compose exec api npx tsx scripts/export-training-data.ts /app/ml-data/demand_history.csv
docker compose exec ml python -m training.train --data /app/data/demand_history.csv
docker compose restart ml
```

## Option B: managed services

1. **Database:** any managed MySQL 8.0.16+ (CHECK constraints are required). Create the database and a user with privileges on that database only.
2. **API:** Node 20, run as follows.
   ```powershell
   npm ci
   npm run build
   npx prisma migrate deploy
   npm start
   ```
   Put it behind HTTPS.
3. **ML service:** run the following, on a private network or with a firewall rule that allows only the API host.
   ```powershell
   pip install -r requirements.txt
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
   Keep `models/` on persistent storage.
4. **Frontend:** build with `VITE_API_BASE_URL=https://api.example.org/api npm run build` and serve `dist/` with SPA fallback to `index.html` (see `frontend/nginx.conf`).

## Production checklist

* [ ] `NODE_ENV=production`; **no demo seed**; demo accounts absent. Check with `SELECT email FROM users WHERE email LIKE '%@demo.local'`, which should return no rows.
* [ ] Set `JWT_SECRET` to at least 48 random bytes, held in a secret manager and never committed. Rotating it signs everyone out.
* [ ] Database password is unique and the app user has least privilege. Automated backups are enabled and a restore has been tested.
* [ ] `CORS_ORIGINS` lists only the real web origin(s).
* [ ] TLS everywhere. The API sets security headers via Helmet; the web server sets `X-Frame-Options` and `nosniff`.
* [ ] Review rate limits (`RATE_LIMIT_*`, `AUTH_RATE_LIMIT_MAX`) for expected traffic. Behind a proxy, configure Express `trust proxy` so limits apply per client IP.
* [ ] The ML service port is not publicly reachable. `/model/reload` has no authentication by design and relies on network isolation.
* [ ] Map tiles: the public OpenStreetMap tile servers are not for heavy production use ([policy](https://operations.osmfoundation.org/policies/tiles/)). Switch the tile URL in `FacilityMapInner.tsx` to a provider you have terms with.
* [ ] Facilities are real and verified by administrators. Locations are verified before relying on maps.
* [ ] The ML model is retrained on real data and re-evaluated before showing shortage estimates to owners; otherwise keep the "synthetic data" notice.
* [ ] Only in-app notifications exist. Integrate an email/SMS provider only with consent handling, and update the README claims if you do.
* [ ] Monitoring: `GET /api/health` (API) and `GET /health` (ML) for uptime checks; collect logs centrally.
