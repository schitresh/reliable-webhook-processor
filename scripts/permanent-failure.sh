#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
API=${API_URL:-http://localhost:3001}
ID="evt_always_fail_$(date +%s)"

echo "Sending always_fail event ($ID)..."
curl -s -X POST "$API/webhooks" -H 'Content-Type: application/json' \
  -d "{\"eventId\":\"$ID\",\"type\":\"order.created\",\"data\":{\"orderId\":\"ORD-FAIL-1\",\"simulate\":\"always_fail\"}}"
echo

echo "Waiting for retries to exhaust..."
sleep 15

./scripts/db.sh "select \"eventId\", status, \"attemptCount\", \"budgetAttempts\", \"lastError\" from \"WebhookEvent\" where \"eventId\"='$ID';"
./scripts/db.sh "select \"attemptNumber\", \"workerId\", result, error from \"ProcessingAttempt\" where \"eventId\"='$ID' order by \"attemptNumber\";"

echo
echo "To manually retry:"
echo "curl -s -X POST $API/events/$ID/retry"
