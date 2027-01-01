# Configuration

Copy .env.example to .env. Compose uses GARAGE_IMAGE_TAG, GARAGE_BIND_ADDRESS and GARAGE_HOST_PORT for deployment. Garage listens on port 3000 inside the container. TZ controls the container timezone.

Optional settings are listed in .env.example, matching server/env.js. Uncomment only those you intend to control through the environment. You can still change these in the app; Garage warns that restarting puts the environment's value back. An empty variable also overrides the stored value on start. Restart with docker compose up -d after changes.

Use Admin settings for sign-in, OAuth/OIDC, AI providers, SMTP, push notifications and Cloudflare. Admin settings → Export .env exports the running configuration, including changes made in the app; merge them into your deployment file rather than replacing it blindly. Keep PORT=3000 for this Compose configuration. Protect .env and database backups because they may contain credentials. Never commit real secrets.

Passkeys require HTTPS or localhost. OAuth requires the redirect URI displayed by Garage and provider credentials. Cloudflare Access with a blank allowlist can expose the application publicly; review access policy before enabling a tunnel. Once the tunnel runs with an allowlist, people an admin adds in People & roles with an email are added to it, a changed email is swapped, and removing someone takes them off; entries like @family.com already cover their domain and are never removed. When ACCESS_EMAILS is set, the list comes from the environment only.

## AI help

When AI help is on, Ask AI on a task first sends only the car (make, model, engine, odometer) and the task (description, when and how often the fault happens, any first guess saved before Suspect was retired, every update labelled as an observation, test, result or repair, steps and parts), plus the two workshop manual pages that best match the question. If the AI needs more, it asks Garage for it before answering: the car's specs, the service history, the owner's notes, or a search of the workshop manual. It can only ask for what the switches under Admin settings → AI help allow; "What gets sent" in the panel shows everything it was given. Answers appear as they're written.

**More than one AI.** Admin settings → AI help can hold up to five AIs, asked in order. Garage asks **AI 1** first. If it can't be reached, returns an error (a bad key, a used-up quota, a model that can't see photos), declines, sends an empty reply or takes too long, Garage asks **AI 2**, and so on. "Too long" is 2 minutes without a first word in Ask AI, and 5 minutes for a whole reply elsewhere. If an AI breaks off partway through an answer, the next one starts the answer again.
- **Add another AI** adds one at the end of the list. **Move up** changes the order, and **Test connection** tests that AI alone.
- An AI whose last request failed says why in its panel, so you can fix it even though the next one answered. This is kept until Garage restarts.
- What the AI sees, and small-model mode, apply to all of them. With small-model mode on **Auto**, AI 1 decides: if AI 1 is a cloud model and AI 2 is a small Ollama model, AI 2 gets the full-size request, so give it a context size that fits.
- With a local AI first and a cloud one after it, a request goes to the cloud whenever the local one fails.
- The unnumbered `AI_` variables configure AI 1. Configure AI 2 and onward with numbered variables such as `AI_2_PROVIDER`, `AI_2_MODEL`, `AI_2_BASE_URL`, `AI_2_API_KEY` and `AI_2_CONTEXT`; continue with `AI_3_`, `AI_4_` and so on (up to AI 100). Numbered providers replace the corresponding database-configured fallback list while set. Export .env includes every configured provider. API keys are placeholders in the normal export and included only when **Include secrets** is selected. Environment-configured providers remain in their numbered order.

**Small and local models.** Ollama is sent a context size (8,192 tokens by default, `AI_CONTEXT`); without it Ollama reads only 2–4k tokens and silently drops the start of a request. Local and OpenAI-compatible models also run at a low temperature. Small-model mode (`AI_SMALL_MODEL`: `auto`, `on` or `off`; auto means on for Ollama) sends shorter manual pages, adds the specs or history a question plainly needs instead of waiting for the AI to ask, and reads specs from a manual one group at a time. Models that support tools ask for data with a tool call; others reply with `FETCH:` lines. Ask AI chats are saved to the task's notes and summarised by the server after an hour without new questions. The summary keeps the answer itself (steps as a short numbered list, figures such as torque specs and part numbers, likely causes in order) rather than describing the conversation; summaries written before this change stay as they were.

