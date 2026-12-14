<p align="center"><img width="150" src="web/public/garage-icon.svg" alt="description" /></p>

# Garage

A home for everything about your cars, from daily drivers to long-term projects.

*This project is coded by AI*

### Live demo: https://trentnbauer.github.io/Garage/

- **Service history and costs:** Log servicing, fuel and costs, and set reminders by date or distance.
- **Job board:** Run repairs and projects, with parts, labour and shipping costs, photos, notes and a diagnosis timeline for faults.
- **Tyre tracking:** Track tyre sets and tread depth (in mm or 32nds), with warnings when wear points to alignment or pressures.
- **Paperwork:** Keep documents, receipts and workshop manuals with each car, and forward receipts by email to have Garage file them.
- **Multiple users:** Share your garage with the people who work on your cars, and give a buyer or workshop a paperwork pack.
- **Notifications and integrations:** Connect it to what you already use: push alerts to Discord, ntfy or Home Assistant, reminders in your calendar, and an API for odometer readings, fill-ups and OBD-II fault codes.
- **Your data:** Self-host it with backups, passkeys and two-factor sign-in, plus optional AI help for repairs and receipts.

## Security

Garage holds your cars' paperwork and your household's sign-ins, so it's built to be exposed safely.

- **Sign-in:** PINs are salted and hashed (scrypt). Passkeys, authenticator-app codes, OAuth2/OIDC providers and Cloudflare Access are all supported, and two-factor can be required for admins, everyone, or just Admin settings.
- **Brute-force protection:** failed PIN, authenticator, setup-code and passkey attempts are rate-limited, and the bundled Fail2Ban and CrowdSec setups ban repeat offenders. An activity log records each sign-in with its method, IP address and device.
- **Roles enforced by the server:** admins, members and view-only people. A view-only person's changes are refused by the server, not just hidden in the interface.
- **Secrets stay server-side:** the AI key, SMTP password and Cloudflare tokens are never sent to the browser, and exporting the `.env` file can require a second factor.
- **Careful with outside input:** emailed-in paperwork is accepted only from people in your garage, and only when the mail passes SPF, DKIM or DMARC. Shared paperwork packs use private links.
- **Your data, your server:** everything lives in one data folder you control and back up. Nothing is sent to an AI provider unless an admin turns AI help on, and then only what each request needs.

