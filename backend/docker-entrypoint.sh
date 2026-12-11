#!/bin/sh
set -e
# Apply pending migrations on every start (idempotent).
npx prisma migrate deploy

# Demo data is opt-in and loads only into an EMPTY database, because the seed replaces all rows.
# The seed itself refuses to run with NODE_ENV=production (unless ALLOW_DEMO_SEED=true): demo accounts
# must never exist in production.
if [ "$SEED_DEMO_DATA" = "true" ]; then
  if node -e "const {PrismaClient}=require('@prisma/client');const p=new PrismaClient();p.user.count().then(n=>process.exit(n===0?0:1)).catch(()=>process.exit(1))"; then
    echo "[entrypoint] empty database: loading demo data"
    npx prisma db seed
  else
    echo "[entrypoint] database already has users: skipping demo seed"
  fi
fi
exec node dist/server.js
