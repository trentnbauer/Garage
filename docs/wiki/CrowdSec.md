# CrowdSec

Optional integration with a CrowdSec Security Engine. To run the bundled engine, use `docker compose -f compose-crowdsec.yaml up -d`. Set `BOUNCER_KEY_garage` in `stack.env` to the key registered in your engine. If you used the key previously bundled in Compose, replace it in the engine and use the new key in `stack.env`.

Set it up in **Admin settings → Security → CrowdSec**: the LAPI URL, the bouncer key, trusted proxies, what happens when CrowdSec can't be reached, and failed sign-in logging. Changes apply straight away, and **Test connection** checks the URL and key. Or set these environment variables. You can still change them in Admin, but a restart puts the environment's value back:

- CROWDSEC_LAPI_URL=http://crowdsec:8080
- BOUNCER_KEY_garage: generate with cscli bouncers add garage
- CROWDSEC_LOG_AUTH=true
- CROWDSEC_TRUSTED_PROXIES: comma-separated exact proxy IPs, only if using your own reverse proxy. Garage's built-in Cloudflare tunnel needs nothing: Garage takes the visitor's address from `CF-Connecting-IP` for connections from this machine while the tunnel runs
- `CROWDSEC_FAILURE_ACTION` accepts `pass` (default), `ban` or `captcha`. **Captcha all** requires clients to pass Turnstile during an outage. A successful check is remembered for 24 hours. If either Turnstile key is missing, Garage blocks access during the outage.
- CROWDSEC_MACHINE_ID and CROWDSEC_MACHINE_PASSWORD: the machine login Garage uses to ban and unblock IPs (the bouncer key alone can only list them). With `compose-crowdsec.yaml` you set nothing: the stack makes the login on first start and keeps it in the shared `crowdsec-logs` volume, which Garage reads. Set these (or fill them in under Admin › CrowdSec) only to use your own login, from `cscli machines add garage-admin --password <pw>`. Without a machine login nothing bans: not failed sign-ins, floods or scanners, and “Sign in without Enter” can't be turned on, because it shows PIN lengths and relies on those bans
- CROWDSEC_BAN_AFTER=10: with the machine login set, Garage bans an IP for 24 hours itself after this many failed sign-ins (wrong PINs, codes, setup codes, passkeys or API keys) with no 15-minute break; 0 turns it off. Trusted proxies and 127.0.0.1/::1 are never banned, so list your reverse proxy (or 127.0.0.1 behind the Cloudflare tunnel) as a trusted proxy or every visitor shares one address that can't be banned.
- CROWDSEC_RATE_LIMIT=600: requests per IP per minute (0 turns it off). Past it the IP gets 429 for the rest of the minute, with or without CrowdSec; past 3× it, Garage bans the IP for 4 hours through the machine login.
- CROWDSEC_BAN_SCANNERS=true: requests for other apps' files (.env, .git, wp-admin, *.php…) get a 404, and 3 in an hour ban the IP for a day.
- TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY: optional, a Cloudflare Turnstile widget for your Garage hostname. With both set, the first time in a day an IP would be banned it is held for a captcha instead: its API calls get 403 until someone on it passes Turnstile, which clears its counts. Striking out again the same day, or 60 requests without solving it, is the ban. CrowdSec captcha decisions (type captcha) use the same check; without Turnstile they are let through as before.

Restart Garage after changing environment variables. Restrict direct access to Garage when using a proxy, and configure the proxy to overwrite or safely append X-Forwarded-For. Never trust arbitrary proxy addresses. Keep the bouncer key secret. Use TLS or a trusted private network for LAPI.

With `compose-crowdsec.yaml`, CrowdSec reads Garage's failed sign-ins with no setup: Garage writes each event as a JSON line to `auth.log` in a volume shared with the engine (`GARAGE_CROWDSEC_LOG_DIR`, with `CROWDSEC_LOG_AUTH` on), and the engine loads the log source, parser and scenario that Garage's image carries (Garage copies them into that volume at start, and the stack's CrowdSec service installs them before it starts), so the compose file needs no other files. Five failed sign-ins from one address within a minute raise a `garage/auth-bf` alert, and the default profile bans the address for 4 hours; Garage then answers it with 403. Garage starts first, because CrowdSec only reads a log file that already exists. If you ever recreate the shared volume or start CrowdSec on its own, restart CrowdSec so it picks the file up.

Check it with `cscli metrics show acquisition`: a row for `file:/var/log/garage/auth.log` appears once the first failed sign-in has been read, and `cscli parsers list` should list `garage/auth`. If the table is empty, CrowdSec has nothing to read and its console will say the engine hasn't received data. If you run your own CrowdSec, copy the three files in `docker/crowdsec/` into its `acquis.d`, `parsers/s01-parse` and `scenarios` folders, and share the log directory the same way.

Test with a disposable IP and cscli decisions add --ip IP --duration 2m. Confirm Garage returns 403, then remove the decision. Test failed sign-ins and inspect cscli metrics, alerts and decisions. Avoid banning your own management address.

The bouncer uses live decisions with a one-second cache and a one-second timeout. Only ban decisions are enforced. Logging and blocking can be enabled independently.

Turnstile is its own card at the top of Admin › Security, above the CrowdSec or Fail2Ban choice (you run one of those two, but the captcha serves either). Its fields are disabled individually when their corresponding environment variables are set. Edit the environment and restart Garage to change those values.

## Is CrowdSec getting data?

Admin › Security › CrowdSec shows three checks: when Garage last logged a failed sign-in for CrowdSec, whether the engine answers Garage's bouncer, and the last ban the engine raised from Garage's log (the engine's `garage/auth-bf` alerts, read with the machine login). CrowdSec's own “no data” warning is normal until the first failed sign-in. Garage can't see how many lines the engine has read: for that run `cscli metrics show acquisition` in the CrowdSec container.

The repository's `docker/crowdsec/test.sh` starts a real engine the way the compose file does and checks that it reads the log, bans repeated failures and accepts Garage's machine login. It runs on every pull request.

## Upgrading a stack made before the machine login

Change the `crowdsec` service once: set `entrypoint: ["/bin/bash", "/var/log/garage/config/start.sh"]` (replacing any inline entrypoint), mount `crowdsec-logs:/var/log/garage` without `:ro`, and redeploy. Garage copies `start.sh` into the volume on every start, so later changes to how CrowdSec is set up arrive with Garage's image and need no further compose edits. Admin › CrowdSec shows this hint while the machine login is missing.

## Status lights

Each card in Admin › Security has a light: **green** Active, **yellow** Active with issues, **red** Broken, **grey** Off. CrowdSec is yellow while the machine login is missing or failing or failed sign-ins aren't being logged, and red when the engine doesn't answer. Turnstile is green with both keys, yellow with only one, grey with none. Fail2Ban is green when its stack is the one running.
