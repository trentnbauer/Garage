# Translating Garage

Garage ships in English for now, and it's ready for other languages. All of its words go through one translation step: screens, dialogs, messages, emails, notifications, error messages and the paperwork pack. A language is one file. If you'd like Garage in your language, add that file.

## How it works

- **The English text is the key.** In the code, text is written as `tl('Save')`. The file `web/src/locales/en.json` lists every text Garage shows, about 2,600 of them. A language file maps each English text to its translation:

  ```json
  { "Save": "Speichern", "Add {n} tools": "{n} Werkzeuge hinzufügen" }
  ```

- **Placeholders** in braces, such as `{n}`, `{name}` or `{date}`, are filled in by Garage. Keep each one exactly as it is, in whatever position your language needs. A test checks this.
- **Anything left out stays in English.** You can translate a file bit by bit.
- **Dates, numbers and money** follow each person's locale on their own. You don't translate them.

## Add a language

1. Copy `web/src/locales/en.json` to `web/src/locales/xx.json`, where `xx` is the two-letter language code, such as `de` or `fr`.
2. Translate the values, the text on the right. Never change the keys on the left.
3. List it in `web/src/lib/i18n.ts`:
   - Import the file:

     ```ts
     import de from '../locales/de.json' with { type: 'json' };
     ```

   - Add it to `LANGS`, using the language's own name:

     ```ts
     { en: 'English', de: 'Deutsch' }
     ```

   - Add it to `DICTS`:

     ```ts
     { de }
     ```

4. Run the tests with `npm test` in `web/`. They check that your file has every key and keeps every placeholder.
5. Open a pull request.

## Keeping a language up to date

When Garage's text changes, run `npm run i18n` in `web/` to rewrite `en.json`. The test then lists the keys each language file is missing, and the ones it no longer needs. A missing key falls back to English until someone translates it.

## For developers

- Put every word a person sees through `tl()`: `tl('Saved')`, or `tl('{n} parts', { n })` with values. A test fails if a screen has bare text in its markup, or a bare title, label or placeholder.
- Write whole sentences with placeholders, not sentences pieced together with `+`. Word order differs between languages.
- Text that's saved, like activity-log entries, is written in English with `tx()`, for example `tx('took “{name}” from the shelf', { name })`, and shown with `tlog()`. Older entries translate too, as long as their wording matches a key.
- On the server, answer with `send(res, 400, { error: 'That isn’t a VIN.' })`: the text is listed for translators and sent in the reader's language. For an error you throw, write the message with `tx()`, such as `throw new Error(tx('No LubeLogger API at {address}.', { address }))`. The answer then translates it, values and all.
- Stored values stay in English, such as record types, part statuses and priorities. Translate them where they're shown: `{tl(r.type)}`.
- Lists built when a file loads, such as column and section names, are fine in the browser, because changing language reloads the page. On the server, build text inside the function that sends it. Each request, email and notification runs in its reader's language there.
- Leave prompts to the AI in English. Garage tells the AI which language to answer in.
