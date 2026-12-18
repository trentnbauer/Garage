#!/usr/bin/env bash
# Starts a real CrowdSec engine the way compose-crowdsec.yaml does, feeds it failed sign-ins in the format Garage writes, and checks that
# (1) it reads and parses them, (2) its scenario raises a ban, and (3) the machine login made for Garage works.
# Needs Docker and network access to pull the image. Usage: docker/crowdsec/test.sh [crowdsec image]
set -euo pipefail
image="${1:-crowdsecurity/crowdsec:v1.8.3}"
here="$(cd "$(dirname "$0")" && pwd)"
dir="$(mktemp -d)"; name="garage-cs-test-$RANDOM"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; docker volume rm "$name-conf" "$name-data" >/dev/null 2>&1 || true; rm -rf "$dir"; }
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; docker logs "$name" 2>&1 | tail -30 >&2 || true; exit 1; }
cs() { docker exec "$name" "$@"; }

# What Garage puts in the shared volume at start: the three files, start.sh, and an empty auth.log.
mkdir -p "$dir/config"; cp "$here"/*.yaml "$here/start.sh" "$dir/config/"; : > "$dir/auth.log"; chmod -R a+rwX "$dir"
docker run -d --name "$name" -p 127.0.0.1::8080 -e DISABLE_ONLINE_API=true -e CUSTOM_HOSTNAME=Garage \
  -v "$name-conf:/etc/crowdsec" -v "$name-data:/var/lib/crowdsec/data" -v "$dir:/var/log/garage" \
  --entrypoint /bin/bash "$image" /var/log/garage/config/start.sh >/dev/null
for _ in $(seq 60); do cs cscli lapi status >/dev/null 2>&1 && break; sleep 2; done
cs cscli lapi status >/dev/null 2>&1 || fail "the engine did not start"

# The machine login Garage will use: made by start.sh, readable in machine.json, and accepted by the engine.
for _ in $(seq 30); do cs cscli machines list 2>/dev/null | grep -q "garage " && break; sleep 2; done
cs cscli machines list 2>/dev/null | grep -q "garage " || fail "no machine login was registered for Garage"
pw="$(cs cat /var/log/garage/machine.json | sed -n 's/.*"password":"\([^"]*\)".*/\1/p')"; [ -n "$pw" ] || fail "machine.json has no password"
port="$(docker port "$name" 8080/tcp | head -1 | sed 's/.*://')"
# Garage's own client, as the app uses it: it must log in and read alerts (CrowdSec refuses a machine login whose User-Agent has no version).
repo="$(cd "$here/../.." && pwd)"
GARAGE_VERSION=1.2.3 LAPI="http://127.0.0.1:$port" PW="$pw" node --input-type=module -e "
import { crowdsec } from '$repo/server/crowdsec.js';
const cs = crowdsec(() => ({ enabled: true, lapiUrl: process.env.LAPI, machineId: 'garage', machinePass: process.env.PW }), fetch);
await cs.lastAlert('garage/auth-bf');
" || fail "Garage's machine login was refused"

# Six failed sign-ins from one address, sent again until the engine has opened the file (it only reads lines added after that).
now() { date -u +%Y-%m-%dT%H:%M:%S.000Z; }
for _ in $(seq 15); do
  for _ in 1 2 3 4 5 6; do echo "{\"type\":\"garage_auth_failed\",\"source_ip\":\"203.0.113.9\",\"timestamp\":\"$(now)\"}" >> "$dir/auth.log"; done
  sleep 3; cs cscli decisions list 2>/dev/null | grep -q 203.0.113.9 && break
done
cs cscli decisions list 2>/dev/null | grep -q 203.0.113.9 || fail "six failed sign-ins did not raise a ban"
# One failure from another address is not enough.
echo "{\"type\":\"garage_auth_failed\",\"source_ip\":\"198.51.100.4\",\"timestamp\":\"$(now)\"}" >> "$dir/auth.log"; sleep 5
cs cscli decisions list 2>/dev/null | grep -q 198.51.100.4 && fail "a single failed sign-in was banned"
cs cscli metrics show acquisition 2>/dev/null | grep -q "file:/var/log/garage/auth.log" || fail "the engine is not reading Garage's log"
echo "ok: the engine reads Garage's log, bans repeated failures, and accepts Garage's machine login"
