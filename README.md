<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.svg">
    <img alt="Garage: a home for everything about your cars, from daily drivers to long-term projects" src="docs/readme/hero-light.svg" width="100%">
  </picture>
</p>

<br>

<p align="center">
  <a href="https://trentnbauer.github.io/Garage/"><b>Live demo</b></a> ·
  <a href="docs/wiki/Home.md">Documentation</a> ·
  <a href="#why-garage">Why Garage?</a> ·
  <a href="#garage-compared-with-similar-apps">Compared with similar apps</a>
</p>

<p align="center"><sub>This project is coded by AI.</sub></p>

<br>

- **Service history and costs:** Log servicing, fuel and costs, and set reminders by date or distance.
- **Job board:** Run repairs and projects, with parts, labour and shipping costs, photos, notes and a diagnosis timeline for faults.
- **Workshop:** Keep your tools, spare parts and shop consumables (WD-40, brake cleaner, car wax) in one place, by location and barcode. Type a tool's model number and AI fills in its specs, such as an impact wrench's torque; paste a kit's contents or a page from a brand's site and AI sorts it into tools, keeping socket and spanner sets together; or email a receipt in and file its items straight to the workshop. Consumables running low go on the shopping list.
- **Tyre tracking:** Track tyre sets and tread depth (in mm or 32nds, to match your garage), with warnings when wear points to alignment or pressures.
- **Paperwork:** Keep documents, receipts and workshop manuals with each car, and forward receipts by email to have Garage OCR and file them.
- **Multiple users:** Share your garage with the people who work on your cars, and give a buyer or workshop a paperwork pack.
- **Notifications and integrations:** Connect it to what you already use: push alerts to Discord, ntfy or Home Assistant, reminders in your calendar, and an API for odometer readings, fill-ups and OBD-II fault codes.
- **Security:** Built-in Cloudflare tunnel, CrowdSec or Fail2Ban support, passkeys and two-factor sign-in, single sign-on, and roles for everyone.
- **Your data:** Self-host it with backups, plus optional AI help for repairs and receipts.
- **Search and offline:** Find any job, logbook entry, part, tool or note across every car with Ctrl+K, and keep logging with no signal: changes are sent when you're back online.
- **Safety recalls:** Check a car against the US NHTSA recall list and turn a recall into a task.
- **Sellers Pack:** Export the cars history into a sellers pack, which lists all work done on the car, including photos.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/home.webp" alt="Your garage"><br><br><sub><b>Your garage</b>: every car and what's due</sub><br><br></td>
    <td width="50%"><img src="docs/screenshots/car.webp" alt="A car at a glance"><br><br><sub><b>A car at a glance</b></sub><br><br></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/jobs.webp" alt="The jobs board"><br><br><sub><b>The jobs board</b></sub><br><br></td>
    <td width="50%"><img src="docs/screenshots/logbook.webp" alt="The logbook"><br><br><sub><b>The logbook</b></sub><br><br></td>
  </tr>
</table>

<br>

<p align="center"><img src="docs/screenshots/brakes-fading.webp" alt="A job card: Brakes Fading" width="100%"><br><br><sub><b>A job card</b>: diagnosis, checklist, parts and photos in one place</sub></p>

<br>

<p align="center"><a href="docs/wiki/Home.md"><b>Explore the documentation →</b></a></p>

<br>

## Why Garage?

Garage is built around jobs. Most car logbooks only record what already happened, which isn't enough for work that takes weeks: chasing a fault, waiting on parts, rebuilding something over several weekends. So Garage works like a ticketing tool, with the logbook alongside it.

- **Numbered jobs:** Each job (`#79`) has a status, priority, owner and target date, on a board or in a list.
- **Job history:** A diagnosis timeline, activity feed, @mentions, checklist, photos, files and a whiteboard (Excalidraw).
- **Linked jobs:** Link jobs across cars (blocked by, sub-task of, related to), and limit the car ("around town only", "not road-safe") until it's fixed.
- **Parts, costs and email:** Parts and costs stay on the job, and a receipt forwarded with `#12` in the subject is filed on job 12.
- **Tools for the job:** Ask AI on a job card for the parts and tools a job needs. It checks the list against your workshop: tools you already own start unticked, and the ones you're missing can go on the tool wishlist, a tab of the shopping list, in one tap.
- **Done writes the logbook:** Finishing a job adds it to the service history and sets the next due date.

