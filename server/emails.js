// The HTML part of each email Garage sends, in the app's dark theme. Email-safe: nested presentation tables, inline
// styles only. The plain-text part (built in mailer.js) is always sent beside it. base: the app's address
// (Admin settings › Cloudflare tunnel › App URL); without it, links, buttons and the icon are left out.
const C = { bg: '#0b0b0b', card: '#151515', inset: '#1d1d1d', line: '#232323', fg: '#f2f2f2', body: '#d0d0d0', mut: '#8f8f8f', acc: '#ececec', up: '#3fcf8e', warn: '#e8b04b', down: '#f2685f' };
const SANS = "'Geist',Helvetica,Arial,sans-serif", SERIF = "'Newsreader',Georgia,serif", MONO = "'JetBrains Mono',monospace";
const T = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const link = (href, inner, style) => (href ? `<a href="${esc(href)}" style="${style}">${inner}</a>` : inner);
const label = (s, more = '') => `<div style="font:10px ${MONO};letter-spacing:.12em;text-transform:uppercase;color:${C.mut};${more}">${esc(s)}</div>`;
const plate = p => (p ? `<span style="font:700 11px ${MONO};letter-spacing:.06em;background:${C.fg};color:${C.bg};border-radius:6px;padding:3px 8px">${esc(p)}</span>` : '');
const inset = (inner, pad = '16px 18px', more = '') => `<table ${T} width="100%" style="background:${C.inset};border:1px solid ${C.line};border-radius:14px;${more}"><tr><td style="padding:${pad}">${inner}</td></tr></table>`;
const button = (href, text, top = 28) => (href ? `<table ${T} style="margin-top:${top}px"><tr><td style="background:${C.acc};border-radius:999px"><a href="${esc(href)}" style="display:block;padding:11px 22px;font:600 13px ${SANS};color:${C.bg};text-decoration:none">${esc(text)}</a></td></tr></table>` : '');
// Divided rows. cells: one '<td style="…">' string per row, or an array of them; each gets the row's padding and divider.
const rows = (cells, pad = 16) => `<table ${T} width="100%" style="border-top:1px solid ${C.line}">${cells.map((c, i) => `<tr>${[c].flat().map(x => x.replace('style="', `style="padding:${pad}px 0;${i < cells.length - 1 ? `border-bottom:1px solid ${C.line};` : ''}`)).join('')}</tr>`).join('')}</table>`;
const carHead = (base, v, name) => `<table ${T} width="100%"><tr><td style="font:600 15px ${SANS};color:${C.fg}">${link(base && `${base}/car/${encodeURIComponent(v.id)}`, esc(name), `color:${C.fg};text-decoration:none`)}</td><td align="right">${plate(v.plate)}</td></tr></table>`;
const settings = base => link(base && `${base}/settings`, 'Change in Settings › Notifications', `color:${C.acc}`);

/** The shared frame: header, card (kicker, title, body), footer. kc: kicker colour. gap: space under the title. */
export function shell({ base, subject, kicker, kc = C.mut, title, body, footer = '', gap = 24 }) {
  const icon = base ? `<td style="padding-right:10px"><img src="${esc(base)}/garage-icon-180.png" width="28" height="28" alt="" style="display:block;border-radius:7px"></td>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&amp;family=JetBrains+Mono:wght@400;600;700&amp;family=Newsreader:wght@600&amp;display=swap" rel="stylesheet"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg}">
<table ${T} width="100%" style="width:100%;background:${C.bg}"><tr><td align="center" style="padding:32px 20px">
<table ${T} width="600" style="width:100%;max-width:600px;font-family:${SANS};color:${C.fg}">
<tr><td style="padding:0 4px 20px"><table ${T}><tr>${icon}<td style="font:700 12px ${MONO};letter-spacing:.14em;color:${C.mut};text-transform:uppercase">Garage</td></tr></table></td></tr>
<tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:20px;padding:32px">
<div style="font:600 12px ${MONO};letter-spacing:.14em;text-transform:uppercase;color:${kc}">${esc(kicker)}</div>
<div style="font:600 32px/1.15 ${SERIF};color:${C.fg};margin:10px 0 ${gap}px">${esc(title)}</div>
${body}
</td></tr>
${footer ? `<tr><td style="padding:20px 4px 0;font-size:12px;line-height:1.6;color:${C.mut}">${footer}</td></tr>` : ''}
</table></td></tr></table></body></html>`;
}
const para = (s, more = '') => `<div style="font-size:15px;line-height:1.6;color:${C.body};${more}">${s}</div>`;

