#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
API=${API_URL:-http://localhost:3001}
ID="evt_duplicate_$(date +%s)"

echo "Sending same eventId ($ID) 10 times in parallel..."
for i in {1..10}; do
  curl -s -o /tmp/dup_$i.out -w "%{http_code}\n" -X POST "$API/webhooks" \
    -H 'Content-Type: application/json' \
    -d "{\"eventId\":\"$ID\",\"type\":\"order.created\",\"data\":{\"orderId\":\"ORD-DUP-1\",\"customerId\":\"CUS-1\",\"simulate\":\"ok\"}}" &
done
wait

echo "Responses:"
for i in {1..10}; do echo -n "$i: "; cat /tmp/dup_$i.out; echo; done

sleep 2
echo
echo "Webhook events row count:"
./scripts/db.sh "select count(*) as webhook_events from \"WebhookEvent\" where \"eventId\"='$ID';"
echo "Processed orders row count:"
./scripts/db.sh "select count(*) as processed_orders from \"ProcessedOrder\" where \"eventId\"='$ID';"
./scripts/db.sh "select \"orderId\", \"eventId\", \"processedAt\" from \"ProcessedOrder\" where \"eventId\"='$ID';"
