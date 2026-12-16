# Garage design rules

The rules the UI follows, so new screens match the old ones. Agreed in the December 2026 consistency pass. Tokens live in `web/src/styles.css`, and a new colour or size starts there, not inline.

## Colour

Use tokens, never hex values in components. Every token has a dark and a light value (`:root` and `:root[data-theme=light]`).

| Token | Use |
| --- | --- |
| `--bg`, `--frame`, `--card`, `--card2` | Page, rounded page frame, cards, inner panels, fields and hovers |
| `--line`, `--line2` | Dividers; borders of controls and dialogs |
| `--fg`, `--mut`, `--dim` | Text; secondary text; unselected tab and nav text |
| `--acc`, `--accs`, `--accfg` | Primary actions and selected states; selected tint; text on the accent |
| `--fuel`, `--fuelfg` | Fill-up actions and the fuel chart only |
| `--up`, `--warn`, `--down` | Status: all clear or done, due soon, overdue or broken. `--upfg` and `--dangerfg` are the text on them |
| `--info`, `--check` | The job panel's schedule banner and failed-inspection banner |
| `--hover`, `--grid`, `--shadow` | Row hover, chart gridlines, shadow on menus and dialogs |

- **One primary colour.** Primary actions use the accent: the + button on Home and Car, Log, Save, Add, Continue. Amber is not a primary colour.
- **Amber has two meanings, kept apart.** `--fuel` is for fill-ups. `--warn` is the "due soon" status. Don't use one for the other.
- **Status colour is a tint.** A status pill or banner uses `color-mix(in srgb, var(--x) 14–18%, transparent)` behind `var(--x)` text, so light mode follows.
- **Avatar initials** are `#0b0b0b` on the person's colour.
- **Contrast.** Text is at least 4.5:1, or 3:1 at 24px and up. White text on `--down` fails, so the danger button uses `--dangerfg`. Colours that must be told apart also differ in lightness.

## Light and dark

- Settings → App → Theme: Dark (default), Light or System. It's per device and is set as `data-theme` on `<html>`.
- With no custom accent, the theme's own accent applies (near-white in dark, near-black in light). In light mode, `accentTheme(hex, true)` darkens a custom accent until it reads at 4.5:1 on white.
- Anything that can't use a CSS variable reads `document.documentElement.dataset.theme`. The Excalidraw whiteboard does.

## Type

| Role | Size |
| --- | --- |
| Page title (`.title`, Car name, Settings, Admin) | 38px desktop, 28px phone, Newsreader 600 |
| Job panel title | 28px desktop, 24px phone |
| Dialog and sheet title | 24px, Newsreader 600 |
| Card title (`.card-t`) | 15px, 600 |
| Body | 14px; controls 13px; hints 12px |
| Kicker / label | `.kicker` 12px and `.label` 10px, mono uppercase |

The onboarding hero line is the one exception, at a larger clamp.

## Sizes

- **36px** for every pill, tab, chip, button, search box and inline select. That includes car sub-tabs, job chips, the Board/List toggle (28px buttons in a 3px-padded group) and dialog buttons on desktop.
- **40px** for form fields (`.field`).
- **44px** for full-width footer buttons on phones only.
- **56px** for the phone + button, 18px from the corner, the same on Home and Car.
- Toggles are 44×26.

## Corners

There are three radii:

- **20** for cards and dialogs.
- **14** for inner panels, menus, segmented controls, task cards and banners.
- **10** for fields and segment buttons.

Pills are fully round (999). A phone bottom sheet is `24px 24px 0 0`, and the page frame is 24.

## Selected state

There's one look: an accent border (or `inset 0 0 0 1px var(--acc)`) with an `--accs` fill. It applies to pills, tabs, chips, tiles and side-nav items.

- Underline tabs (Settings on desktop, Board lanes) use a 2px accent underline. Board lanes use the lane's own colour, because that's data. Underline tab bars keep their own height: 40 for Board lanes, 44 for Settings.
- Toggles that are on use the accent, with `--accfg` for the knob.
- Unselected text is `--dim` or `--mut`, never a fixed grey.

## Controls

- Use the shared classes before writing styles: `.btn`, `.btn-p`, `.btn-fuel`, `.btn-danger`, `.field`, `.card`, `.menu`, `.menu-i`, `.icon-btn`.
- A link that opens something is underlined text, not a chip, for example "Last done …" in the job panel. Use a muted underline colour and a 3px offset.
- Controls are real `<button>`, `<a href>` or `<input>` + `<label>`. Icon-only buttons have an `aria-label`.

## Dialogs

- Use `Modal` and `Confirm` from `ui/Dialog.tsx`. Hand-built dialogs match them: `--card` background, `--line2` border, radius 20, padding 20–22, `--shadow`, and `role="dialog"` with `aria-modal="true"` on the box (not the scrim).
- On a phone, a dialog that rises from the bottom is a sheet with radius `24px 24px 0 0` and a grab handle.
- The phone + button opens the same Log sheet everywhere. On Home with several cars, each action asks which car.

## Layout order

The most-used thing comes first. Order changes never add, remove or hide functionality.

- Home: the cars come first. On desktop only the one-line Last job strip sits above them; on a phone the last job is in the bottom bar beside the + button, and Paperwork, Shopping list and Add a car are 44px circles in the header. The Due list always sits below the cars at every width, never above them.
- Car on a phone: the + button, then the group tabs, then the sub-tabs.
- Fuel log on a phone: Add fill-up and the stats come before the chart.
- Admin: People & roles first (and the default), then Sign-in.