const KIND = { overdue: 'Overdue', soon: 'Due soon', mention: 'Mention', assigned: 'Assigned', parts: 'Parts', done: 'Done', blocker: 'Blocker', update: 'Update', signin: 'Sign-in' };
const KINDS = { overdue: 'overdue reminders', soon: 'reminders due soon', mention: 'mentions', assigned: 'assignments', parts: 'parts updates', done: 'finished tasks', blocker: 'blockers', update: 'Garage updates', signin: 'sign-in alerts' };
const and = xs => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1) : xs.join(''));
/** Where a notification opens in the app. */
const noteHref = (base, n) => !base ? '' : n.open?.kind === 'task' ? `${base}/task/${encodeURIComponent(n.open.taskId)}` : n.open?.kind === 'rem' ? `${base}/car/${encodeURIComponent(n.vid)}/reminders` : base;

/** 1a: new notifications. notes: notify.ts Notes. */
export function notesHtml({ base, subject, notes }) {
  const kinds = [...new Set(notes.map(n => KINDS[n.key] || n.key))];
  return shell({ base, subject, kicker: 'Notifications', title: notes.length === 1 ? '1 new thing needs you' : `${notes.length} new things need you`,
    body: rows(notes.map(n => {
      const col = n.key === 'overdue' ? C.down : n.key === 'blocker' ? C.warn : C.mut;
      const target = n.title.findLastIndex(x => x[1]); // the bold part the link opens is underlined
      const t = n.title.map(([s, b], i) => (b ? `<b style="font-weight:600${base && i === target ? ';border-bottom:1px solid #555' : ''}">${esc(s)}</b>` : esc(s))).join('');
      return `<td style="">${label(`${KIND[n.key] || n.key}${n.car && n.key !== 'update' ? ' · ' + n.car : ''}`, `color:${col};margin-bottom:6px`)}${base ? link(noteHref(base, n), t, `display:block;font-size:15px;line-height:1.4;color:${C.fg};text-decoration:none`) : `<div style="font-size:15px;line-height:1.4;color:${C.fg}">${t}</div>`}${n.excerpt ? `<div style="font-size:13px;color:${C.mut};margin-top:4px">${esc(n.excerpt)}</div>` : ''}</td>`;
    })) + button(base, 'Open Garage'),
    footer: `You get these because email is on for ${esc(and(kinds))}. ${settings(base)}` });
}

/** 1e: a new Garage release, for admins. */
export function updateHtml({ base, subject, version, items = [] }) {
  return shell({ base, subject, kicker: 'Update available', kc: C.up, title: `Garage ${version} is out`,
    body: (items.length ? rows(items.map(i => `<td style="font-size:14px;line-height:1.5;color:${C.fg}">${esc(i)}</td>`), 12) : '') + button(base, 'See what’s new'),
    footer: 'Only admins get this, since they can update Garage.' });
}

/** 1b: the reminder digest. cars: [{ v, name, items: [{ title, pill, rank, href? }] }]; stale: [{ v, name, last }]. */
export function digestHtml({ base, subject, weekly, date, cars, stale = [] }) {
  const pill = (s, rank) => `<span style="font-size:11px;background:${rank ? '#2b2415' : '#2e1a19'};color:${rank ? C.warn : C.down};border-radius:999px;padding:3px 10px;white-space:nowrap">${esc(s)}</span>`;
  const cell = 'padding:9px 0;border-top:1px solid #2a2a2a';
  const body = cars.map((c, i) => inset(carHead(base, c.v, c.name) + `<table ${T} width="100%" style="margin-top:10px">${c.items.map(it =>
    `<tr><td style="${cell};font-size:14px;color:${C.fg}">${link(it.href, esc(it.title), `color:${C.fg};text-decoration:none;display:block`)}</td><td align="right" style="${cell};padding-left:12px">${pill(it.pill, it.rank)}</td></tr>`).join('')}</table>`, '16px 18px', i < cars.length - 1 ? 'margin-bottom:12px' : '')).join('')
    + stale.map(s => `<div style="margin-top:12px;padding:14px 18px;border:1px dashed #333;border-radius:14px;font-size:13px;line-height:1.5;color:${C.mut}"><span style="font:10px ${MONO};letter-spacing:.12em;text-transform:uppercase">Odometer</span><br>Update the reading on the ${esc(s.name)} (${s.last ? 'last reading ' + esc(s.last) : 'no reading yet'}) so distance reminders stay accurate.${base ? `<br><a href="${esc(base)}/car/${encodeURIComponent(s.v.id)}" style="display:inline-block;margin-top:8px;font-weight:600;color:${C.acc};text-decoration:underline">Update odometer →</a>` : ''}</div>`).join('')
    + button(base, 'Open Garage to log the work');
  return shell({ base, subject, kicker: `${weekly ? 'Weekly' : 'Daily'} digest · ${date}`, title: `What’s due ${weekly ? 'this week' : 'today'}`, body,
    footer: `Sent ${weekly ? 'weekly, Mondays' : 'daily'} at 7am. ${settings(base)}` });
}

