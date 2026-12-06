#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
API=${API_URL:-http://localhost:3001}
ID="evt_crash_$(date +%s)"

echo "Sending slow event ($ID)..."
curl -s -X POST "$API/webhooks" -H 'Content-Type: application/json' \
  -d "{\"eventId\":\"$ID\",\"type\":\"order.created\",\"data\":{\"orderId\":\"ORD-CRASH-1\",\"simulate\":\"slow:30\"}}"
echo

echo "Waiting for worker to claim it..."
sleep 2
./scripts/db.sh "select \"eventId\", status, \"lockedBy\", \"leaseExpiresAt\" from \"WebhookEvent\" where \"eventId\"='$ID';"

WORKER=$(docker compose exec -T postgres psql -U postgres -d webhook_processor -t -A -c "select \"lockedBy\" from \"WebhookEvent\" where \"eventId\"='$ID';" | tr -d '\r')
echo "Worker owning event: $WORKER"

if [ -z "$WORKER" ]; then
  echo "No worker claimed the event yet. Try again."
  exit 1
fi

echo "Killing $WORKER..."
docker kill "reliable-webhook-processor-${WORKER}-1" || docker kill "${WORKER}" || true

echo "Waiting for lease expiry + reclaim..."
sleep 35

./scripts/db.sh "select \"eventId\", status, \"attemptCount\", \"lockedBy\" from \"WebhookEvent\" where \"eventId\"='$ID';"
./scripts/db.sh "select \"attemptNumber\", \"workerId\", result, error from \"ProcessingAttempt\" where \"eventId\"='$ID' order by \"attemptNumber\";"

echo "Waiting for reclaimed attempt to complete..."
sleep 35

./scripts/db.sh "select \"eventId\", status, \"attemptCount\", \"lockedBy\" from \"WebhookEvent\" where \"eventId\"='$ID';"
./scripts/db.sh "select \"attemptNumber\", \"workerId\", result, error from \"ProcessingAttempt\" where \"eventId\"='$ID' order by \"attemptNumber\";"
./scripts/db.sh "select count(*) as processed_orders from \"ProcessedOrder\" where \"eventId\"='$ID';"
