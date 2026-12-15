# Fail2Ban

Use the Fail2Ban stack to block clients after repeated failed PIN, authenticator code, setup-code or passkey sign-ins, or API requests with a wrong, removed or viewer's API key. The bundled jail bans an IP for 24 hours after 10 failures within 15 minutes. Garage returns HTTP 403 to that client across the app.

Run from the Garage checkout after the image containing this feature has been published. If you pin `GARAGE_IMAGE_TAG`, select a release containing Fail2Ban support.

```sh
docker compose -f compose-fail2ban.yaml up -d --build
docker compose -f compose-fail2ban.yaml exec fail2ban fail2ban-client status garage
```

The sidecar has no network access. It reads a dedicated log containing only failure timestamps and client IPs. It writes expiring IP bans to a shared volume that Garage reads. Garage uses Fail2Ban for this stack even if a CrowdSec connection was saved earlier. Fail2Ban only covers Garage requests and does not enable the CrowdSec-dependent **Sign in without Enter** setting.

If traffic arrives through a reverse proxy, set `CROWDSEC_TRUSTED_PROXIES` in `stack.env` to the exact addresses of proxies that control the forwarded client IP chain. Garage uses that existing setting for both stacks. Garage's built-in Cloudflare tunnel needs no setting: Garage takes the visitor's address from `CF-Connecting-IP` for connections from this machine while the tunnel runs. Garage skips local loopback addresses and trusted proxy addresses when logging failures for this jail, so forwarded traffic needs the actual client IP to be available.

To remove a ban, substitute the client's IP in this command.

```sh
docker compose -f compose-fail2ban.yaml exec fail2ban fail2ban-client set garage unbanip 192.0.2.10
```

Fail2Ban's database persists in `fail2ban-state`. Garage data remains in `garage-data`, the same volume as the other variants in the same Compose project.

## Settings

Open **Admin settings → Security** and choose **Fail2Ban** to see the deployment status, jail defaults, trusted proxies, request rate limit and Turnstile settings. The provider toggle changes the settings view. Deploy the corresponding Compose stack to change which service Garage uses.

## Captcha before a ban

Configure both Cloudflare Turnstile keys under **Admin settings → Security → Fail2Ban → Captcha before a ban**, or set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in the app environment. Garage then gives clients held by the failed sign-in jail a captcha. Passing lets them retry sign-in. Another failed sign-in or too many requests without passing applies the remainder of the original ban. Manual Fail2Ban bans take effect immediately. Garage keeps captcha progress in memory for the current server run.

Rebuild the Fail2Ban sidecar when upgrading to the release with this feature so it can label new automatic bans for Garage.
