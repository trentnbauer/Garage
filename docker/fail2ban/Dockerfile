FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends fail2ban \
    && rm -rf /var/lib/apt/lists/* \
    && rm -f /etc/fail2ban/jail.d/defaults-debian.conf
COPY garage-jail.conf /etc/fail2ban/jail.d/garage.conf
COPY garage-filter.conf /etc/fail2ban/filter.d/garage.conf
COPY garage-action.py /etc/fail2ban/action.d/garage.py
COPY start.sh /usr/local/bin/start-fail2ban
ENV TZ=UTC
ENTRYPOINT ["/bin/sh", "/usr/local/bin/start-fail2ban"]
