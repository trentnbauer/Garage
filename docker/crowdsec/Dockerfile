# CrowdSec with Garage's log source, parser, scenario and start script built in, so a compose file only names this image.
ARG CROWDSEC=crowdsecurity/crowdsec:v1.8.3
FROM ${CROWDSEC}
COPY acquis-garage.yaml garage-parser.yaml garage-bf.yaml start.sh /garage-crowdsec/
ENTRYPOINT ["/bin/bash", "/garage-crowdsec/start.sh"]
