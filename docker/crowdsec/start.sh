#!/bin/bash
# Starts CrowdSec for Garage: installs Garage's log source, parser and scenario, gives Garage a machine login, then runs CrowdSec as normal.
# Built into the garage-crowdsec image (docker/crowdsec/Dockerfile), which compose-crowdsec.yaml runs.
d=$(dirname "$0")
mkdir -p /etc/crowdsec/acquis.d /etc/crowdsec/parsers/s01-parse /etc/crowdsec/scenarios
cp "$d/acquis-garage.yaml" /etc/crowdsec/acquis.d/garage.yaml
cp "$d/garage-parser.yaml" /etc/crowdsec/parsers/s01-parse/garage-auth.yaml
cp "$d/garage-bf.yaml" /etc/crowdsec/scenarios/garage-bf.yaml

# The machine login lets Garage ban and unban IPs. Its password is made once and kept in the shared volume, readable only by Garage.
f=/var/log/garage/machine.json
if [ ! -s "$f" ]; then
  pw=$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')
  printf '{"id":"garage","password":"%s"}\n' "$pw" > "$f"
  chown 1000:1000 "$f"; chmod 600 "$f"
fi
pw=$(sed -n 's/.*"password":"\([^"]*\)".*/\1/p' "$f")
# Registered once the engine's database is up; --force sets the password again if the machine already exists.
( until cscli lapi status >/dev/null 2>&1; do sleep 3; done
  cscli machines add garage --password "$pw" --force -f /dev/null >/dev/null 2>&1 || cscli machines add garage --password "$pw" -f /dev/null >/dev/null 2>&1 ) &

exec /bin/bash /docker_start.sh
