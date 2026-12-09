#!/bin/bash
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"

if ! command -v docker >/dev/null 2>&1; then
    echo "❌ Error: docker is not installed or not in PATH."
    exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
    echo "❌ Error: compose file '$COMPOSE_FILE' not found."
    exit 1
fi

if [ ! -f ".env" ]; then
    echo "❌ Error: .env file not found. Copy .env.prod.example to .env and fill in production secrets first."
    exit 1
fi

mkdir -p certbot_www

# Verify SSL certificates exist before starting nginx with HTTPS config
if ! docker compose -f "$COMPOSE_FILE" run --rm --no-deps --entrypoint "" certbot \
    test -f /etc/letsencrypt/live/propira.com/fullchain.pem >/dev/null 2>&1; then
    echo "❌ Error: SSL certificate not found at /etc/letsencrypt/live/propira.com/fullchain.pem."
    echo "👉 Run initial SSL setup first: ./scripts/init-ssl.sh your-email@propira.com"
    exit 1
fi

echo "🚀 [1/5] Pulling latest changes from git..."
git pull --ff-only

echo "🔨 [2/5] Building and updating containers ($COMPOSE_FILE)..."
docker compose -f "$COMPOSE_FILE" up -d --build

# Recreate nginx so single-file bind-mounted nginx/propira.conf picks up any updated inode.
if docker compose -f "$COMPOSE_FILE" config --services | grep -qx "nginx"; then
    docker compose -f "$COMPOSE_FILE" up -d --no-deps --force-recreate nginx
    docker exec propira_proxy nginx -t
fi

echo "📦 [3/5] Running backend database migrations..."
docker exec -i propira_backend python -c \
    "import asyncio; from app.db import engine; from app.db.migrations import run_all_migrations; asyncio.run(run_all_migrations(engine))"

echo "🩺 [4/5] Checking backend health..."
for i in $(seq 1 15); do
    if docker exec propira_backend curl -fsS http://localhost:8000/v1/health >/dev/null 2>&1; then
        break
    fi
    if [ "$i" -eq 15 ]; then
        echo "❌ Backend health check failed after 15 attempts."
        docker logs --tail 30 propira_backend
        exit 1
    fi
    sleep 2
done

echo "✅ [5/5] Deployment successful! Services status:"
docker compose -f "$COMPOSE_FILE" ps
echo ""
echo "🌐 Live Routes:"
echo "   - Admin CRM : https://admin.propira.com"
echo "   - API       : https://api.propira.com"
echo "   - Website   : https://demo.propira.com"
