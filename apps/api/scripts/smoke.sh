#!/usr/bin/env bash
# The deploy guide's step-6 checks (Tech Stack doc), as one script with pass/fail per line.
#   bash scripts/smoke.sh http://localhost:8787
#   bash scripts/smoke.sh https://esapi-api-staging.<subdomain>.workers.dev
# The rate-limit check runs last because it uses up this IP's 20-per-minute budget.
set -u
B="${1:?usage: smoke.sh <base-url>}"
fails=0
check() { # name, expected, actual
  if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1 (expected '$2', got '$3')"; fails=$((fails + 1)); fi
}

check "health" '{"ok":true}' "$(curl -s "$B/health")"

# Same _seed must give byte-identical data (curl twice, compare).
a=$(curl -s "$B/v1/users?limit=2&_seed=42"); b=$(curl -s "$B/v1/users?limit=2&_seed=42")
check "users _seed=42 repeatable" "$a" "$b"
check "users returns data" "1" "$(echo "$a" | grep -c '"data"')"

check "unknown user -> 404" "404" "$(curl -s -o /dev/null -w '%{http_code}' "$B/v1/users/9999")"
check "404 is problem+json" "application/problem+json" \
  "$(curl -s -o /dev/null -w '%{content_type}' "$B/v1/users/9999")"

check "image 800x600 -> 200" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$B/v1/image/800x600")"
check "image is jpeg" "image/jpeg" "$(curl -s -o /dev/null -w '%{content_type}' "$B/v1/image/800x600")"
check "video Range -> 206" "206" \
  "$(curl -s -o /dev/null -w '%{http_code}' -H 'Range: bytes=0-99' "$B/v1/video/sample.mp4")"

sse=$(curl -sN --max-time 10 "$B/v1/stream/sse?count=3&interval=500")
check "sse sends 3 ticks" "3" "$(echo "$sse" | grep -c '^event: tick')"
check "sse ends with done" "1" "$(echo "$sse" | grep -c '^event: done')"

# Fresh session per run so the first call is always a MISS.
s="smoke-$RANDOM$RANDOM"
x1=$(curl -sI -H "X-Mock-Session: $s" "$B/v1/infra/cache/demo" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-cache"{print $2}')
x2=$(curl -sI -H "X-Mock-Session: $s" "$B/v1/infra/cache/demo" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-cache"{print $2}')
check "cache first call MISS" "MISS" "$x1"
check "cache second call HIT" "HIT" "$x2"

codes=""
for _ in $(seq 1 22); do codes="$codes $(curl -s -o /dev/null -w '%{http_code}' "$B/v1/status/200")"; done
echo "      status codes:$codes"
check "rate limit reaches 429" "1" "$(echo "$codes" | grep -c 429)"

echo "---- $fails failed"
exit "$fails"
