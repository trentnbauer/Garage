# CrowdSec

Optional integration with a CrowdSec Security Engine. To run the bundled engine, use `docker compose -f compose-crowdsec.yaml up -d`. Set `BOUNCER_KEY_garage` in `stack.env` to the key registered in your engine. If you used the key previously bundled in Compose, replace it in the engine and use the new key in `stack.env`.

Set it up in **Admin settings → CrowdSec**: the LAPI URL, the bouncer key, trusted proxies, what happens when CrowdSec can't be reached, and failed sign-in logging. Changes apply straight away, and **Test connection** checks the URL and key. Or set these environment variables; each one locks its field in Admin:

- CROWDSEC_LAPI_URL=http://crowdsec:8080
- BOUNCER_KEY_garage: generate with cscli bouncers add garage
- CROWDSEC_LOG_AUTH=true
- CROWDSEC_TRUSTED_PROXIES: comma-separated exact proxy IPs, only if using a reverse proxy
- CROWDSEC_FAILURE_ACTION=ban: optional fail-closed mode; default is passthrough
- CROWDSEC_MACHINE_ID and CROWDSEC_MACHINE_PASSWORD: optional, from cscli machines add garage-admin --password <pw>; lets Admin › CrowdSec block and unblock IPs (the bouncer key alone can only list them)
- CROWDSEC_BAN_AFTER=10: with the machine login set, Garage bans an IP for 24 hours itself after this many failed sign-ins (wrong PINs, codes, setup codes or passkeys) with no 15-minute break; 0 turns it off. Trusted proxies and 127.0.0.1/::1 are never banned, so list your reverse proxy (or 127.0.0.1 behind the Cloudflare tunnel) as a trusted proxy or every visitor shares one address that can't be banned.
- CROWDSEC_RATE_LIMIT=600: requests per IP per minute (0 turns it off). Past it the IP gets 429 for the rest of the minute, with or without CrowdSec; past 3× it, Garage bans the IP for 4 hours through the machine login.
- CROWDSEC_BAN_SCANNERS=true: requests for other apps' files (.env, .git, wp-admin, *.php…) get a 404, and 3 in an hour ban the IP for a day.
- TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY: optional, a Cloudflare Turnstile widget for your Garage hostname. With both set, the first time in a day an IP would be banned it is held for a captcha instead: its API calls get 403 until someone on it passes Turnstile, which clears its counts. Striking out again the same day, or 60 requests without solving it, is the ban. CrowdSec captcha decisions (type captcha) use the same check; without Turnstile they are let through as before.

Restart Garage after changing environment variables. Restrict direct access to Garage when using a proxy, and configure the proxy to overwrite or safely append X-Forwarded-For. Never trust arbitrary proxy addresses. Keep the bouncer key secret. Use TLS or a trusted private network for LAPI.

Acquire Garage's Docker stdout in CrowdSec with label type: garage. Install the accompanying parser and scenario, then reload CrowdSec. Failed authentication events are JSON and contain only the source IP, type and timestamp. The scenario triggers after repeated failures; CrowdSec profiles determine the resulting decision.

Test with a disposable IP and cscli decisions add --ip IP --duration 2m. Confirm Garage returns 403, then remove the decision. Test failed sign-ins and inspect cscli metrics, alerts and decisions. Avoid banning your own management address.

The bouncer uses live decisions with a one-second cache and a one-second timeout. Only ban decisions are enforced. Logging and blocking can be enabled independently.