## Garage compared with similar apps

How Garage's features compare with other self-hosted and paid vehicle logbooks. Last updated 18 December 2026, when Garage gained offline entry, background uploads and bulk edits.

👑 = best of all 8 apps on that row · ✅ = full · 🟠 = partial · 🔴 = weak or missing

Hover over a 🟠 or 🔴 in the Garage column to see what is missing.

<table>
<thead><tr><th align="left">Feature</th><th><b><a href="https://github.com/trentnbauer/Garage">Garage</a></b><br><sub><a href="https://github.com/trentnbauer/Garage/releases/tag/v0.157.5">v0.157.5</a> · latest release</sub></th><th><a href="https://docs.torq-app.tech">Torq</a><br><sub>v1.34.0</sub></th><th><a href="https://lubelogger.com">LubeLogger</a><br><sub>v1.7.5</sub></th><th><a href="https://github.com/dannymcc/may">May</a> / <a href="https://github.com/moshiur-hridoy/OdoDash">OdoDash</a><br><sub>May v0.51.0 · OdoDash v0.57.0</sub></th><th><a href="https://github.com/homelabforge/mygarage">MyGarage</a><br><sub>v3.12.0</sub></th><th><a href="https://kosavan.github.io/mashina/">Mashina</a><br><sub>v1.18.1</sub></th><th><a href="https://github.com/akhilrex/hammond">Hammond</a><br><sub>2022.07.06</sub></th><th><a href="https://autosist.com">AUTOsist</a><br><sub>v8.4</sub></th></tr></thead>
<tbody>
<tr><td>Service history</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>Fuel log and economy</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td></tr>
<tr><td>Reminders by date and distance</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Engine-hour meters</td><td align="center" title="Garage only counts distance and dates. There is no engine-hour meter, so hour-based servicing (generators, tractors, boats) cannot be scheduled.">🔴</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Service plan or schedule import</td><td align="center">👑</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Cost reports and charts</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td></tr>
<tr><td>Repair/project board</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Parts and inventory</td><td align="center" title="Parts on each job, plus a workshop of tools, spare parts and consumables with low-stock alerts, barcode scanning and a tool wishlist.">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Tool inventory</td><td align="center" title="Tools with make, model, specs (AI can fill them from the model number), location, barcode and who they are lent to; a tool wishlist; and AI on a job card checks the tools a job needs against what you own. No nested storage (box, drawer) or label printing, and no borrowed or missing status.">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Consumables and shop stock</td><td align="center" title="Garage-wide spares and consumables with counts, locations, barcodes, a low-stock mark that puts them on the shopping list, and items filed from an emailed receipt. Using one on a job does not take it off the count, and stock has no cost history.">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Spec sheet</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Workshop manual library</td><td align="center">👑</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Vehicle lookup (VIN or catalogue)</td><td align="center" title="A 17-character VIN fills in make, model, year and engine through NHTSA's free vPIC service. There is no parts catalogue lookup.">🟠</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Tyre sets and tread depth</td><td align="center">👑</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Insurance, rego and renewals</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Documents and attachments</td><td align="center">👑</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>Reading receipts and pump photos (OCR)</td><td align="center">👑</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Email receipts in</td><td align="center">👑</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>AI help</td><td align="center">👑</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Notification channels</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Calendar feed</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Home Assistant</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">👑</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>OBD2 / live telemetry</td><td align="center" title="An OBD-II adapter can post odometer readings and fault codes to the API, which become reminders and tasks. There is no live telemetry or built-in adapter support.">🟠</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">👑</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Automatic trip tracking (GPS)</td><td align="center" title="Garage does not track trips. Odometer readings are entered by hand or sent to the API.">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Sharing and roles</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td></tr>
<tr><td>Sign-in security</td><td align="center">👑</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td></tr>
<tr><td>API</td><td align="center" title="The API reads everything, searches workshop manuals, adds odometer readings, fill-ups, history entries, tasks, task notes and tread depth, marks reminders done, and edits or deletes history entries, tasks, reminders and parts.">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td></tr>
<tr><td>Importing from other apps</td><td align="center">👑</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🟠</td></tr>
<tr><td>Export and reports</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>Public link or QR for a buyer or workshop</td><td align="center">👑</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🔴</td></tr>
<tr><td>Mobile app</td><td align="center" title="Garage is an installable web app with a phone layout, not a native iOS or Android app.">🟠</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">🟠</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
<tr><td>Entering data offline</td><td align="center" title="Entries made without a connection are kept on the device and sent when it is back online.">✅</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">🟠</td><td align="center">🔴</td><td align="center">✅</td><td align="center">🔴</td><td align="center">🟠</td></tr>
<tr><td>Languages</td><td align="center" title="Translation-ready, with dates and numbers in your locale, but only English so far.">🟠</td><td align="center">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🟠</td></tr>
<tr><td>Units and currency</td><td align="center" title="Distance and part units can be switched, and tread depth follows the garage (mm for km, 32nds for miles). Nothing is converted between metric and imperial, and distance units and currency are set for the whole garage, not per person.">🟠</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">✅</td></tr>
<tr><td>You own the data, with backups</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🟠</td><td align="center">🔴</td></tr>
<tr><td>Price</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td></tr>
<tr><td>Still maintained</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">✅</td><td align="center">🔴</td><td align="center">✅</td></tr>
</tbody>
</table>

