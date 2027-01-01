# Technical reference

## Run it

```bash
docker run -d --name garage -p 3000:3000 -v garage-data:/data ghcr.io/trentnbauer/garage:latest
```

Then open http://localhost:3000. On first run Garage starts empty and walks you through [setup](#first-run).

Everything lives in `/data`: `garage.db` (SQLite) and `files/` (photos and documents). Back up that volume. The AI API keys, SMTP password and Cloudflare tokens are kept in `garage.db` and are never sent to the browser.

| Variable | Default | |
|---|---|---|
| `PORT` | `3000` | |
| `DATA_DIR` | `/data` | Where `garage.db` is kept |
| `TZ` | `UTC` | Time zone for email: digests and the monthly report go out from 7am, e.g. `Australia/Melbourne` |
| Admin settings | | Every admin setting can be set in the environment: `GARAGE_UNITS`, `TRIP_URL` (the address of [Trip](https://github.com/trentnbauer/trip), for the Trip journal tab), `AUTH_*` (including `AUTH_PASSKEYS`, `AUTH_OAUTH` and `AUTH_OAUTH_ENFORCE`), `OAUTH_*`, `AI_*`, `SMTP_*`, `EMAIL_*`, `TUNNEL_ENABLED` and the rows below. Admin settings → Export .env writes the full list from the running configuration. A variable that's set wins on every start; you can change it in the app until then |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | | Set up and run the Cloudflare tunnel on every start |
| `APP_HOSTNAME` | | The address the tunnel serves, e.g. `garage.example.com` |
| `ACCESS_EMAILS` | | Comma-separated emails or `@domains` Cloudflare Access lets in. Blank means public |
| `TUNNEL_TOKEN` | | Run a tunnel you made in the Cloudflare dashboard instead (routes and DNS are up to you) |

### Workshop document loading

Garage supports single HTTP byte ranges on authenticated file downloads, so PDF viewers can request part of a manual. The file endpoint advertises range support and keeps its private browser cache policy.

### Importing from LubeLogger

Admins open Admin settings → Data → Migrate from another app. Garage shows what it found before anything is imported, and running it again only brings in what's new.

- **Docker volume (everything):** mount LubeLogger's data folder (the one with `cartracker.db`) into Garage read-only, for example `- /path/to/lubelogger/data:/import/lubelogger:ro`, then scan `/import/lubelogger`. Garage reads the database, attachments and vehicle photos.
- **API:** Set `LUBELOGGER_API_URL` in Garage’s deployment environment to the exact trusted LubeLogger base URL (including any reverse-proxy subpath). Restart Garage and enter that same address in the importer. Redirects are rejected. Only configure a destination and DNS you trust; use HTTPS when crossing an untrusted network.  give LubeLogger's address and an API key or a username and password. Only a username and password can download attachments. Reminders come in without their repeat settings, because the API doesn't send them.

LubeLogger's distances and fuel have to be in the same units as the garage (kilometres and litres, or miles and gallons). Garage doesn't convert, so if they differ the import waits until the garage's units match.

### First run

On a server with no people yet, Garage offers three ways to start:

- **Start a new garage**: five steps. **Garage** picks a place and fills in the driver's side, distance, currency, fuel price and part units, which can each be changed. **Access** chooses whether everyone signs in or the garage is open on your home network (see [Administration](Administration.md#who-can-get-in)). **You** makes the admin account. **First car** and **People** can be skipped.
- **Restore a Garage backup**: pick one from the backup folder or upload one you downloaded. Garage restarts, then everyone signs in with the PIN they had before. This needs `BACKUP_DIR`, which the Docker image sets, and only works until someone has set the garage up.
- **Import**: from LubeLogger, another app's CSV or a paper service book. The setup steps come first. LubeLogger then takes the place of adding a first car; the other two open once a car is added. The service book needs AI help turned on.

Until the first account is made, anyone who can reach the server can set it up or restore a backup onto it, so do this before opening it to a wider network.

### Getting started

Home then shows a short list of what's left. Admins get **Finish setting up** (invites, last-service dates, a second sign-in step, reminder emails, and downloading a backup) and members get **Start here**. View-only people get a note instead. Each person can hide theirs, and it goes away by itself once everything is done.

A new person who can make changes is also asked which car they drive most and which part units they use. The main car is personal: Add fill-up and the + on Home start on it, and it can be changed in **Settings → App → Your main car**. The six-slide **quick tour** no longer opens by itself; replay it from **Settings → App → Help**.

### Theme

Garage has a dark and a light theme. Each person picks one in **Settings → App → Theme**: Dark (the default), Light, or System, which follows the device's own light or dark setting. The choice is saved on that device only, so a phone and a laptop can differ. In the light theme a custom accent colour is darkened as needed so it stays readable as text.

### Language

Each person picks a language in **Settings → App → Language**. **Automatic**, the default, follows the browser. The choice is saved on the account, so it applies on every device. It also sets the language of that person's emails and notifications, and of the server's error messages. AI answers come back in it. The paperwork pack asks which language to use when there's more than one. Once Garage has more than one language, an admin can also pick one when inviting someone (it sets their invite email and account), and for each push destination under **Admin → Email & push** (otherwise it follows the first admin). Ask AI's summaries of idle chats are written in the asker's language. Dates, numbers and money follow the browser's locale. Garage is in English only so far: see [Translating Garage](Translating.md) to add a language.

### Last job

The strip above the cars on Home (on a phone, the bar at the bottom) opens the job you last opened or changed, whichever is newer. It shows unfinished jobs on cars you still have, and is hidden until there is one. The arrow at its left end lists your recent jobs the same way, newest first: the last 3 on a computer, the last 5 on a phone. It shows only when there's more than one. Each person sees their own. Opening a job and changing it (notes, parts, moves) both count on every device you sign in on. In the recent-jobs list, the arrow keys, Home and End move between jobs, and Esc closes it.

### Search

**Search** on Home and every car page, or **Ctrl+K** (**⌘K** on a Mac) anywhere, finds anything in the garage: cars (by name, model, plate or VIN), jobs (titles, notes, steps and updates), logbook entries, parts, spares, consumables, tools (including their specs) and car notes, across every car. Every word you type must match. Results are grouped by kind, five of each, with matches in a title first; type more to narrow them. The arrow keys move, **Enter** opens and **Esc** closes. A part on a job opens the job; spares, consumables and tools open their Workshop tab. When nothing matches, **New task “…”** (or **Enter**) starts a new task with your search as its title. The same goes for **Add part** and Workshop’s **Add** buttons: they start with what you searched for.

### Working offline

Garage keeps working with no signal, in a shed or an underground carpark. Changes are kept on the device and an **Offline** pill beside the bell counts them. Once the server answers again (Garage checks when the device says it's back, and every 20 seconds), they're sent and merged with anything others changed meanwhile, and **Back online** says how many were saved. The app also opens with no signal, showing the garage as this device last saw it. Closing it while offline keeps the changes: they're sent the next time it opens with signal. Photos, files, AI help and lookups still need the server.

The copy is kept in the browser's storage for the person signed in. Signing out removes it, so a shared computer keeps nothing. Account and admin settings can't be changed offline.

### Safety recalls

A car's **Overview** has a **Safety recalls** card. **Check for recalls** asks the US NHTSA for recalls on the car's make, model and year; it needs all three in Car details. NHTSA names some models differently (it lists the MX-5 as *Miata*), so Garage tries the whole model name and then each word of it. The list is of **US-market campaigns only**: a car sold elsewhere may not be affected, so check with the maker. It also includes recalls of aftermarket parts sold for that car. Each recall can be **added as a task** (high priority, in Repairs, with the summary, risk, fix and NHTSA link in its note) or **dismissed**. **Check again** keeps those choices and marks recalls that are new since the last check.

### Logging from anywhere

The **+** at the bottom right of Home opens Fill-up, New task and Update odometer. From Home each one asks which car first when you have more than one. Inside a car, New task and Update odometer use that car; Fill-up from the car's **Log** button still asks, with that car already picked, because Garage often opens on the car you last looked at rather than the one you're filling. A task's assignee is the circle at the top right of the task: it opens a list with **Assign to me** first, everyone else below and a search box to find a person. **Add a car** is the button beside **Shopping list** at the top of Home (icons on a phone, or when the names don't fit), and asks for identity, registration (plate, rego expiry, insurance renewal) and the last oil, air filter and brake fluid changes. A last-service date starts that reminder from it; **Not sure** starts it from today.

**VIN lookup.** Add a car starts with an optional VIN. Paste a 17-character VIN and press **Look up** to fill in the make, model and year, plus the engine, gearbox and fuel system when known. In a car's **Details**, **Fill blanks from the VIN** fills only the empty fields, never what's already typed. Garage's server asks NHTSA's free vPIC service (vpic.nhtsa.dot.gov), so it needs internet access. vPIC knows cars sold in the US best, and many others from the big makers. Older chassis numbers that aren't 17 characters can't be looked up. Check what it fills in.

**New task** asks whether the job is done. **Already done — log it** saves straight to service history with its parts (the entry cost is the sum of the parts); **Still to do** puts it on the board. Repairs ask for a photo, what's happening and whether the car can still be driven; mods ask for the idea and a budget.

### Due items

Every Due row (Home, car Overview, Jobs → Reminders) has **Done** and **Open task**. A row says why it's stuck when its job is On hold or waits on a part that is Needed or Ordered. A reminder more than about a year overdue is probably a stale record: it shows "~N yrs", sorts last and offers **Set last service date**, which counts the next due from that date.

### Driving limits

A task can limit the car to **Around town** or mark it **Not road-safe** until it's fixed. The tag shows on the car card and pins the task to the top of its board column, even when the board is filtered to another lane. The car card's **Overdue** or **Due** pill opens the job card for that service, making one if there isn't one yet.

### Effort

A task's **Effort** chip says how hard the job is: **Low**, **Medium**, **High** or **Unknown** (the default). Jobs → **Filter → Effort** shows only tasks of one effort, on the board and in the list; **Unknown** finds the ones not rated yet.

### Parts and labour

A car's **Workshop → Parts** opens on Needed and Ordered parts; tap the status chips to show others (several at once) or **All**. **Search parts** finds a part by its name, part number, supplier, status or the job it belongs to; each word you type has to match, in any order. A search looks across every status, so the chips are dimmed until you clear it. **Add cost** (here, and on a job's Parts tab) records **Labour**, **Shipping** or **Fuel** as an amount on a job, not as a part: it has no part number, quantity or status, is listed under **Labour and shipping**, still counts towards the job's estimate and cost, and never appears on the Shopping list, in the Needed count or holds a job up. Choose the type at the top of Add part / Add cost; a part whose name starts with Labour, Shipping, Freight or Postage, or ends in Shipping, Freight or Postage (older data and receipt imports), is treated as a cost until you set its type to Part. In history entries and the paperwork pack, a cost shows as Labour, Shipping or Fuel instead of a part number. In the API, each part has `kind`: `labour`, `shipping`, `fuel`, `part`, or absent when it was worked out from the name.

**Parts on a job:** in a task's Parts list, **Add from parts list or spares** puts a part from the car's parts list (one that isn't on a job yet) on the task, or takes one of a spare off the shelf as In stock. Loose parts whose part number, or most of whose name, is in the job's title or description are offered under **These look like they belong here**: untick any that don't and choose **Add to this job**.

**Money on the board:** the To-do toolbar shows what's been spent on open jobs (parts with a price that aren't Needed), what's still to go against their estimates, and, in amber, how many parts have no price yet. A part without a price shows **No price** instead of $0.00 in parts lists and the Shopping list.

**Editing several jobs:** in the To-do **List** view on a desktop, **Edit several** lets you tick open jobs (the ones showing with your search and filters) and set their lane, type, priority or effort in one go.

**Finishing a job:** when a task goes to Done with parts that aren't Installed, Not used or Sold, Log service asks what happened to each one, and waits until they're all answered. **Installed** goes in the service entry. **Not used** stays on the task and its cost, but not in the entry or its cost. **Never bought** (offered for Needed parts) removes the part. Labour and shipping aren't asked about. A task finished through the API isn't asked.

**Bought, not used:** a part with the status **Not used** counts in the car's costs by itself, on the date the part was added, and is listed under **Bought, not used** in Costs. To set or clear it by hand, use Edit part. Selling it later counts the loss against what it cost instead.

**Selling a part:** in **Edit part**, set the status to **Sold** and enter what it went for (for all of the quantity) and when. Garage shows the profit or loss against what the part cost. A loss is added to the car's costs on the day it was sold, and a profit taken off. If the part's cost is already in a service history entry, only the sale price comes off, so nothing is counted twice. Other statuses are picked from a menu on the part's status pill; a Sold part's pill opens Edit part, and the API doesn't accept Sold.

### Workshop

A car's **Workshop** tab holds its **Parts** list and three lists kept for the whole garage, the same on every car:

- **Spares**: parts and fluids you keep for any car, such as engine oil, filters, bulbs and fuses. **Use on…** moves one to a car's parts list as In stock. When a reminder's job comes due (or you start it early), any of its parts that are on the shelf are taken from it and go on the job as **In stock**, marked From the shelf, instead of Needed, so they stay off the Shopping list. A spare matches by part number; when the spare or the reminder's part has none, by name, as long as the spare's **Fits** is blank or names the car (its nickname, model or make). Only a full quantity is taken: a reminder wanting 6 L with 5 L on the shelf still lists it as Needed. If the job is cleared without being done, the spares go back on the shelf.
- **Consumables**: things that get used up, shop supplies such as WD-40, brake cleaner, gloves, rags and car wax. Engine oil, coolant, brake fluid and other fluids that go into a car belong in **Spares**, with its other parts, so a reminder can take them. Change the count with **−** and **+**. Give an item a **Low at** number and it goes on the Shopping list by itself when the count falls to it or below; leave it blank and it never does.
- **Tools**: each tool's type, make and model number, specs, where it's kept and who it's lent to. With AI help turned on, **Look up specs** fills in the specs from the model number, such as an impact wrench's torque. These come from the AI's memory, not a web search, so they're marked with a sparkle and a dotted underline until you edit them: check them against the maker's page before relying on them. **Paste specs from a web page** takes a maker's or shop's spec table: copy the rows and paste them, and each line becomes a spec (name and value split by a tab, a colon or a wide gap; a spec with the same name is replaced). With AI help on, text without that layout is read by AI, which takes only what the text says.
- **Add several** on the Tools tab adds a pasted list at once, such as a tool kit's contents: one tool a line, as `Type: Name | Spec: value | Spec: value` (type and specs optional, lines starting with # skipped), with one location for them all. List a set, such as a drive size's sockets, as one tool with its sizes as specs. A `Model:` spec fills the tool's model number. With AI help on, paste raw text from a web page (a kit's contents, or your toolbag list from a brand's site) and tap **Sort it out with AI**: it sorts the text into tools, keeps sets together (single sockets, spanners, hex keys, bits or screwdrivers it lists one by one are merged into one set per type and drive size, marked **Set kept together**), and keeps model numbers, serial numbers and purchase dates. The tools then open on the **Review** tab, grouped by type: untick any you don't want, and tap one to edit its type, model, name and specs. A tool you already own (the same model number or name) starts unticked and says so. **Text** shows the same list as lines, and **Review** works on a list you typed too. Check the tools before adding them: the AI can misread the page.
- **Email a receipt in** and file its items to the workshop from the Paperwork inbox with **To workshop** (see Email-in under Configuration).

**Scan** reads a barcode with the camera, or takes one typed in or from a USB or Bluetooth barcode scanner. A barcode you've saved on an item opens that item; a new one starts a new item on the tab you're on, with the barcode filled in. Nothing is looked up online. The camera needs the page open over HTTPS. Browsers without a built-in barcode reader (Safari, Firefox) load one from cdn.jsdelivr.net the first time you scan.

#### Shopping list and tool wishlist

The **Shopping list** has two tabs. **To buy** lists parts marked Needed, grouped by supplier, and consumables running low. **Tool wishlist** lists tools you want: add one there, or from a job, where **Ask AI → Parts & tools** can suggest tools. A suggested tool you don't have is ticked to go on the wishlist, with the job it was for; one you already have, or have on the wishlist, says so and starts unticked. **Got it** moves a wishlist tool into your Tools. The same wishlist also shows under **Workshop → Tools**, below your tools, where you can add to it, remove a tool or mark it **Got it**.

### Vehicle costs

Open a car and choose **Logbook → Costs** to view its spending. This section is available when **Show total spend** is enabled. It leads with fuel economy, then the total cost broken down by Maintenance, Repairs, Mods, Insurance, Rego, Fuel and Other (fuel also as cost per km). Pick All time, one of the last three years, or an older year under **Older**.

When the car has sold parts, a **Sold parts** card lists each one with what it cost, what it sold for, and its **Profit** or **Loss**, with totals, for the year you're viewing.

### Fuel economy

Add fill-up is one screen: date, odometer, cost, fuel (or price per litre), grade, **Full tank** or **Partial**, how the car was driven, and notes. It's a full tank unless you pick **Partial**; for a full tank it shows the distance since the last full tank, the economy and the price per litre as you type. When the car has more than one, Garage first asks which car, on its own screen.

**Town and highway economy.** **Driving since the last fill-up** is **In town**, **Combined** (the default) or **Highway**, for the fuel you've just used, not the fuel going in. Once a fill-up is marked In town or Highway, the Fuel log shows **By driving**: the economy for each, worked out between full tanks. When partial fills in between were marked differently, that stretch counts as Combined. Fill-ups logged before this, or added by an import or the API, have none set and are left out of these figures; set it with the pencil in the Fuel log. The average economy still counts every fill-up.

### Odometer and fuel checks

Wherever you type an odometer reading (a fill-up, a log entry, editing an entry, finishing a job, Update odometer), Garage checks it as you type and says what looks wrong under the field:

- **Red stops the save.** A fill-up or Update odometer reading lower than the car's last reading, or a fill-up with 0.
- **Amber is a heads-up; Save still works.** A reading the same as another one (copied from the last entry?), a 0 on a log entry (leave it empty instead: an empty reading is saved as unknown and doesn't count toward distance reminders), and a jump too big to be real: more than 1,000 km (620 mi) a day, or more than 5,000 km (3,100 mi) at ten times the car's usual distance.
- **Back-dated entries** are compared with the readings either side of their date, not the latest one, so an entry lower than an earlier reading or higher than a later one gets an amber "Wrong date or reading?".
- **Fuel over the tank:** a fill-up more than 5% over the tank size in the car's Details (Fuel tank capacity) warns. With no tank size set, there's no check.

When you finish a job, the odometer starts at the car's current reading and is only checked once you change it.

Economy (L/100km or mpg) shows once a car has **two full-tank fill-ups**, marked **EARLY** because it comes from one tank's worth and may move; from the third full tank it's firm. Before two, the card shows your progress, with no estimate. Fuel cost per km shows at the same point, from two full-tank fill-ups, and never includes the purchase price.

### Tyres and tread depth

Car → Tyres keeps the car's tyre sets (summer, winter, track…) with the tyre, size, DOT date and where each is stored. **Fit** swaps a set onto the car today at the current odometer, and each set adds up the distance it has done. Fitting a set opens **Log tread depth** straight away, and until the set has a reading the page asks you to check its tread, so wear is measured from the day it went on. Only readings from the set's current time on the car count towards the chart, the distance left and the wear checks. A DOT date (week and year, such as 2423) shows the tyres' age: amber from 5 years, when they should be inspected yearly, and red from 10, when they should be replaced.

**Log tread depth** takes the inner, centre and outer groove of each tyre (inner is the side facing the engine), and the cold pressure if you like. The page shows the latest depths, a chart of every tyre's lowest groove over distance against the replace-soon and legal lines, and roughly how far until the lowest groove reaches the replace-soon line at the rate it has been wearing.

Garage reads the wear pattern on each tyre, measured from the first reading since the set went on, the last rotation or the last service history entry with "alignment" in its title, so tyres that started uneven aren't blamed. With only one reading, or two less than 1,000 km (600 mi) apart, it judges each tyre's shape and assumes it wore evenly from new.

- One edge worn 1.0 mm or more than the other, or one side of an axle worn 1.0 mm more than the other: **Wheel alignment check suggested**. **Make alignment due now** makes the car's wheel alignment reminder due today, with the reason in its notes, and adds the reminder from the template if the car has none. Logging the alignment in Service history starts the comparison again.
- The centre worn 0.8 mm more than both edges (too hard), or both edges 0.8 mm more than the centre (too soft or overloaded): **Check tyre pressures**.
- After rotating the tyres, tick **Rotated the tyres today** on the next reading, with the tyres in their new places. Wear is then judged from that reading.

**mm or 32nds:** depths are in the garage's own unit, the one you chose for it: **mm** when it counts in kilometres and **32nds of an inch** when it counts in miles. Garage never converts between metric and imperial: a depth is stored and shown as you typed it (`6` or `6/32` both mean 6 in a 32nds garage). The replace-soon and legal lines are 3 mm and 1.6 mm in a km garage, and 4/32 and 2/32 in a miles garage. If you switch the garage's units later, existing depths keep their numbers.

### Photo tags and repeat photos

Under each task photo, the tag button opens **When** (Before or After) and **Side**; tap a selected choice again to clear it. Sides read **Left / Right** or **Driver / Passenger**, as an admin sets in **Admin settings → Garage → Photo side tags**, with which side the driver sits on (right by default, as in Australia, New Zealand, the UK and Japan). A car with the seat on the other side can set its own: **Driver sits on the** under **Mechanical** in the car's **Details**. Tags are stored as left or right, so changing either setting relabels the tags already set. The photo viewer shows the tags, and Compare pairs a Before with an After from the same side first.

When you add a photo that's already on the car (the same file, in another task or the car's photos), Garage links the existing one instead of uploading a second copy and says where it was. If it's already on this task, it isn't added again. Garage spots repeats by a fingerprint of the file taken when it's added, so photos added before this check, and resized or edited copies, aren't matched.

### Photo viewer

Choosing a photo opens it full screen with a **close** button (or press Esc). When the photo belongs to a set (a task's photos, a diagnosis note's photos, the car's photos or an entry's attachments), arrows, thumbnails and the ← → keys move through the set, and the caption shows the task, its Before or After tag and the date. **Zoom** with the − / + buttons, by double-clicking, by pinching on a phone, or with the + − 0 keys; drag to look around a zoomed photo. When a photo is tagged Before or After and the set has one with the other tag, **Compare before and after** shows the pair side by side (stacked on a phone); the first Before pairs with the first After, and so on. On a phone, swipe for the next photo and swipe down to close.

### Editing a fill-up

Open a car’s **Fuel log** and choose the pencil next to the fill-up. You can edit the date, odometer, grade, volume, cost, notes, fill status and driving, or delete it. Garage updates the existing record and recalculates fuel-log totals and economy.

### Service history search

The search box in **Logbook → Service history** looks at an entry's title, notes, work done, checklist, attachment names and the parts used on it, including the parts of the task it was logged from (name, part number and supplier). Every word you type has to appear somewhere in the entry. Parts that match are listed under the entry with their part number.

### Registration and insurance paperwork

A car's **Details → Documents** keeps its current **Rego certificate**, **Roadworthy certificate**, **Insurance policy** and **Purchase receipt** (a PDF or a photo). The current rego, roadworthy and insurance papers are also shown, and open inside Garage, under **Registration** and **Insurance** on the same page. Uploading one adds an entry to the **history** (Registration, Inspection or Insurance) with the file attached, so the papers from earlier renewals stay there when the document is replaced. It doesn't change the expiry date or the reminder: set those, or mark the reminder done, as before. You can also email the papers in (see Email-in under Configuration) or file them from the Paperwork inbox.

### Importing from other apps' files

**Import from a file** (car Details, an empty Service history, or Add a car) recognises exports whose layout Garage knows from the apps' own code, and matches the columns itself, with no AI:

- **Torq:** its CSV export. The items of one service (same day and reading) become one entry; repairs, accessories and tyre swaps come across too. Parts, tyre sets and service plans aren't imported.
- **May and OdoDash:** the backup's `data.json` (unzip the backup first) or the JSON export. Fill-ups, expenses and maintenance events come across in the car's own units. A file with several vehicles asks which one to bring in.
- **MyGarage:** its service and fuel CSVs match by their column names, including the `(mi)` and gallons variants.

Anything else goes through the usual column matching. As always, you check the rows before they're added, and entries already in the history are unticked. Importing from LubeLogger is separate (see above); Mashina, Hammond and AUTOsist files aren't recognised yet, because their export layouts haven't been confirmed.

### Importing a service book

With AI help on, **Import from service book** reads the stamped pages of a car's service book. It is on the car's **Details** page, in **Service history** while the car has no service entries, and on the last step of **Add a car** (choose it under **Got the paperwork?** and it opens once the car is added). Take or choose up to 8 photos of the pages; AI reads each entry's date, odometer, what was done, cost, workshop and the items listed (it needs a model that can see images).

Everything read is shown for you to check before anything is saved: untick an entry, or fix its title, date, odometer or cost. Each entry also shows the car's reminders it probably did, guessed from its title and items (the reminder's name, its template's words, or an item on its checklist). Tap one to remove it, or add another with **+ Reminder…**. Entries are added to the history as "From the service book" and tick off their reminders, oldest first, so each reminder counts its next due date from its newest entry. A reminder's due date never moves earlier on import (for example one you set by hand that was never done); its entries are still linked.

Entries whose date is impossible, in the future or unreadable, or that have no description, are dropped. Odometer readings are taken to be in the car's units (a file in the other system is refused, not converted), and the car's odometer only moves up to the newest one.

### Importing a service schedule

**Import service schedule** turns the maker's maintenance intervals into reminders. It sits beside the service book import: on the car's **Details** page, in **Service history** while the car has no service entries, and on the last step of **Add a car**.

- **Type it in:** each item has a name and an interval in months, distance, or both (whichever comes first). Typing a template's name (the list suggests them) fills in the template's intervals if you haven't entered any.
- **Scan photos** (up to 8) or **Upload PDF** (with AI help on): AI reads the schedule and adds its items to the list. From a PDF, an interval whose numbers aren't in the PDF's text is dropped; a scanned PDF has no text, so photograph its pages instead. From photos there's nothing to check against, so check each one.
- **Matching templates:** each item is matched to a reminder template where one fits, by name or by a service template's words ("Engine oil and filter" is an Oil change). Check templates such as Tyre check only match by name. A matched item is added under the template's name with its checklist, using the schedule's intervals. Change or clear the match with **Template**.
- Items the car already has a reminder for are unticked. Due dates count from the last matching entry in the car's history, as with templates, and the reminders' notes say "From the service schedule".

### Importing from another app's file

**Import from a file** brings in a log exported from another app (Fuelly, Drivvo, aCar, Fuelio, a spreadsheet and so on). It's on the car's **Details** page, in **Service history** while the car has no service entries, and on the last step of **Add a car**. For LubeLogger, use [Importing from LubeLogger](#importing-from-lubelogger) instead: it brings files and reminders too.

- **Files:** CSV, TSV or any text file with a header row and one entry per line, separated by commas, semicolons or tabs. Up to 20 MB and 5,000 rows.
- **Matching the columns:** with AI help on, AI matches the file's columns to Garage's fields (date, odometer, type, description, cost, fuel added, price per litre or gallon, full tank or partial fill, notes) and works out the date order and units, whatever language the file is in. AI sees only the column names, the first 5 rows and the words used in short columns such as Type; the rest of the file stays in your browser. With AI help off, or if AI can't answer, Garage matches the columns by their names. Either way you can change any match.
- **Types:** when the file has a type column, each word in it (such as "Refuel" or "Abastecimento") is shown with the kind of entry it becomes; change any of them. Rows without a type are service history or fill-ups, as you choose. A fill-up with no description is called "Fill-up".
- **Units:** Garage doesn't convert between kilometres and miles or litres and gallons. The file's odometer and fuel units (set from the column names or by AI, and shown for you to change) have to match the garage's, or the import is refused with a note to change the garage's units first. With no total cost, a fill-up's cost is the price per litre or gallon times the fuel added.
- **Checking:** Garage lists the entries the file makes. Rows with no real date, a date in the future or no description are skipped. Entries the car already has (same kind, day and reading) are unticked, so importing the same file twice adds nothing twice. Untick anything else you don't want, then **Add**. Each entry's notes say which file it came from, and the car's odometer moves up to the newest reading.

### Sharing the paperwork pack

**Export paperwork** (on a car's **Details**) builds the handover pack for the next owner. **Open pack** and **Download .html** give you the file. In the service and repair history, each entry lists its receipts and photos by ID (A1, A2…) rather than showing them; they follow under **Receipts & attachments**, grouped under each entry's name and date, two pictures to a row, each with its ID. The pack prints in landscape. **Share link + QR** puts the same pack at a private link instead, for a buyer, a workshop or the sale listing:

- The link opens the pack for anyone who has it, without signing in. The address is long and random, so it can't be guessed; anyone you give it to can pass it on.
- **QR code** shows a code that opens the link, to print for the windscreen or add to a listing. **Download QR** saves it as an image.
- A link is a snapshot of the pack as it was when you made it, with the sections and privacy choices you picked. After changes, share again and turn the old link off.
- **Turn off** removes a link and its copy of the pack: anyone who opens it then sees that it's gone. Links also stop working if the car is removed. Every link for the car is listed under **Shared links**, with who made it and when.
- Members and admins can make and turn off links; view-only people see the list.
- The shared page can't reach the rest of Garage: it opens in its own sandbox, loads nothing from anywhere, and asks search engines not to index it.
- Links use the **App URL** (Admin settings → Cloudflare tunnel) when one is set, otherwise the address you're using. A link made on your home network only works there, so set the App URL or open Garage at its public address before sharing.
- **Cloudflare Access:** when Garage's tunnel has an allow list, Garage adds a second Access application for `<App URL>/p` that lets everyone through, so buyers aren't asked to sign in; the rest of Garage still needs the allow list. It does the same for `<App URL>/api/v1` and `<App URL>/api/files`, so scripts and apps can use the API without an Access sign-in; Garage still checks their API key. If you manage Access yourself, add a bypass for the `/p/`, `/api/v1/` and `/api/files/` paths.

### Sharing a job with a mechanic

**Share with a mechanic**, in an open job's **⋯** menu, makes a read-only copy of that one job, for a mechanic to carry on with or advise on. They don't need an account, and nothing they do changes the job.

- It shows the car, what's wrong, the summary, notes (oldest first), steps and parts, with your message at the top. The job's change log, Ask AI conversations (beyond the note each one leaves) and whiteboard are left out.
- Choose whether to include the **VIN and rego**, **Photos and files**, and **Costs** (off to start with). Attached receipts can show prices and your address, so switch **Photos and files** off if that matters.
- **Make a link** gives a private link to send, copy or show as a QR code. **Open to print** and **Download .html** give the same page as a file, for when the mechanic can't reach your Garage.
- Up to 70 MB of photos and files go in, pictures first. Anything that doesn't fit is named on the page as not included.
- Links work like the paperwork pack's above: anyone with the link can read it, it's a snapshot, and **Turn off** ends it. A job's links are listed in its own Share with a mechanic, and with the car's other links under **Export paperwork**, so they can still be turned off after the job is finished or deleted.

### Service history duplicates

Entries with the same type, title, date and odometer are tagged **Possible duplicate** in Service history (often an import plus a hand entry). Garage doesn't remove either: open one and delete it if it was logged twice.

### Job card layout

At the top of a job: the car, who added it and when, then the job number and title, with status, driving limit, priority and effort on a row below. Lane, area and target date fold out from the end of that row. Scroll down and the header shrinks to one line: the title (cut short if it's long), then the chips and the cost on the right. It grows again back at the top. The small header shows status, driving limit and priority in words (effort is left out) while the title keeps room beside them. When the chips don't fit, in either header, priority and effort shorten to **P:** and **E:** with their colour, and the driving limit to its icon; hover for the full text.

On a desktop, the left side has What's wrong, linked tasks, and tabs for **Parts**, **Steps**, **Photos & files** and, when the car has a manual, **Manual**. Steps shows a progress bar; a step's **+ spec**, **+ page**, **+ part** and × appear when you point at the row (on a phone, each step has one **⋯** menu with **Add spec**, **Link a manual page**, **Attach a part** and **Delete step**). **+ part** picks one of the job's parts for the step, shown on it as, say, *2× Copper washer*; a part marked **Single use** in Add or Edit part (crush washers, stretch bolts, cotter pins: new every time) shows in amber with *single use*. Nothing is matched by name.

When a job has open sub-tasks, or is blocked by open jobs, on the same car, and those have steps, Steps gets a switch: **This job** or **With linked jobs**. The combined list shows this job's steps, then each linked job's steps under its number and title with **Open ›**, each with its spec and part. Ticking a step there ticks it on that job and notes it in that job's feed. Related and Duplicate links aren't combined, and ticking every step completes nothing: each job still finishes with its own **Complete job**. The right side has the pinned note, the entry box and the notes. Each note shows its date on one line (hover for all of it), small photo thumbnails, and a **⋯** menu with **Edit**, **Pin**, **Change type** and **Delete entry**. When more than one person has written on the job, the author's picture sits at the right of each note (hover for the name).

On a phone, the job is one column with tabs: **Notes**, **Details** (What's wrong, status, driving limit, priority, effort, lane, area, target date, whiteboard and links), **Parts**, **Steps**, **Photos** and **Manual**. **Add update** floats at the bottom of the Notes tab and opens the entry box as a sheet; closing it keeps what you'd written. As you scroll, the header shrinks to one row: close, the title, a status dot, the driving-limit icon and the cost.

The **Manual** tab lists the manual pages the job cites, in its notes, description and steps, with **Open page** and a search of the car's manuals. Each step can link a manual page: **+ page** beside the step searches the manual, and × on the page removes it.

### Task updates

To attach a photo the task already has to a note (an observation, note and so on), use the picture button beside the camera in the entry box and tick one or more of the task's photos; they show under the entry, and stay there even if the photo is later removed from the task. The camera button adds new photos, videos and audio files.

**Video and voice notes.** The microphone button records a voice note: press it, talk, then press the timer to stop. The clip goes with the entry and plays in the feed. Recording needs microphone permission, and Garage must be opened over https (or on localhost). Videos added to an entry or under **Photos & files** show their first frame and play full screen. Videos and audio are uploaded as they are, without shrinking, up to 1 GB each. A proxy or tunnel in front of Garage may allow less: Cloudflare's limit is 100 MB on most plans. Ask AI only receives photos, not videos or voice notes. Whether a video plays depends on the browser: iPhone videos (HEVC `.mov`) may not play in Chrome on Windows or Android, and then the browser shows a blank player.

Web addresses in a note become links that open in a new tab. Each shows the page's title, which the Garage server fetches once and remembers until it restarts. When it can't get one (the site blocks it, or the server has no internet access), the link shows the site and the readable part of the address instead, for example *amazon.com.au › lowering 29536 1 compatible Mercedes*; hover for the full address. Garage only fetches titles from public addresses, never from your own network.

**Repairs:** a Repair entry records work that was done, so it has no done or planned status of its own.

**Unsent notes:** closing a job (×, Escape or tapping outside) with something typed in the entry box asks **Discard this note?** first; **Keep writing** is the default.

Automatic updates in a task's notes (moves, estimate, assignee, part status) are hidden by default. A line at the end of the notes says how many are hidden; **Show** brings them back (folded into one small line per run, such as *5 automatic updates · 4 part statuses, estimate*, which you click to open), and **Hide automatic updates** hides them again. The choice is remembered on this device.

**Every entry** shows its date, author, **Edit** and the ⋯ menu, whatever its type (AI, inspection and test entries can't be edited). **Change type** in the ⋯ menu turns an entry into an Observation, Test, Result, Repair or Note; turning one into a Test reads its measurement again. While you write a Note, the entry box may suggest a type (*This reads like a Test*) from words such as a measurement with a unit, *replaced* or *turned out*; **Make it a …** switches it, × dismisses it.

**Saving:** an open job saves itself about a second after each change to its details (title, status, priority, steps and so on); the footer shows **Saving…** and then **✓ Saved**. For 10 seconds after each save, **Undo** beside it puts back what that save changed (its feed and change-log lines come out too); it goes when you make another change or close the job. Notes, photos, files and parts added meanwhile stay. Notes, photos, files and the summary save as you add them. **Update job** saves and closes the job, leaving it open on the board; **×**, Escape and clicking outside close it too, and never lose a change. Changes you make to a job within a minute share one line in its feed and in the change log. Moving a job to Done still goes through **Complete job**, so that move waits as **Unsaved changes** until you save or close. A new task saves when you add it (Escape before then discards it). On a phone the status is an icon only.

### What's wrong

On a repair job, **What's wrong** is the original report: what happens, when it happens and how often, with no troubleshooting in it. **Edit** opens it in place, with **Cancel** and **Done** inside the box. The "when it happens" chips you picked show on the form; **+ When it happens** opens all of them in a pop-up, with **+ Custom** for your own. There is no Suspect field any more: the likely cause belongs in the [job summary](#job-summary). A job that already had a suspect shows it as *First guess* on an empty Summary tab, and it fills Likely cause when you choose **Write it myself**; Ask AI and Fill with AI still read it.

### Job summary

Jobs (not pass/fail inspections) have a **Summary** tab beside Parts, Steps and Photos: the likely cause, the evidence, what's ruled out and the next step. **Write it myself** fills it by hand. **Fill with AI** (shown when AI is set up) writes it from the job's notes, What's wrong, steps and parts, and the notes of linked jobs; it doesn't look at photos, and it doesn't repeat What's wrong as evidence. Each evidence or ruled-out line links to the note it came from: click the date to jump to that note (or open the linked job), and evidence lines show that note's photos. **Edit** changes any section; **Refill with AI** rewrites the rest but keeps sections you edited by hand (clear a section in Edit to let AI write it again). On a desktop the Summary tab opens first once a job has one.

### Passkeys and OAuth2

Passkeys belong to the address you open Garage at, so register them there (for example the Cloudflare tunnel's App URL). They need HTTPS, or `localhost`.

A passkey signs you in on its own. Your PIN does too, unless two-factor is required for you: then the PIN is followed by your authenticator code or passkey, and the code no longer stands in for the PIN. Two-factor is required when an admin requires it (Admin settings → Sign-in, for admins or everyone) or when you turn on **Always use two steps** under Settings → Two-factor sign-in. An authenticator app, once set up, is always asked for after the PIN. When the code can stand in for the PIN, type it in the PIN box: the box takes either. To set up the app, scan the QR code under Settings → Two-factor sign-in (or enter the key). Six-digit code boxes sign you in as soon as the sixth digit is in; the PIN box needs Enter unless an admin turns on **Sign in without Enter** (Admin settings → Sign-in). That option tells the sign-in screen each PIN's length, so it is available only when **Sign-ins enabled** is off and CrowdSec has blocks after failed sign-ins enabled. A PIN set before the option existed is learned on its next use. A PIN shorter than 6 digits still needs Enter when the authenticator code can stand in for it. Anyone required to set up two-factor who hasn't is shown a prompt over the app after signing in until they add an authenticator app or a passkey.

**Admin settings only.** The fourth choice under **Require two-factor** (`AUTH_2FA_REQUIRED=settings`) leaves signing in as it is, but Admin settings stay closed until the admin confirms it's them with their authenticator app or a passkey. That browser then stays confirmed until it signs out; signing in with a second step or a passkey counts as confirmed already. You need your own authenticator app or passkey before you can pick it, and while it's on, an admin can't remove their last one.

**Export .env behind two-factor.** Whenever two-factor is required (Admins, Everyone or Admin settings only), Admin settings → Export .env also asks for that confirmation first, since the file can hold every secret. An admin without an authenticator app or passkey can't export until they set one up.

OAuth2 under Admin settings → Sign-in has three settings: **Off**, **On** (a button for each provider beside profiles and PINs) and **Enforced** (everyone, including admins, signs in through a provider; PINs are hidden but kept, and come back if you turn enforcement off). Garage can still ask for an authenticator code or passkey as a second step.

Providers are tabs on the OAuth2 card. Switch on as many as you like; each needs its own client ID, client secret and issuer, and gets its own "Continue with …" button. A green dot marks a provider that's on. For each, add the redirect URI shown (`<your address>/api/oauth/callback`) to the provider. People sign in by email: set each person's email in People & roles, or list allowed emails and `@domains`.

**Linked accounts.** Under Settings → Security, anyone signed in can link a provider account to their profile, so it signs them in even when its email differs from theirs. Unlink removes it; when OAuth2 is enforced you can't unlink your last way in.

The `OAUTH_*` environment variables describe one provider (the one named by `OAUTH_PROVIDER`); set others up in the app. `AUTH_OAUTH_ENFORCE=false` makes OAuth2 sit beside PINs instead of replacing them. Settings saved before providers had tabs are moved into the matching tab on first start.

**Sign in through Cloudflare Access.** When Garage is reached through its Cloudflare tunnel behind an allowed list, Cloudflare Access already knows who each visitor is. Switch on **Sign in through Cloudflare Access** under Admin settings → Sign-in → Sign-in methods (`AUTH_CLOUDFLARE_ACCESS=true`) and opening Garage at the App URL signs you in as the person in People & roles whose email (or linked account) matches the one Access let in. There's no sign-in screen and no extra Cloudflare setup. Access already made them prove who they are (its one-time PIN or your identity provider), so it counts as two-factor: there's no second step, nobody is asked to set up an authenticator, and Admin settings and the .env export open without confirming again. Because of this, keep the allowed list and Access's login method as strict as you'd want a second factor to be.

- Garage checks the signed token Access adds to each request (its signature against your team's published keys, the issuer, the Access application it belongs to, and its expiry). It never trusts the plain email header, so opening Garage on your home network, or a forged header, signs nobody in.
- People Access lets in who aren't in People & roles see the usual sign-in screen. Removed people aren't signed in.
- Two-factor still asks its second step.
- Signing out signs you straight back in while you're behind Access.
- It needs the tunnel running with an App URL and an allowed list, applied with the token permission **Access: Organizations, Identity Providers, and Groups (Read)**, which lets Garage find your team domain. It stops by itself if the tunnel is turned off or its allowed list is cleared.

Garage used to have a **Cloudflare** tab for using Cloudflare as an OpenID Connect provider. If you had set it up, its settings, secret and linked accounts moved to the **Other** tab and keep working; the button still reads "Continue with Cloudflare".

### Mentions in notes

Type `@` in a task’s note and search for a task title or a person’s name. Choose a result to link the task or notify the person. The arrow keys and Enter also select a result.

A task you link this way gets a “Linked from” entry pointing back to the task that mentioned it (once per task).

You can also type a task's number, such as `#12`, and it becomes a link to that task.

### Workshop manuals

Upload one or more manuals as PDFs in **Car details → Workshop manual** (pick or drop several at once), or paste a link to it in the box underneath and choose **Import**. A link can be a direct download link to the PDF, or a public share link from Google Drive, Dropbox, OneDrive or Nextcloud: share the file so anyone with the link can view it, and Garage fetches the file itself. Garage only fetches from public internet addresses, so a link to a server on your home network won't work; download the file and upload it instead. Each manual can be up to 1 GB. A proxy or tunnel in front of Garage may allow less: Cloudflare's limit is 100 MB on most plans, so upload bigger manuals over your home network. The browser loads the whole PDF into memory to check it, so use a computer rather than a phone for very big ones. A PDF is uploaded first and then read page by page by every browser signed in to Garage, so a big scan goes faster with more devices open (a phone, a laptop, another tab). Each device is handed a different page; a page whose device goes away is handed to another after 3 minutes, and a device that opens Garage later joins in within a minute. You don't need to keep the uploading tab open: pages read so far are kept on the server, and reading carries on whenever any signed-in browser has Garage open. While it reads, the manual shows **Reading: n of N pages**, and AI help, search and contents use it once every page is in. Scanned pages are read by OCR on the Garage server (Tesseract, in the Docker image) when it can, else in the browser doing that page. When AI help is on, the device that reads the last page then fills blank specs from the manual. Text (.txt, .md) manuals are still read in the uploading browser.

The **Manual** tab searches every manual on the car at once:

- Every word you type must be on the page. Put a phrase in quotes, such as `"brake pad"`, to find those words together and in that order.
- The best matches come first: a page whose bookmark names a word you typed, then pages where the words are near the top (usually the heading), then pages where they come up most.
- Each result names its manual and page. Choosing one opens that manual at that page, with the matches highlighted.
- The contents list is the PDF's own bookmarks. A PDF without them gets a contents list Garage builds when it's uploaded: from the manual's printed contents page if it has one (each entry placed on the right PDF page, even when the printed page numbers start later), otherwise from headings set larger than the text. Manuals uploaded before this have a **Build contents** button, which reads the manual again. If Garage finds fewer than three entries, it shows none: search or bookmark pages instead.
- The pin button beside **Open file** bookmarks the page you're reading. A bookmark is named after the PDF's chapter for that page; click its name to rename it. Bookmarks are listed above the contents, everyone on the garage sees them, and search matches their names as well as the page text.

### Manual references

Type a page into a note, such as `Haynes p.142` or `Haynes page 142`, and it becomes a link that opens that manual at the page (a PDF opens in a new tab). With one manual on the car, `p.142` on its own works too. The name is the manual's title as shown on its Manual tab, and a page beyond the end of the manual isn't linked. The same page references are links in a task's Description, in a history entry's notes, and under a reminder's Notes (so an AI-suggested reminder's "Interval from m102 engine manual p.875" opens that page).

You don't have to type it: the book button in the entry box searches every page of the car's manuals (or takes a page number) and adds the reference for you. **Manual** beside Whiteboard on a task (the book in the top bar on a phone) searches all of the car's manuals with longer extracts. **Open page** opens the PDF there, and **Add to note** puts the reference in the entry box. Pages match when they hold every word you type, with the most matches first.

### Task numbers

Every task has a number, shown as `#12` on its card, in the list, and at the top of the task. Numbers are shared by all cars and given out in order, and a deleted task's number isn't used again. Tasks made before numbers existed are numbered oldest first. Search on the To-do board finds a task by its number. If two people add a task at the same moment, one of them may be renumbered once both changes are saved.

### Linked tasks

**+ Link** (on a desktop, beside Whiteboard above the tabs while nothing is linked; on a phone, under **Linked** on the Details tab) connects it to another task, in any car: *Blocked by*, *Sub-task of*, *Related to* or *Duplicate of*. Type part of the task's title, number, car or column to find it, the same way @ finds tasks in notes: arrow keys and Enter pick one. The task, part and reminder pickers elsewhere (a part's **For task**, **Add from parts list** on an entry, **Tick off a reminder**, and filing from the **Paperwork** inbox) search the same way. The other task shows the link from its side (*Blocks*, *Sub-task*, *Related to*, *Duplicated by*). Each link shows as a chip, such as *Blocked by #7 Order calipers*: amber while it holds the job up, struck through once the other task is done. Each pair of tasks has one link; linking them again replaces it, and × on the chip unlinks them. Both tasks note the change in their feed. While a task it's blocked by is still open, its card shows a lock and that task's number.

### Pinned note

**Pin**, in a note's **⋯** menu, shows it at the top of the notes as **Pinned**, so the latest state of a long job doesn't get lost further down. A task has one pinned entry: pinning another replaces it, and **Unpin** removes it.

### Task links

Each task has its own address, `<your address>/task/<id>`, where the id is the task's `@` number. The address bar shows it while the task is open, and **Copy link** in the task's ⋯ menu copies it. Opening the link signs you in if needed, then opens the task on its car. A link to a task or car that doesn't exist (deleted, or a typo) shows **Task not found** or **Car not found**, with **Go to Garage**. When the change log knows who deleted the task, it shows **Job deleted** instead, with who, when and a button to that car.

### Not found and error screens

Every dead end has its own screen, with the Garage name at the top to get back home:

- **Page not found:** an address Garage has no page for, such as `/car/<id>/tyers`, `/admin/typo` or `/settings/x`. It offers the nearest real page (the car, Admin settings, Settings) and Garage. Before, these quietly opened Home or Overview.
- **Admins only:** an Admin settings link opened by someone who isn't an admin.
- **Something went wrong:** a screen that breaks shows this instead of a blank page, with **Reload**, **Go to Garage** and *Details for a bug report* (**Copy details** copies the error, Garage version and address). Saved data isn't affected.
- **Can't reach the Garage server:** the first load got no answer and the device has no saved copy to work from. It tries again every 10 seconds; **Try now** tries at once.
- **Deleted while you had it open:** if someone else deletes the job, part or reminder you have open, a banner says who and when (*Sam deleted this job*), the dialog turns read-only, and **Copy my changes** copies what you typed (title and description, or the part's name, number and link) before you **Close**. Deletes are now recorded in the change log for this.

### Task photos in Ask AI

When you ask about a to-do item, Garage sends up to eight photos from the task and its diagnosis notes to the selected AI provider. Garage resizes the images before sending and shows how many were included. The model must support image input.

### Task whiteboard API

An authenticated Garage user can read, save or clear an Excalidraw scene at `/api/vehicles/:vehicleId/tasks/:taskId/whiteboard`. The same endpoint applies to active and completed tasks.

| Method | Behaviour |
| --- | --- |
| GET | Returns `{ scene, updatedAt, updatedBy }` for a saved scene or `{ scene: null }` |
| PUT | Accepts an Excalidraw scene object containing `type: "excalidraw"`, `version` and `elements`. Accepts optional `appState`, `files` and `source`. Returns the saved scene and update metadata |
| DELETE | Clears the scene and returns `{ scene: null }` |

The API uses the existing 5 MiB JSON request limit, including embedded scene images. Garage stores scenes in SQLite, so its server backups include them. The regular garage state response does not include whiteboards.

### API

Members and admins can make API keys in **Settings → Security → API keys** (viewers can't). A key is shown once when it's made. Garage keeps only its hash, and the list shows each key's name, when it was made and the day it was last used. Each person can have up to 10 keys. Removing a key stops it at once, and a key also stops working if its owner is removed or made a viewer. A request with a wrong or stopped key counts as a failed sign-in for CrowdSec and Fail2Ban, so guessing keys gets an IP banned. Through Garage's Cloudflare tunnel the API is public, with no Access sign-in in front of it: the key is the only lock.

When you make a key, choose what it can do:

- **Everything** reads, adds, edits and deletes. Keys made before this choice existed work this way.
- **Add readings** reads everything, and adds only odometer readings and fill-ups. This is enough for [Trip](https://github.com/trentnbauer/trip).
- **Read only** changes nothing.

A request the key isn't allowed to make gets 403.

Send the key as `Authorization: Bearer <key>`. With an **Everything** key the API can read everything, search workshop manuals, add odometer readings, fill-ups, history entries, tasks, task notes and tread depth readings, mark reminders done, and edit or delete history entries, tasks, reminders and parts. Anything else gets 405.

| Request | Returns |
|---|---|
| `GET /api/v1/me` | `{ name, key, access, units }`: whose key this is, its name, what it can do (`full`, `readings` or `read`), and the garage's units (`distance` is `km` or `mi`, `volume` is `L` or `gal`) |
| `GET /api/v1/cars` | `{ cars }`: every car's details |
| `GET /api/v1/cars/:id` | `{ car, odometer, units, fuel, path, history, reminders, parts, notes, tasks }`. `fuel`, each reminder's `due` and each `path` are explained below. History includes fill-ups. Each task has its `column`, updates (`activity`), checklist, photos, its `parts` and its `whiteboard` scene, or null. |
| `GET /api/files/:id` | A file that the data points to (`src: "/api/files/…"`) |
| `GET /api/v1/cars/:id/manuals?q=` | `{ manuals }`: the car's workshop manuals, with their bookmarks. With `q`, also `{ results, truncated }`: every page matching the search, as in the Manual tab, each with `manual`, `page`, `hits`, an `excerpt` and any `bookmark`. Up to 200 results. |
| `GET /api/v1/cars/:id/manuals/:mid/pages/:n` | `{ manual, page, text, marks }`: one page's text and its bookmarks |
| `POST /api/v1/cars/:id/odometer` | Adds an odometer reading. Returns `{ updated, odometer }`. |
| `POST /api/v1/cars/:id/fuel` | Adds a fill-up. Returns `{ record }`, the new fuel entry. |
| `POST /api/v1/cars/:id/tasks` | Adds a To-do task, such as one for a fault code. Returns `{ created, task }`. |
| `POST /api/v1/cars/:id/records` | Adds a history entry (service, repair…). Returns `{ record }`. |
| `POST /api/v1/cars/:id/tasks/:tid/notes` | Adds a note to a task's updates. Returns `{ task }`. |
| `POST /api/v1/cars/:id/tread` | Logs tread depth for the tyre set on the car. Returns `{ reading }`. |
| `POST /api/v1/cars/:id/reminders/:rid/done` | Marks a reminder done. Returns `{ record, reminder }`. |
| `PATCH /api/v1/cars/:id/records/:rid` | Edits a history entry. Returns `{ record }`. |
| `PATCH /api/v1/cars/:id/tasks/:tid` | Edits a task, or moves it to another column. Returns `{ task }`. |
| `PATCH /api/v1/cars/:id/reminders/:rid` | Edits a reminder. Returns `{ reminder }`. |
| `PATCH /api/v1/cars/:id/parts/:pid` | Edits a part. Returns `{ part }`. |
| `DELETE /api/v1/cars/:id/{records,tasks,reminders,parts}/:itemid` | Deletes that item. Returns `{}`. |

Writes are saved as the key's owner and show in the activity log, like changes made in the app. A car's id is in `GET /api/v1/cars`, and a task's in that car's `tasks`. A car's tyre sets and tread readings are in its `car.tyres`. Distances are in the garage's units (km or miles), volumes in litres or gallons to match and tread depths in mm or 32nds to match. Garage never converts between them.

**Worked out by Garage** in `GET /api/v1/cars/:id`, so another app doesn't have to:

- `odometer` is the car's newest reading.
- `fuel` is `{ economy, lastPrices, usualGrade }`. `economy` is `{ value, unit, fullTanks, distance }` with `unit` `L/100km` or `mpg`, or null until there are two full tanks. `lastPrices` has the last price paid per litre or gallon for each grade, as `{ grade, price, date }`, newest first.
- Each reminder's `due` is `{ status, date, daysLeft, odometer, distanceLeft }`, as the app shows it. `status` is `overdue`, `soon` or `upcoming`; `daysLeft` and `distanceLeft` go below zero when it's overdue, and what isn't set is null. `due` is null for a saved job, a finished one-off, and a reminder with no date or distance.
- The car's `path`, and each task's and reminder's, is where it opens in Garage, such as `/task/abc`. Put Garage's address in front.

**Odometer** takes JSON `{ "odometer": 48210 }`. The reading is rounded to a whole number and logged like **Update odometer**, so reminders due by distance follow it. Odometers only go up: a reading at or below the car's current odometer changes nothing and returns `{ "updated": false, "odometer": <current> }`, so a device such as Home Assistant or an OBD-II adapter can send every reading it gets.

**Fuel** takes JSON with:

| Field | |
|---|---|
| `odometer` | Required. The reading at the pump. It can't be lower than the car's odometer. |
| `volume` | Required. Fuel added. |
| `cost` | Optional. The total paid. |
| `grade` | Optional, such as `E10` or `Diesel`. Defaults to the car's last grade. |
| `fill` | Optional: `full` (the default), `partial` (not filled to the top) or `missed` (an earlier fill-up wasn't logged). Economy is worked out between full tanks, as in the app. |
| `date` | Optional, `YYYY-MM-DD`, not in the future. Defaults to today. |
| `notes` | Optional. |

A fill-up moves the car's odometer up to its reading. Bad or missing values get 400 with an `error` explaining what to send.

**Tasks** takes JSON with:

| Field | |
|---|---|
| `code` | An OBD-II fault code, such as `P0171`. Makes a Repair task named after the code, with the description as its symptoms. |
| `title` | The task's name. Required without `code`; with one it defaults to the code and the first line of the description. |
| `description` | Optional. The task's note, and the symptoms for a fault code. |
| `priority` | Optional: `High`, `Medium` or `Low`. Defaults to High for a fault code and Medium otherwise. |

New tasks go in **Backlog** and return 201 with `created: true`. While a task for a code is open, the same code again adds a "reported again" update to that task and returns 200 with `created: false`, so an OBD-II adapter can send every code it reads without filling the board.

**Records** adds an entry to the car's history, as **Log** does in the app. It takes JSON with:

| Field | |
|---|---|
| `title` | Required. What was done. |
| `type` | Optional: `Service` (the default), `Repair`, `Inspection`, `Upgrade`, `Registration`, `Insurance` or `Other`. Fill-ups go to `/fuel`. |
| `odometer` | Optional. Defaults to the car's odometer. A reading above the car's odometer moves it up. |
| `date` | Optional, `YYYY-MM-DD`, not in the future. Defaults to today. |
| `cost` | Optional. The total paid. |
| `where` | Optional: `diy` or `shop`. |
| `notes` | Optional. |

Returns 201.

**Task notes** takes JSON `{ "text": "Smoke test found a cracked hose" }` and adds it to the task's updates as a note, whichever column the task is in. Returns 201 with the task, or 404 if the car has no task with that id.

**Tread** logs a reading for the tyre set that is on the car (404 or 409 if the car has none: add and fit a set in the app first). It takes JSON with:

| Field | |
|---|---|
| `wheels` | Required. An object with any of `fl`, `fr`, `rl` and `rr` (front left… rear right). Each has `inner`, `centre` and `outer` groove depths, and optionally `pressure` (cold). Send at least one depth. |
| `unit` | Ignored. Depths are in the garage's own unit: mm for a km garage and 32nds of an inch for a miles garage (`"6/32"` also works). They are stored as sent. A depth must be from 0 to 20 mm, or 0 to 32 in 32nds. |
| `odometer` | Optional. Defaults to the car's odometer. |
| `date` | Optional, `YYYY-MM-DD`, not in the future. Defaults to today. |
| `rotated` | Optional, `true` after rotating the tyres. |

Returns 201 with `{ reading }`, with the depths as sent.

**Reminder done** logs the job in history, like **Done** on the reminder, and works out when it's next due. A one-off reminder is marked done. Its id is in the car's `reminders`. It takes optional JSON:

| Field | |
|---|---|
| `date` | `YYYY-MM-DD`, not in the future. Defaults to today. |
| `odometer` | The reading when it was done. Defaults to the car's odometer. |
| `cost` | The total paid. |
| `notes` | Notes for the history entry. |
| `result` | `pass` (the default) or `fail`, for a check. |

A saved job (one that's never due) gets 400, and a one-off reminder that's already done gets 409.

For example:

```bash
curl -H "Authorization: Bearer $GARAGE_KEY" https://garage.example.com/api/v1/cars
curl -H "Authorization: Bearer $GARAGE_KEY" -H "Content-Type: application/json" \
  -d '{"odometer": 48210}' https://garage.example.com/api/v1/cars/v123/odometer
curl -H "Authorization: Bearer $GARAGE_KEY" -H "Content-Type: application/json" \
  -d '{"odometer": 48650, "volume": 42.1, "cost": 81.30, "grade": "E10"}' \
  https://garage.example.com/api/v1/cars/v123/fuel
curl -H "Authorization: Bearer $GARAGE_KEY" -H "Content-Type: application/json" \
  -d '{"code": "P0171", "description": "System too lean, bank 1"}' \
  https://garage.example.com/api/v1/cars/v123/tasks
curl -H "Authorization: Bearer $GARAGE_KEY" -H "Content-Type: application/json" \
  -d '{"title": "Replaced wiper blades", "type": "Repair", "cost": 24.50}' \
  https://garage.example.com/api/v1/cars/v123/records
curl -H "Authorization: Bearer $GARAGE_KEY" -H "Content-Type: application/json" \
  -d '{"wheels": {"fl": {"inner": 6, "centre": 7, "outer": 7}}}' \
  https://garage.example.com/api/v1/cars/v123/tread
curl -X POST -H "Authorization: Bearer $GARAGE_KEY" \
  https://garage.example.com/api/v1/cars/v123/reminders/r456/done
```

## Develop

Needs Node 22.18 or later (the server uses the built-in `node:sqlite` and runs the app's reminder logic from its TypeScript source).

```bash
cd web && npm ci && npm run build   # build the app the server serves
cd ../server && npm ci && npm start          # http://localhost:3000, data in ./data
```

For live reload, run `npm run dev` in `web/` as well. Vite proxies `/api` to the server on port 3000.

Tests: `npm test` in `web/` checks the logic against the design's figures, and `npm test` in `server/` checks sign-in, saving, the SMTP client and the AI providers (against fakes, so no keys are needed). The server needs `npm ci` in `server/` first.

The public demo (`npx vite build --config vite.demo.config.ts`) runs the same app with the sample data in memory and saves nothing.

Every pull request runs the **Checks** workflow:

- **tests**: the type check and both test suites.
- **screens**: builds the demo from the pull request and opens every screen and dialog in a browser. Any error in the browser console fails the job.
- **crowdsec**: runs a real CrowdSec engine fed Garage's log, and checks it bans repeated failures and accepts Garage's machine login.

A pull request that changes only docs (anything in `docs/` or any `.md` file) skips all three. Skipped checks count as passed, so it can still merge.

To run the screen check locally, build the demo (`npx vite build --config vite.demo.config.ts`), then run `node scripts/screen-errors.cjs dist-demo` in `web/`. It needs Playwright and Chromium (`npm install --no-save playwright && npx playwright install chromium`).

## Versions and releases

Every pull request needs exactly one label: `release: fix`, `release: minor`, `release: major` or `release: none`. When it merges into `main`, that label sets the next version (see `.github/scripts/next-version.sh`). A tag and GitHub release are created, and the Docker image is published to `ghcr.io/trentnbauer/garage`. `release: none` publishes nothing.

## The container log

`docker logs` shows one plain line per event, each starting `Garage:`: the address it listens on, `connected to CrowdSec at …; machine login works, so bans are on` (or `waiting for CrowdSec` while it starts, since it starts after Garage; or off, not set up or lost; said again only when that changes, retried every 5 seconds until it answers, then checked each minute), `Cloudflare tunnel starting`, `connected` and `crashed (exit code …), restarting`, sign-ins (`Sam signed in (PIN) from 203.0.113.9`), and CrowdSec blocks and captcha decisions (`CrowdSec: matched an active ban from …`, said at most once a minute per address). They are the same events as Admin → Security activity. Failed sign-ins and floods also print the JSON lines CrowdSec's parser reads, when **Log failed sign-ins** is on.

## Reminders and the digest

A reminder with a distance interval but no due odometer counts from the odometer of the history entry it was last done in. If there's none, it shows **distance not tracked**.

On the Reminders list, **Due soon** appears once 85% of the interval is used, or earlier if the reminder is within the **Due soon** windows in Settings. Home, notifications, emails and the API use only those windows, so a yearly job isn't announced weeks ahead.

Changing a reminder's interval moves its next due by the difference (a 60,000 km interval changed to 30,000 km is due 30,000 km sooner), unless you change the due date or odometer in the same edit. A reminder that repeats by distance only is judged by distance: a new one with no due set is due at today's odometer, and any date left on it is ignored once it has a due odometer.

Changing the date of a **Rego renewal** or **Insurance renewal** reminder also changes the rego expiry or insurance renewal date in Car details, so the two always match.

**Calendar feed.** Settings → Calendar feed → **Make a calendar link** gives you a private link (`/p/cal/<token>.ics`) to subscribe to in Google, Apple or Outlook Calendar, so reminders and task target dates stay current (calendar apps refresh it every few hours). Each person has one link, it holds every car's open reminders and tasks, and anyone with the link can read them without signing in, so keep it private. **Make a new link** replaces it (the old one stops working) and **Turn off** removes it. It lives under `/p`, so Garage's Cloudflare Access bypass already lets calendar apps reach it. **Download .ics** still gives a one-off file.

Monday's email digest (weekly or daily) also lists cars with distance reminders whose newest odometer reading is more than 60 days old. Cars marked as in storage are left out.

**Templates** (Reminders → Templates) are general intervals from common manufacturer schedules, each due at whichever comes first. A car's own manual wins, so change a reminder after adding it if yours differs. Templates that don't fit the car's fuel system are hidden (no oil change on an electric car, no carburettor tune on an injected one).

| Template | Every | Or every |
|---|---|---|
| Oil change | 1 year | 10,000 km |
| Air filter | 2 years | 40,000 km |
| Brake fluid change | 2 years | |
| Coolant flush | 2 years | |
| Spark plugs | 5 years | 100,000 km (copper plugs need about 30,000 km) |
| Wheel alignment | 1 year | 10,000 km |
| Timing belt | 5 years | 100,000 km |
| Diff oil change | 4 years | 60,000 km |
| Carburettor tune | 6 months | |
| Annual inspection | 1 year | |
| Tyre, cooling system, battery tender, storage, pre-track and monthly safety checks | 1 month | |

Cars in miles get their own mile figures (6,000 miles for oil, 25,000 for the air filter, 60,000 for spark plugs and the timing belt, 40,000 for diff oil and 6,000 for alignment), not the km figures converted. Reminders already added keep their own intervals. To suggest a template or a change, use the **Reminder template** issue form.

**Last done in an open task.** A task raised by a schedule shows **Last done** under its pills: the odometer and date of the newest history entry for that schedule, or the schedule's own last-done date. Tap it to open the service history picker:
- The schedule's matching entries come first (the one counted now is marked **Counted**), then the rest of the car's history, for work logged under another name. Picking one links it to the schedule and counts the next due date from it. An entry older than the current last-done date links without moving the schedule back.
- **Not in the list? Add it** stays at the bottom: enter a date and, optionally, the odometer. **Add to history** adds a service entry named after the schedule and links it; **Set date only** moves the schedule on without adding an entry.
- If the schedule is then not due (not overdue or due soon), Garage asks whether to close the job, which takes it off the board. Service history is not affected.

## Saved jobs

A saved job is a reminder set to **Only when I start it** (Reminders → New saved job, or the **When** switch on any reminder). It is never due: it stays out of Due lists, digests, the calendar file, the paperwork pack's schedule and To-do, however long it goes. It keeps both a checklist and parts.

- **Starting one:** use **Start** on Reminders → Saved jobs, or pick it in New task. New task offers saved jobs in every lane: Maintenance lists them beside its schedules, and the other lanes ask "Start from a saved job?" first, while the car has any and the job isn't already done. The new task gets the job's description, checklist, parts (as Needed) and labour estimate, and starts at the job's priority. The job stays, ready to start again.
- **Save as template:** in a task's ⋯ menu. It saves the task's title, description, priority, lane, labour, checklist and parts (not labour lines) as a saved job on that car.
- **Make a reminder from this:** also in a task's ⋯ menu. It opens New reminder filled in from the task (title, description as notes, priority, labour, and its parts, or its checklist if it has no parts), for you to set when it repeats. Unsaved changes to the task are saved first.
- **Labour and priority on any reminder:** every reminder has a labour estimate and priority. A scheduled reminder puts them on the task it raises, as it does its notes, checklist and parts. Picking a schedule in New task before it has raised its task now brings those too.

## Costs that aren't yours

Tick **Not my cost** on a history entry or a task, for example work paid for before you owned the car. The cost stays on the entry but is left out of your totals, averages, charts and the monthly email report. **Total recorded** at the bottom of the Costs tab includes it.