Uploading a workshop manual while AI help is on also reads its spec pages and fills blank specs. Values AI filled are marked with a sparkle on the Specs tab until you change them; click one to open the manual page it came from (PDF manuals). AI uses your existing row names, so it fills their blanks instead of adding duplicates, and never changes what you typed. It skips values that don't look right: placeholders such as "unknown" or "N/A", amounts with no unit ("5.0"), a fluid kind given as its type ("Oil" instead of "15W-40"), and any number that isn't in the manual pages it read. The message after filling says how many it skipped. Click × next to an AI value that's wrong to clear it; Fill with AI won't put that value back.

**Checking answers.** In Ask AI answers, figures with units (torque, capacities, pressures) whose numbers aren't in anything Garage sent are underlined: the AI gave them from memory, so check them. So is a manual citation such as (Manual p.40) for a page Garage didn't send, and a figure in a sentence citing a page that doesn't have that figure. Under each answer, **This was wrong** lets you say what was wrong. Corrections are kept per car and sent with every later question about it; see or remove them on the Manual tab.

**Elsewhere.** With AI help on:
- **+ (Log) → Ask AI**, or **Manual tab → Ask AI about this car**: ask about the car without a task, such as "Does my suspension bushing need replacing?". From Home with several cars, pick the car at the top of the panel.
  - **Take photo** or **Add photos** sends up to 8 photos per chat (the AI needs to be a model that can see images). They're sent again with each follow-up question in the chat.
  - The AI is sent the titles and statuses of the car's open tasks, so it can point to one instead of suggesting it again.
  - When the AI thinks work is needed it suggests a job, with a title, type, priority and description. Nothing is created until you press **Create job**, which adds it to Backlog with the photos and the chat so far. **Open job** then opens it.
  - A chat that doesn't become a job isn't saved.
- **Reminders → Suggest with AI**: AI lists the car's maintenance intervals, and you tick which to add as reminders.
  - With a workshop manual uploaded and **Workshop manual** ticked in what Admin settings → AI help shares, AI reads the manual's maintenance schedule. Intervals whose numbers aren't in the manual pages are skipped.
  - Without one, AI suggests the maker's usual schedule from the car's year, make, model, engine, transmission and fuel. Nothing checks these figures, so compare them with the owner's manual or service book. Each reminder's notes say it came from AI.
  - **Also list each one's parts and fluids** (on by default) runs **Suggest parts** for every reminder you add, so its parts go onto the task when it comes due. That's one AI request per reminder. If it fails for one, that reminder is still added without parts.
