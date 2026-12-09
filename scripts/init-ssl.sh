#!/bin/bash
set -euo pipefail

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
EMAIL="${1:-${CERTBOT_EMAIL:-}}"
DOMAINS=(admin.propira.com api.propira.com demo.propira.com)

if [ -z "$EMAIL" ]; then
    echo "Usage: ./scripts/init-ssl.sh <email>"
    echo "Example: ./scripts/init-ssl.sh admin@propira.com"
    exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
    echo "❌ Error: docker is not installed or not in PATH."
    exit 1
fi

mkdir -p certbot_www

echo "🔐 Starting temporary Nginx on port 80 for ACME challenge..."
docker compose -f "$COMPOSE_FILE" stop nginx >/dev/null 2>&1 || true

TEMP_NGINX="propira_init_nginx"
docker rm -f "$TEMP_NGINX" >/dev/null 2>&1 || true

trap 'docker rm -f "$TEMP_NGINX" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$TEMP_NGINX" \
    -p 80:80 \
    -v "$(pwd)/nginx/init-cert.conf:/etc/nginx/conf.d/default.conf:ro" \
    -v "$(pwd)/certbot_www:/var/www/certbot" \
    nginx:alpine

sleep 2

DOMAIN_ARGS=()
for d in "${DOMAINS[@]}"; do
    DOMAIN_ARGS+=(-d "$d")
done

echo "📜 Requesting Let's Encrypt certificate for: ${DOMAINS[*]}..."
docker compose -f "$COMPOSE_FILE" run --rm --no-deps --entrypoint "" certbot \
    certbot certonly --webroot \
    -w /var/www/certbot \
    --cert-name propira.com \
    --email "$EMAIL" \
    --agree-tos \
    --no-eff-email \
    --expand \
    "${DOMAIN_ARGS[@]}"

echo "🧹 Removing temporary Nginx..."
docker rm -f "$TEMP_NGINX"

echo "✅ SSL certificate issued! You can now run: ./deploy.sh"
