#!/bin/sh
set -eu

mkdir -p /run/fail2ban /fail2ban/log /fail2ban/bans
chown 1000:1000 /fail2ban/log
# Create the file before Fail2Ban loads its jail. Garage (UID 1000) writes it.
if [ ! -e /fail2ban/log/auth.log ]; then
    touch /fail2ban/log/auth.log
    chown 1000:1000 /fail2ban/log/auth.log
fi
# The default log destination is a file. Use stdout for Docker logs.
exec fail2ban-server -f -x --logtarget STDOUT start