- **Task → Suggest parts**: AI lists the parts and consumables a job needs, from the manual and the car's specs. Tick which to add as Needed. A part number is kept only if it's in the manual or specs.
- **Task → Ask AI → suggested changes**: an answer can suggest adding diagnosis notes, steps (with the figure each needs, such as a torque) parts (as Needed) to the task, or tools the job needs (a tool you don't own is ticked to go on the tool wishlist; one you own starts unticked). The AI can look up your workshop (tools with their specs, where they're kept and who has them, consumables in stock and spares), and a question about tools or consumables, such as **Parts & tools**, always sends it, so the answer says what you already have, what to get, and whether a tool is up to the job (an impact wrench's torque against the fastener's). or a new list of steps that replaces the task's steps (steps it keeps stay ticked). It can also suggest changing the task's priority, effort or driving limit, shown as, for example, *Effort → High*. They are listed under the answer with tickboxes, and nothing changes until you press **Apply** (it shows how many are ticked).
- **Task → Steps**: the job's steps, ticked off as you go. Each step has a spec box for its figure (torque, capacity, size). Type `Torque caliper bolts | 110 Nm` to add a step with its spec. The spec is kept when the task is logged or saved as a template. Inspections keep their pass/fail checklist.
- **Receipts**: when a dropped receipt isn't in a layout Garage knows, AI reads its items. An item is kept only if its price is printed on the receipt.
- **Add fill-up → Scan pump or receipt**: take a photo of the pump display or the receipt. Garage reads the text in your browser and fills the cost, fuel added and grade; when it can't find them, AI reads the photo. This needs a model that can see images (for example Claude, GPT-4o, or llava on Ollama). Figures that don't add up (amount × price ≠ total) are left out. Scanning works without AI help too, as far as the browser's text reading gets.
- **Import from service book** (car Details, or an empty Service history): photograph the service book's pages and AI reads the entries and which reminders they did, for you to check before they're added. See [Importing a service book](Technical-Reference#importing-a-service-book).
- **Import service schedule** (car Details, an empty Service history, or Add a car): AI reads photos or a PDF of the maker's maintenance schedule into a list you check, matched to reminder templates, and adds them as reminders. See [Importing a service schedule](Technical-Reference#importing-a-service-schedule).
- **Import from a file** (car Details, an empty Service history, or Add a car): AI matches the columns of another app's CSV export to Garage's fields, from the column names and the first 5 rows, for you to check before the entries are added. See [Importing from another app's file](Technical-Reference#importing-from-another-apps-file).
- **Export paperwork → Write history summary**: AI writes a short summary of the service history into the note to the new owner, for you to edit. Shown only while sharing the service history is on.

Admin settings → AI help shows requests, failures and tokens per month for the last few months. A request counts once, and as failed only when no AI answered it. Tokens show where the provider reports them.

## Email out

Every email Garage sends (notifications, the reminder digest, the monthly report, sign-in alerts, update notices, invites and the test email) has a dark, themed HTML version with a plain-text version beside it for mail apps that don't show HTML. The Garage icon is attached to each email, so it shows even when the app sits behind Cloudflare Access. Links and buttons in emails need the app's public address: set the **App URL** under Admin settings → Cloudflare tunnel (`APP_HOSTNAME`). Without it, emails still say the same things, just without links.

A sign-in alert (sent the first time someone signs in from a browser Garage hasn't seen) names the browser, the time, the IP address and, when Garage is reached through Cloudflare, an approximate location. The country comes with every Cloudflare request; city and region need the **Add visitor location headers** managed transform (Cloudflare dashboard → Rules → Transform Rules → Managed Transforms). Garage reads these only from its own tunnel or a trusted proxy, and looks nothing up elsewhere.

When an admin adds a person with an email address and SMTP is set up, Garage emails them their invite: the setup code and the same link **Copy invite link** gives (built from the App URL, or else the address the admin is using). The code still shows in Admin settings as before. With OAuth2 sign-in there's no code, so no invite is emailed.

## Push notifications

Admin settings → Email & push → **Push notifications** sends garage-wide events to Discord, ntfy, Home Assistant or any webhook. Add as many places as you like (up to 10), and choose for each which events it gets:

- **Overdue reminders** and **Due soon**, the same as the in-app bell.
- **New blockers**: a task limits how a car can be driven.
- **Finished tasks**: someone moves a task to Done.
- **Garage updates**: a new version is out.

Mentions and assignments aren't sent here, because they're for one person: they stay in the app and that person's email.

Garage checks every 5 minutes and sends each event once. Several new events go together in one message. When a place is added, or switched back on, what's already due isn't sent: only what happens after. If a send fails, Garage tries again at the next check and shows the error under the place. **Send test** sends a test message straight away.

| Place | What to paste |
|---|---|
| Discord | The channel's webhook URL: channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL. |
| ntfy | Your server and topic, such as `https://ntfy.sh/my-garage`, and an access token if the topic needs one. On ntfy.sh anyone who knows a topic can read it, so pick one that's hard to guess. Overdue reminders and blockers are sent at high priority, and tapping one opens Garage. |
| Home Assistant | The URL of an automation's **Webhook** trigger, such as `http://homeassistant.local:8123/api/webhook/garage`. |
| Webhook | Any URL that takes a JSON POST, with an optional bearer token. |

Home Assistant and webhooks get JSON:

```json
{ "source": "garage", "title": "Mariner: Brake fluid is overdue", "message": "26 days overdue",
  "events": [{ "key": "overdue", "car": "Mariner", "vid": "v123", "text": "Brake fluid is overdue", "detail": "26 days overdue", "url": "https://garage.example.com/car/v123/reminders" }] }
```

`key` is `overdue`, `soon`, `blocker`, `done` or `update` (or `test`). In a Home Assistant automation the events are in `{{ trigger.json.events }}`. Links need the **App URL** (Admin settings → Cloudflare tunnel); without it `url` is empty.

The URLs and tokens are kept on the server, never sent to the browser, and aren't in the .env export.

## Email-in

Forward receipts and paperwork to a mailbox, and Garage files them. Set it up in Admin settings → Email & push → Email-in: the IMAP host (port 993, SSL), username, an app password and the folder to read (`MAILIN_*` in .env). Use a mailbox or folder kept for Garage: every unread email there is read. If the mailbox is the one Garage sends from, switch on **Use the SMTP username and password** (`MAILIN_USE_SMTP_LOGIN=true`) instead of entering them twice. The IMAP host is still entered separately, because it usually differs (`imap.` instead of `smtp.`).

- Every 5 minutes, or with **Check now**, Garage reads unread mail and marks it read. It never deletes or moves mail.
- Only mail from an email address in People & roles, or a linked sign-in account, is read. Viewers' and removed people's mail is skipped. The mail server's own `Authentication-Results` header must show that DMARC passed, or that SPF or DKIM passed for the sender's own domain. Mail without it, or that failed DMARC, is skipped, so a forged sender address can't file anything. Skipped mail is logged by the server.
- `#12` anywhere in the subject attaches the email's attachments to task 12, and the task's feed shows "Emailed in". With no task number, or one that doesn't exist, the email waits in the **Paperwork** inbox on Home, shown only while something is waiting. Click a file there, or an attachment on a task or history entry, to preview it inside Garage: PDFs page by page (the first 50), emails with their sender, date, subject and body, text files, photos, video and audio. Remote images and scripts in an emailed HTML body are blocked. **Download** in the preview saves the original.
- **Registration and insurance paperwork:** put `#rego`, `#roadworthy` or `#insurance` in the subject. Garage saves the attachments as that car's current document and adds an entry to its history. It picks the car when you only have one, or when the car's plate is in the subject; otherwise the email waits in the Paperwork inbox with that type first in the list, and you choose the car.
- From the inbox, file each email to an open task or to a new task on a car. **File + read receipt** also opens the task and reads the first PDF, image or email as a receipt, to add its items as parts. **To workshop** reads the receipt instead and lists its items, each marked as a **Tool**, **Consumable** or **Spare part** (Garage guesses from the name; change any, choose **Leave out**, or remove the line with **×**). Total and GST lines, such as "Item total - ex GST", are left off. With AI help on, **Tidy with AI** rewrites shop-invoice lines such as `554174 SPANNER SET 5PC FLARE MET TP* EA 26.17 1 0.6 KG` as a plain name with its type, the shop's item code and the specs the line gives (here: Flare nut spanner set, metric, 5 piece), and picks Tool, Consumable or Spare part. Only the lines' text is sent. Check what it writes before adding. A tool keeps the code as a Shop code spec; a spare keeps it as its part number. **Add to workshop** adds them and takes the email out of the inbox: a consumable or spare with the same name gets the quantity added, and a tool gets its price, the date bought and the receipt, which opens from the tool. **Dismiss** removes it from the inbox without filing it.
- An email with no attachments is kept as the email itself (`.eml`), so online order confirmations can be read as receipts. Attachments of any size are kept. An email over 100 MB is skipped as a safety net, though mail providers refuse much smaller ones (Gmail at 25 MB).
