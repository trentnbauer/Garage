# Administration and backups

## Operations

```sh
docker compose ps
docker compose logs --tail=100 app
docker compose restart app
```

## Who can get in

Setup asks **Who can get in?** and you can change it later in **Admin settings → Sign-in**.

- **Everyone signs in** (the default): each person has a PIN, and only an admin can add people.
- **Open on my home network**: anyone who can reach the address picks a name and goes straight in, or adds their own. Only admins need a PIN. Don't use this on a server that can be reached from the internet.

Garages set up before this question existed keep the setting they had. Many of those have sign-ins off, so check **Admin settings → Sign-in** if yours is reachable from outside your home.

## Inviting people

In **Admin settings → People**, add a person by name (and optionally an email address). Unless OAuth2 sign-in is on, Garage shows a one-time setup code that they use to create their PIN. The code works once and expires after 7 days. **Copy invite link** copies a link that opens a page saying who added them, where they choose a PIN and a colour. Once the link is used or has expired, it says so and leads to the sign-in screen. Send it to them privately: anyone who has the link can set that profile's PIN. **Setup code** and **Reset sign-in** on a person show a new code and link the same way. **Reset sign-in** also signs them out everywhere and clears their authenticator app, passkeys, linked accounts, API keys and calendar link, so use it if someone else may have got into their account. With OAuth2 enforced there is no new code, and linked accounts stay.

### Roles

Each person is an **Admin**, a **Member** or **View only**; pick it when you add them, or change it later with the role menu beside their name.

- **Admin**: everything a member can do, plus Admin settings (people, sign-in, AI, email, backups). Garage always keeps at least one admin.
- **Member**: can add and change cars, tasks, fill-ups, history, parts and photos.
- **View only**: can open and read everything, but can't change garage data. The add, log and Done buttons and a task's entry box are hidden, and the server refuses any change they try. They can still change their own profile, PIN, two-factor and notification settings. Ask AI is off for them.

## Mechanics

**Mechanics**, in the account menu (your name or avatar), is open to admins and members. It lists people who work on your cars but don't use Garage, for example a workshop or a mobile mechanic. They are names only: they can't sign in and get no notifications.

**Install Garage on this device**, also in the account menu, opens the browser's install prompt so Garage runs as an app in its own window. It is hidden once Garage is installed. Browsers without an install prompt (Safari, Firefox) show how to add Garage to the home screen instead.

- Assign a task to a mechanic like anyone else. When the task is completed, its service history entry is recorded as done by them (marked Workshop), not by whoever pressed Complete.
- When logging a service, **Done by** also lists your mechanics.
- Removing a mechanic takes them off the assign lists; history they did keeps their name.

## Sign-in activity

**Admin settings → Activity log** records successful sign-ins with their authentication method, client IP and browser-supplied device details. Garage keeps the latest 500 sign-in and CrowdSec events together. The log includes CrowdSec actions issued or first observed by Garage, and recent bans and unbans from the bundled Fail2Ban sidecar. Security activity is visible only to admins. Rebuild the Fail2Ban sidecar when upgrading to enable its activity feed. IP addresses use Garage’s trusted proxy configuration.

## Trip journal

If you also run [Trip](https://github.com/trentnbauer/trip), the road trip planner, enter its address in **Admin settings → Garage → Trip's address** (or set `TRIP_URL`). Every car then gets a **Trip journal** tab under **Logbook**, which opens Trip in a new browser tab showing the finished trips made with that car. Use the address people open in their browser, not one only the server can reach. People sign in to Trip separately and see only the trips they can open there.

## Nightly backups

Every Compose variant mounts the `garage-backups` named volume at `/backups`. Garage writes a compressed SQLite archive while the container is running, and keeps one copy of each attachment in `/backups/attachments`, shared by every archive, so manuals and photos aren't stored again each night. The default five-field CRON schedule is `0 0 * * *` (midnight). Set `TZ` in the Compose `.env` to choose the timezone. The default is UTC.

Open **Admin settings → Data → Server backups** to create an archive with **Backup now**, download, restore or delete archives, and configure the schedule. New installs keep the 14 newest backups; installs that already had backups keep them all until you set a limit. The size limit includes the shared attachments and never removes the newest backup. **Download** builds a complete archive with its attachments inside. Set either retention limit to zero to disable it. Garage prunes the oldest managed archives when saving settings and after scheduled or manual backups, until both the count and total compressed size limits are met.

Before a restore, Garage validates the selected archive and writes a separate pre-restore backup. Garage then restarts, restores accounts, data and attachments, and signs everyone out. The container's restart policy brings Garage back online. Backup schedule and retention settings live in the backup volume, so restoring an older database keeps the current backup policy. The pre-restore archive is kept through the restore and is subject to retention on the next scheduled backup or settings change. The previous database and attachments also remain on the data volume in the rollback directory reported in the container logs.

To keep copies elsewhere, use **Download**, or copy the whole backup folder: an archive on disk needs the shared attachments next to it. Use the same Compose file and project as your deployment.

```sh
docker compose exec app ls -lh /backups
docker compose cp app:/backups ./garage-backups
```

The archives contain account data and integration secrets. Back up your environment files separately.

## Manual backup

Stop Garage before copying its SQLite database and uploaded files. From the repository directory:

```sh
mkdir -p backups
docker compose stop app
docker compose run --rm --no-deps --user root --entrypoint tar app -C /data -czf - . > backups/garage-data.tar.gz
docker compose start app
tar -tzf backups/garage-data.tar.gz | head
```

Check each command succeeds, retain dated copies off-host, and test restoration. Back up .env separately and securely.

## Restore

Moving to a new server? The first setup screen can restore a backup you downloaded (see [First run](Technical-Reference.md#first-run)). To restore by hand instead:

Stop Garage, preserve the existing volume as a rollback copy, and restore into an empty /data volume. With a fresh Compose volume:

```sh
docker compose run --rm --no-deps -T --user root --entrypoint tar app -C /data -xzf - < backups/garage-data.tar.gz
docker compose up -d
```

Verify ownership, sign-in, vehicles and attachments. Do not run docker compose down -v unless intentionally deleting the data volume.

## Update

Back up first. Change GARAGE_IMAGE_TAG in .env to the desired published version, then run docker compose pull && docker compose up -d. Check health and logs. Database changes may require restoring a matching backup to roll back safely.

Garage checks its GitHub releases hourly. When a newer version is out, admins get a "Garage updates" notification in the bell, and by email if email is set up. Each admin can turn it off in Settings → Notifications. Admins also see a row above Last job on the home screen, "Garage x is out · you’re on y": tap it for what’s new and how to update, or × to hide it for a day.