Found a vulnerability? Please report it privately through the [security advisory form](https://github.com/trentnbauer/Garage/security/advisories/new). See [SECURITY.md](SECURITY.md).

## Screenshots

![Your garage](docs/screenshots/home.webp) ![A car at a glance](docs/screenshots/car.webp) ![The jobs board](docs/screenshots/jobs.webp) ![The logbook](docs/screenshots/logbook.webp)

![A job card: Brakes Fading](docs/screenshots/brakes-fading.webp)

[Explore the documentation](docs/wiki/Home.md)

## Why Garage?

Garage is built around jobs. Most car logbooks record what already happened: a service history, a fuel log, a reminder for the next oil change. That works for routine maintenance, but the tools I tried weren't powerful enough for jobs that take weeks, like chasing a fault, waiting on parts or rebuilding something over several weekends. So Garage works more like a ticketing or issue-tracking tool, with the logbook alongside it.

- **Numbered jobs:** Every job (#79) has a status (Backlog, Do next, On hold, In progress, Done), a priority, an owner and a target date. See them on a board or as a list.
- **Job history:** A diagnosis timeline for faults, an activity feed, @mentions, a checklist, photos, files and a whiteboard.
- **Linked jobs:** Link jobs to each other, even across cars: blocked by, sub-task of, related to, duplicate of. A job can also limit the car ("around town only", "not road-safe") until it's fixed.
- **Parts and costs:** Kept on the job. A shopping list collects parts across cars, and labour and shipping are tracked as costs, not parts.
- **Email in:** Forward a receipt with `#12` in the subject and it's filed on job 12.
- **Finishing a job writes the logbook:** Moving it to Done adds it to the service history and, for a scheduled job, sets the next due date.

## Garage compared with similar apps

How Garage's features compare with other self-hosted and paid vehicle logbooks. Last updated 14 December 2026, when tread depth in 32nds and a fuller API were added.

👑 = best of all 8 apps on that row · ✅ = full · 🟠 = partial · 🔴 = weak or missing

Hover over a 🟠 or 🔴 in the Garage column to see what is missing.

<table>
<thead><tr><th align="left">Feature</th><th><b>Garage</b><br><sub><a href="https://github.com/trentnbauer/Garage/releases/tag/v0.130.0">v0.130.0</a> · latest release</sub></th><th>Torq<br><sub>v1.33.2</sub></th><th>LubeLogger<br><sub>v1.7.5</sub></th><th>May / OdoDash<br><sub>May v0.50.0 · OdoDash version unverified</sub></th><th>MyGarage<br><sub>v3.11.3</sub></th><th>Mashina<br><sub>v1.18.1</sub></th><th>Hammond<br><sub>2022.07.06</sub></th><th>AUTOsist<br><sub>v8.4</sub></th></tr></thead>
<tbody>
<tr><td>Service history</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>Fuel log and economy</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td></tr>
<tr><td>Reminders by date and distance</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Engine-hour meters</td><td align="center" title="Garage only counts distance and dates. There is no engine-hour meter, so hour-based servicing (generators, tractors, boats) cannot be scheduled.">🔴</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Service plan or schedule import</td><td align="center">👑</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Cost reports and charts</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td></tr>
<tr><td>Repair/project board</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Parts and inventory</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Spec sheet</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Workshop manual library</td><td align="center">👑</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Vehicle lookup (VIN or catalogue)</td><td align="center" title="Details are typed in or filled from a photo or document. Garage cannot look up a VIN or a parts catalogue.">🔴</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Tyre sets and tread depth</td><td align="center">👑</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Insurance, rego and renewals</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Documents and attachments</td><td align="center">👑</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>Reading receipts and pump photos (OCR)</td><td align="center">👑</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td></tr>
<tr><td>Email receipts in</td><td align="center">👑</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>AI help</td><td align="center">👑</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Notification channels</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Calendar feed</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Home Assistant</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">👑</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>OBD2 / live telemetry</td><td align="center" title="An OBD-II adapter can post odometer readings and fault codes to the API, which become reminders and tasks. There is no live telemetry or built-in adapter support.">🟠</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">👑</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Automatic trip tracking (GPS)</td><td align="center" title="Garage does not track trips. Odometer readings are entered by hand or sent to the API.">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Sharing and roles</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td></tr>
<tr><td>Sign-in security</td><td align="center">👑</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td></tr>
<tr><td>API</td><td align="center" title="The API reads everything and can add odometer readings, fill-ups, history entries, tasks, task notes and tread depth, and mark reminders done. It cannot edit or delete saved data.">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td></tr>
<tr><td>Importing from other apps</td><td align="center">👑</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🟠</td></tr>
<tr><td>Export and reports</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>Public link or QR for a buyer or workshop</td><td align="center">👑</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Mobile app</td><td align="center" title="Garage is an installable web app with a phone layout, not a native iOS or Android app.">🟠</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Entering data offline</td><td align="center" title="Garage needs a connection to its server. Entries cannot be queued while offline.">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Languages</td><td align="center" title="The interface is in English only (issue #231).">🔴</td><td align="center">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td></tr>
<tr><td>Units and currency</td><td align="center" title="Distance and part units can be switched, and tread depth can be shown in mm or 32nds per person. Distance units and currency are set for the whole garage, not per person.">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>You own the data, with backups</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td></tr>
<tr><td>Price</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td></tr>
<tr><td>Still maintained</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
</tbody>
</table>

The apps compared:

- **Self-hosted:** Torq, LubeLogger, May / OdoDash, MyGarage, Mashina and Hammond.
- **Paid or hosted:** AUTOsist.

## Garage's gaps

- Engine-hour meters
- VIN or catalogue lookup
- Insurance and registration renewals as their own feature
- Offline entry and a native app
- Languages ([#231](https://github.com/trentnbauer/Garage/issues/231))
- Per-person distance units and currency (tread depth is already per person: mm or 32nds)
- Editing and deleting through the API (it can read everything and add readings, history entries, tasks and notes, but can't change what's saved)

## Notes

- Competitor scores are a desk-research snapshot based on public documentation, feature pages and pricing information; they have not been independently verified through hands-on testing. Features, limits and availability can vary by version, platform, region and subscription tier. Check each vendor's current documentation before relying on a score.
- A score describes the feature as publicly documented, not necessarily its depth, quality or ease of use. **Full**, **partial**, and **weak or missing** are comparative judgements, not vendor claims. 🔴 can mean weak support or no documented feature; it does not always prove that a product lacks it.
- 👑 marks the best-documented fit on a row in this comparison, not an objective product-quality award. These are editorial assessments and should be read with the research limitation above.
- **Garage import requirements:**
  - **Service book import:** requires AI help and a model that accepts images. It reads up to eight photos; entries are shown for review before saving.
  - **Service schedule import:** manual entry works without AI. Scanning photos or PDFs requires AI help. For PDFs, intervals not present in extractable PDF text are dropped; use page photos for scanned schedules.
  - **Torq, May / OdoDash and MyGarage files:** recognised from their export layouts with no AI; you review the rows before they are added. Mashina, Hammond and AUTOsist exports go through the generic file import below.
  - **Import from file (CSV/TSV/text):** works without AI. With AI enabled, Garage can map column names and infer date order/units; the provider sees the column names, first five rows and short categorical values, not the full file. With AI disabled or if AI cannot answer, Garage falls back to column-name matching, which may need correction.
  - **LubeLogger migration:** does not require AI. The Docker-volume route reads the database and attachments. The API route has different limitations: attachments require username/password authentication, and reminder repeat settings are not available from the API.
  - **Receipt and pump-photo reading:** depends on the configured AI provider/model and image quality. Treat OCR as assisted extraction, not guaranteed accuracy.
- These Garage features have not yet been validated end-to-end in a real deployment: AI-assisted column matching with representative exports; shared paperwork links through a live Cloudflare setup; and the 1.0 mm / 0.8 mm tyre-wear thresholds against real tyres. The tyre thresholds are starting values and may need tuning.
- **Still maintained:** ✅ if the app shipped a release or update between 14 December 2025 and 14 December 2026. Checked on 14 December 2026 against GitHub release dates (Torq 13 Dec 2026, LubeLogger 19 Nov 2026, May 12 Dec 2026, MyGarage 11 Dec 2026, Mashina 2 Dec 2026) and the App Store listing (AUTOsist 12 Aug 2026). Hammond's last commit was 30 January 2023, with no release since version 2022.07.06, so it is 🔴. Garage's latest release is v0.130.0, published 14 December 2026.
- **Version labels:** version numbers are the latest identifiable releases for the comparison snapshot dated 14 December 2026, not necessarily the versions originally installed or tested. Garage's label is its latest published release. OdoDash's version could not be independently verified; May's release is shown separately.
- Version references: [Torq releases](https://github.com/app-torq/torq), [LubeLogger roadmap](https://docs.lubelogger.com/Misc/Roadmap/), [May releases](https://github.com/dannymcc/may), [MyGarage releases](https://github.com/homelabforge/mygarage/releases), [Mashina releases](https://github.com/kosavan/mashina/releases), [Hammond README](https://github.com/akhilrex/hammond), [AUTOsist iOS listing](https://apps.apple.com/au/app/autosist-car-maintenance-log/id897916520) and [Android version history](https://appbrain.com/app/autosist-auto-maintenance-app/com.AutoSist.Screens).
- This is a point-in-time snapshot dated 14 December 2026, not a definitive buying guide. Recheck competitor products and Garage before relying on it.