/** 1c: the monthly report, for admins. rows: [{ name, n, amount }]. */
export function reportHtml({ base, subject, month, total, count, rows: cars }) {
  const body = !cars.length ? para('Nothing was logged last month.') : `<div style="font-size:14px;color:${C.mut};margin-bottom:24px">Spent across ${count} entr${count === 1 ? 'y' : 'ies'}</div>
<div style="font:600 56px/1 ${SERIF};color:${C.fg};margin-bottom:28px">${esc(total)}</div>`
    + rows(cars.map(r => [`<td style="font-size:14px;color:${C.fg}">${esc(r.name)}<div style="font-size:12px;color:${C.mut};margin-top:2px">${r.n} entr${r.n === 1 ? 'y' : 'ies'}</div></td>`, `<td align="right" style="font:14px ${MONO};color:${C.fg}">${esc(r.amount)}</td>`]), 14)
    + button(base, 'See the full costs', 24);
  return shell({ base, subject, kicker: 'Monthly report', title: month, body, gap: cars.length ? 6 : 14, footer: 'Sent to admins on the 1st of each month. Turn it off in Admin settings › Email.' });
}

/** 1d: a sign-in from a new browser. */
export function signinHtml({ base, subject, name, browser, when, ip = '', place = '' }) {
  return shell({ base, subject, kicker: 'Security', kc: C.warn, title: `New sign-in for ${name}`, gap: 14,
    body: para(`${esc(name)} signed in to Garage from a browser it hasn’t seen before.`, 'margin-bottom:22px')
      + inset(`${label('Browser', 'margin-bottom:6px')}<div style="font:12px/1.5 ${MONO};color:${C.fg};word-break:break-all">${esc(browser)}</div>${label('When', 'margin:14px 0 6px')}<div style="font:12px ${MONO};color:${C.fg}">${esc(when)}</div>`
        + (ip ? `${label('IP address', 'margin:14px 0 6px')}<div style="font:12px ${MONO};color:${C.fg}">${esc(ip)}</div>` : '')
        + (place ? `${label('Location', 'margin:14px 0 6px')}<div style="font-size:13px;color:${C.fg}">${esc(place)} <span style="color:${C.mut}">(approximate, from Cloudflare)</span></div>` : ''))
      + `<div style="font-size:14px;line-height:1.6;color:${C.mut};margin-top:22px">If this wasn’t you, an admin can reset your sign-in in <b style="color:${C.fg};font-weight:600">Admin settings → People &amp; roles</b>.</div>`,
    footer: `Sign-in alerts are on for your account. ${settings(base)}` });
}

/** 1f: the test email from Admin settings › Email. */
export const testHtml = ({ base, subject, name }) => shell({ base, subject, kicker: 'Email is working', kc: C.up, title: 'This is a test from Garage', gap: 14, body: para(`Sent by ${esc(name)}. If you can read this, email is set up.`) });

/** 1g: an invite with a person's one-time setup code. link: the sign-in screen with the code filled in. */
export function inviteHtml({ base, subject, inviter, code, link: href }) {
  const btn = `<table ${T} width="100%" style="margin-top:20px"><tr><td align="center" valign="middle" style="background:${C.acc};border-radius:999px"><a href="${esc(href)}" style="display:block;padding:14px 28px;font:600 14px/20px ${SANS};color:${C.bg};text-decoration:none;text-align:center">Accept invite</a></td></tr></table>`;
  return shell({ base, subject, kicker: 'You’re invited', title: `${inviter} invited you to their garage`, gap: 14,
    body: para('Track servicing, plan projects and keep documents together for the cars you work on. Use the button below, or enter your invite code on the sign-in screen.', 'margin-bottom:24px')
      + inset(`${label('Your invite code', 'margin-bottom:10px')}<div style="font:700 32px ${MONO};letter-spacing:.14em;color:${C.fg}">${esc(code)}</div>${btn}`, '22px 18px', 'text-align:center')
      + `<div style="font-size:13px;line-height:1.6;color:${C.mut};margin-top:22px">Button not working? Paste this link into your browser:<br><a href="${esc(href)}" style="font:12px ${MONO};color:${C.acc};word-break:break-all">${esc(href)}</a></div>`,
    footer: 'This invite expires in 7 days and works once. If you weren’t expecting it, ignore this email.' });
}
