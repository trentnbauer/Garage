# Docker installation

Install Docker Engine and the Compose plugin, then clone Garage:

```sh
git clone https://github.com/trentnbauer/Garage.git
cd Garage
cp .env.example .env
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

Open http://localhost:4000 on the Docker host. Follow the setup steps, or restore a backup from another Garage server. The example .env binds to loopback; set GARAGE_BIND_ADDRESS=0.0.0.0 for LAN access, with appropriate firewall and authentication controls. Use HTTPS for remote access and passkeys.

The image supports linux/amd64 and linux/arm64. Data persists in the garage-data named volume at /data. Nightly backups persist in the separate `garage-backups` named volume at `/backups`. The image supplies its own health check.

Choose one Compose file per Garage installation.

| Compose file | Services |
| --- | --- |
| `compose.yaml` | Garage |
| `compose-crowdsec.yaml` | Garage and [CrowdSec](CrowdSec.md) |
| `compose-fail2ban.yaml` | Garage and [Fail2Ban](Fail2Ban.md) |

For the sidecar stacks, pass `-f compose-crowdsec.yaml` or `-f compose-fail2ban.yaml` to each Compose command. The Fail2Ban sidecar builds from the checkout, so use a Git-backed stack in Portainer. Supply interpolation variables where Compose resolves them. Optional app environment variables can go in `stack.env`.

When switching variants, use the same Compose project name to keep the existing `garage-data` volume. Stop the old stack before starting the new one and keep its volumes. If switching to the basic stack, turn off any saved CrowdSec connection in Garage's Admin settings unless you still use an external engine.
