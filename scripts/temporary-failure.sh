#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
API=${API_URL:-http://localhost:3001}
ID="evt_temp_fail_$(date +%s)"

echo "Sending event that fails twice then succeeds ($ID)..."
curl -s -X POST "$API/webhooks" -H 'Content-Type: application/json' \
  -d "{\"eventId\":\"$ID\",\"type\":\"order.created\",\"data\":{\"orderId\":\"ORD-TEMP-1\",\"simulate\":\"fail_then_succeed:2\"}}"
echo

echo "Waiting for retries..."
sleep 8

./scripts/db.sh "select \"eventId\", status, \"attemptCount\", \"budgetAttempts\", \"lastError\" from \"WebhookEvent\" where \"eventId\"='$ID';"
./scripts/db.sh "select \"attemptNumber\", \"workerId\", result, error, \"startedAt\", \"finishedAt\" from \"ProcessingAttempt\" where \"eventId\"='$ID' order by \"attemptNumber\";"
