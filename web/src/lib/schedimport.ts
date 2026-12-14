// A service schedule (the maker's maintenance intervals) entered by hand, scanned or read from a PDF, matched to Garage's templates and added as reminders.
import { type Rec, type Reminder, TEMPLATES, templateRem, type Units } from './model.ts';
import { bestPages, key, parseSchedule, SCHED_QUERY, type SchedJob } from './manual.ts';

type Ask = (req: { prompt: string; json?: boolean; temperature?: number; images?: string[] }) => Promise<{ text?: string; error?: string }>;
const ASK = `List each job once with its normal-use interval, writing the time and distance exactly as the schedule does (both kilometres and miles where it gives both). Omit time or distance if it isn't given. Reply with JSON only:\n{"jobs": [{"job": "Engine oil and filter change", "time": "12 months", "distance": "10,000 km"}]}`;

/** Read a schedule from a PDF's pages (or any text): every number has to be in the pages. */
export async function scheduleFromText(ai: Ask, name: string, pages: string[], unit: Units = 'km'): Promise<SchedJob[]> {
  const ex = bestPages([{ name, pages }], SCHED_QUERY, 2600).slice(0, 5);
  if (!ex.length) throw new Error('Couldn’t find a maintenance schedule in that file. If it’s a scan, take photos of the pages instead.');
  const r = await ai({ json: true, temperature: 0, prompt: `You read a car's routine maintenance schedule. Use ONLY intervals stated in the pages below. ${ASK}\n\n--- PAGES ---\n${ex.map(x => `[p.${x.page}]\n${x.text}`).join('\n\n')}\n--- END ---` });
  if (r.error) throw new Error(r.error);
  return parseSchedule(r.text || '', ex.map(x => x.text).join('\n'), unit).jobs;
}

/** Read a schedule from photos of it. There's no text to check the numbers against, so the owner checks them in the list. */
export async function scheduleFromPhotos(ai: Ask, images: string[], unit: Units = 'km'): Promise<SchedJob[]> {
  const r = await ai({ json: true, temperature: 0, images, prompt: `These are photos of a car's routine maintenance schedule (a service schedule table or page). Use ONLY intervals you can read in the photos, not ones you know. ${ASK}` });
  if (r.error) throw new Error(r.error);
  return parseSchedule(r.text || '', r.text || '', unit).jobs;
}

/** The template a schedule item is: by name, or by a service template's words. Checks (tyre check, storage check) only match by name, so "tyre rotation" isn't a tyre check. */
export function tplFor(title: string) {
  const k = key(title);
  return k ? TEMPLATES.find(tp => key(tp[0]) === k) || TEMPLATES.find(tp => !tp[4] && tp[1].test(title)) : undefined;
}

/** Months as days, kept to whole years where it can be so they read "2 years". */
export const monthsToDays = (m: number) => (m > 0 ? (m % 12 === 0 ? (m / 12) * 365 : Math.round(m * (365 / 12))) : 0);

/** A reminder for a schedule item: the matched template's name, checklist and kind, with the schedule's own intervals. dist is in the garage's unit. */
export function scheduleRem(item: { title: string; days: number; dist: number }, tplName: string, vid: string, odo: number, unit: Units, recs: Rec[], TODAY: string): Reminder {
  const tp = TEMPLATES.find(t => t[0] === tplName), title = tp ? tp[0] : item.title.trim();
  const re = tp ? tp[1] : new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const r = templateRem([title, re, item.days, item.dist || '', tp ? tp[4] : false, tp ? tp[5] : []], vid, odo, unit, recs, TODAY);
  return { ...r, ...(item.days ? {} : { repeatDays: '' as const, dueDate: '' }), notes: 'From the service schedule' };
}
