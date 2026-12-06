#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
API=${API_URL:-http://localhost:3001}
PREFIX="evt_burst_$(date +%s)"
COUNT=${1:-500}

echo "Sending $COUNT events..."
for i in $(seq 1 $COUNT); do
  curl -s -o /dev/null -X POST "$API/webhooks" -H 'Content-Type: application/json' \
    -d "{\"eventId\":\"${PREFIX}_$i\",\"type\":\"order.created\",\"data\":{\"orderId\":\"ORD-BURST-$i\",\"simulate\":\"ok\"}}" &
  if (( i % 50 == 0 )); then
    wait
    echo "sent $i/$COUNT"
  fi
done
wait
echo "All requests sent."

echo "Waiting for processing..."
sleep 15

./scripts/db.sh "select status, count(*) from \"WebhookEvent\" where \"eventId\" like '${PREFIX}%' group by status order by status;"
./scripts/db.sh "select count(*) as processed_orders from \"ProcessedOrder\" where \"eventId\" like '${PREFIX}%';"
