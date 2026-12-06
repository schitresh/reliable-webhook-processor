#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
API=${API_URL:-http://localhost:3001}
PREFIX="evt_slow_$(date +%s)"

echo "Sending 4 slow events (5s each)..."
for i in 1 2 3 4; do
  curl -s -X POST "$API/webhooks" -H 'Content-Type: application/json' \
    -d "{\"eventId\":\"${PREFIX}_$i\",\"type\":\"order.created\",\"data\":{\"orderId\":\"ORD-SLOW-$i\",\"simulate\":\"slow:5\"}}"
  echo
done

echo "Waiting 2s then showing in-flight attempts..."
sleep 2
./scripts/db.sh "select \"eventId\", \"workerId\", result, \"startedAt\" from \"ProcessingAttempt\" where \"eventId\" like '${PREFIX}%' order by \"startedAt\";"

echo "Waiting for completion..."
sleep 15
./scripts/db.sh "select \"eventId\", status, \"attemptCount\" from \"WebhookEvent\" where \"eventId\" like '${PREFIX}%' order by \"eventId\";"
./scripts/db.sh "select \"eventId\", \"workerId\", result, \"startedAt\", \"finishedAt\" from \"ProcessingAttempt\" where \"eventId\" like '${PREFIX}%' order by \"startedAt\";"