The apps compared:

- **Self-hosted:** [Torq](https://github.com/app-torq/torq), [LubeLogger](https://github.com/hargata/lubelog), [May](https://github.com/dannymcc/may) / [OdoDash](https://github.com/moshiur-hridoy/OdoDash), [MyGarage](https://github.com/homelabforge/mygarage), [Mashina](https://github.com/kosavan/mashina) and [Hammond](https://github.com/akhilrex/hammond).
- **Paid or hosted:** [AUTOsist](https://autosist.com).

## Garage's gaps

- Engine-hour meters
- Parts catalogue lookup
- Offline entry and a native app
- Languages: translation-ready, but only English so far ([how to add one](docs/wiki/Translating.md))
- Per-person distance units and currency

## Notes

- Scores for the open-source apps (Torq, LubeLogger, May, OdoDash, MyGarage, Mashina and Hammond) were checked against their source code on 14 December 2026; AUTOsist is closed source, so its scores rest on its public documentation, feature pages and store listings. None were checked by hands-on testing. Features, limits and availability can vary by version, platform, region and subscription tier. Check each vendor's current documentation before relying on a score.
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
- **Tools and consumables:** Torq has a full tool inventory (locations, units and compartments, QR labels, lent, borrowed and missing, tools linked to repairs) but no stock of consumables. LubeLogger's supplies and MyGarage's parts and supplies keep stock with costs and take it off when a record uses it; MyGarage works the count out from purchases and use. AUTOsist's parts inventory has stock counts, low-stock alerts and purchase orders, and its equipment tracking is not tool-specific, so it is 🟠 for tools. May and OdoDash list the parts and fluids a car needs, not stock on hand.
- **Still maintained:** ✅ if the app shipped a release or update between 14 December 2025 and 14 December 2026. Checked on 14 December 2026 against GitHub release dates (Torq 13 Dec 2026, LubeLogger 19 Nov 2026, May 13 Dec 2026, OdoDash 10 Dec 2026, MyGarage 11 Dec 2026, Mashina 2 Dec 2026) and the App Store listing (AUTOsist 12 Aug 2026). Hammond's last commit was 25 July 2022, with no release since version 2022.07.06, so it is 🔴. Garage's latest release is v0.138.0, published 14 December 2026.
- **Version labels:** version numbers are the latest identifiable releases for the comparison snapshot dated 14 December 2026, not necessarily the versions originally installed or tested. Garage's label is its latest published release. OdoDash is a fork of May with its own releases, so both are shown. Torq's main branch already has a fuel log and inspections that are not yet in a release, so they are not scored.
- Version references: [Torq releases](https://github.com/app-torq/torq/releases), [LubeLogger releases](https://github.com/hargata/lubelog/releases), [May releases](https://github.com/dannymcc/may/releases), [OdoDash releases](https://github.com/moshiur-hridoy/OdoDash/releases), [MyGarage releases](https://github.com/homelabforge/mygarage/releases), [Mashina releases](https://github.com/kosavan/mashina/releases), [Hammond README](https://github.com/akhilrex/hammond), [AUTOsist iOS listing](https://apps.apple.com/au/app/autosist-car-maintenance-log/id897916520) and [Android version history](https://appbrain.com/app/autosist-auto-maintenance-app/com.AutoSist.Screens).
- This is a point-in-time snapshot dated 14 December 2026, not a definitive buying guide. Recheck competitor products and Garage before relying on it.
