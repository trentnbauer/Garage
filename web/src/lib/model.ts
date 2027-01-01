// Garage data model (see DATA_MODEL.md in the design handoff) and the pure logic around it.
import type { Tyres } from './tyres.ts';
import { tl, locale, tx } from './i18n.ts';
import type { Recall } from './vin.ts';

export type Units = 'km' | 'mi';
export type Col = 'backlog' | 'next' | 'parts' | 'progress' | 'done'; // 'parts' is shown as On hold
export type RecType = 'Service' | 'Repair' | 'Inspection' | 'Upgrade' | 'Fuel' | 'Registration' | 'Insurance' | 'Other';
export type Drive = 'N/A' | 'Around the block' | 'Moving in garage';

export interface FileRef { id: string; name: string; type: string; size: number; src: string; at: string }
/** A workshop manual: the file, and its text page by page (a JSON file) for search and AI help. */
export interface Manual { id: string; name: string; title?: string; pages: number; size: number; at: string; src: string; text: string; marks?: { page: number; label: string }[]; toc?: { title: string; page: number; depth: number }[] } // marks: the owner's own page bookmarks; toc: contents Garage built for a PDF without its own
/** The owner's name for a manual, else its file name without the extension. */
export const manualName = (m: Manual) => m.title?.trim() || m.name.replace(/\.[a-z0-9]+$/i, '');
export interface OdoReading { date: string; odo: number; src: 'reading' | 'correction' | 'import'; key?: string }

export interface Vehicle {
  id: string; year: number | ''; make: string; model: string; nickname?: string; plate?: string; vin?: string;
  chassisCode?: string; colour?: string; usage?: 'daily' | 'weekend' | 'track' | 'storage';
  odometer: number | ''; odoAt?: string; engine?: string; transmission?: string; fuelType?: string; fuelSystem?: string;
  driverSide?: 'left' | 'right' | ''; // blank follows the garage's setting
  purchaseDate?: string; purchasePrice?: number | ''; purchaseOdo?: number | ''; estValue?: number | '' | null;
  regoExpiry?: string; regoTerm?: 3 | 6 | 12; insurer?: string; policyNo?: string; insuranceRenewal?: string; claimsPhone?: string;
  coverType?: string; agreedValue?: number | ''; premium?: number | ''; boughtFrom?: string;
  photo?: string; photoFrame?: { x: number; y: number; zoom: number }; docs?: (FileRef & { kind: 'rego' | 'rwc' | 'insurance' | 'purchase' })[]; specs?: Specs; manuals?: Manual[]; gallery?: { id: string; src: string; at: string; hash?: string }[];
  sold?: { date: string; price: number | null; to: string } | null; odoLog?: OdoReading[];
  recalls?: { at: string; items: Recall[] }; // the last US recall check (NHTSA), run by hand from Overview
  src?: string; srcKeys?: string[]; noteKeys?: string[];
  lanes?: Partial<Record<Lane, { name?: string; hidden?: boolean }>>; // To-do lanes renamed or hidden for this car
  aiFixes?: { id: string; text: string; at: string; by?: string }[]; // "This was wrong" notes on AI answers, sent with later questions about this car
  tyres?: Tyres; // tyre sets and tread readings
}

export type SpecRow = Record<string, string>;
// Groups by key (torque, fluids…) plus `custom` sections and `_shown` optional groups the user added.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Specs = Record<string, any>;

/** What an entry adds to your totals: nothing when it's marked as not your cost (work paid for before you owned the car). */
export const counted = (r: { cost?: unknown; notMine?: boolean }) => (r.notMine ? 0 : +((r.cost as number) || 0));
/** How the car was driven since the fill-up before this one; unset on older entries. */
export type Driving = 'town' | 'combined' | 'highway';
export interface Rec {
  id: string; vid: string; type: RecType; date: string; odo: number | ''; title: string; cost: number | null; labour?: number; notMine?: boolean;
  notes: string; where?: 'diy' | 'shop'; by?: string | null; files?: FileRef[]; checks?: { text: string; done: boolean }[];
  cardId?: string; gallons?: number; partial?: boolean; missed?: boolean; driving?: Driving; src?: string; remId?: string; remIds?: string[]; // remId: the reminder it completed; remIds: more ticked off with it
  actions?: string[]; // what was done: the task's Repair diagnosis entries
}

export interface Reminder {
  id: string; vid: string; title: string; dueDate: string; dueOdo: number | ''; repeatDays?: number | '';
  repeatMonths?: number; repeatDist?: number | ''; isCheck?: boolean; checklist?: string[]; notes?: string;
  repeatFrom?: 'done' | 'fixed'; lastDone?: string; done: boolean; auto?: 'rego' | 'ins'; src?: string;
  parts?: RemPart[]; // added to each card it raises on To-do, as Needed
  labour?: number; priority?: Task['priority']; // copied onto the task it starts, with notes (as its description) and the checklist
  manual?: boolean; lane?: Lane; // a saved job: never due, started by hand from New task or Reminders. lane: where Start puts it
}
export interface RemPart { name: string; partNo: string; qty: number; unit?: string }

export type DType = 'observation' | 'test' | 'result' | 'repair' | 'inspection' | 'ai'; // inspection: the failed item a fix came from; ai: an Ask AI answer, never picked by hand
export interface Activity {
  id: string; at: string; kind: 'event' | 'note'; text: string; by: string | null; pinned?: boolean; // pinned: the note shown at the top of the feed
  doneAt?: string; // a repair entry marked done on its own, before the job closes
  dtype?: DType; test?: { what: string; reading: string; spec?: string; verdict?: 'low' | 'high' | 'ok' }; // diagnosis entries (#47)
  editHistory?: { text: string; editedAt: string; editedBy: string | null }[]; // prior note text, newest edit first when displayed
  photos?: { id: string; src: string; video?: boolean; audio?: boolean }[]; // pictures, videos and voice notes added with a diagnosis entry
  chat?: { role: 'user' | 'ai'; text: string }[]; // an AI entry's whole Ask AI conversation; its text is the summary
  chatAt?: string; summed?: boolean; // last message time; the server summarises a chat once it's been idle an hour
}
// freq 'once': saved before it became 'rare', and shown as Rare.
export interface Fault { symptoms: string; conditions: string[]; since?: string; freq?: 'always' | 'often' | 'rare' | 'once'; suspect?: string }
export interface Task {
  id: string; title: string; type: string; priority: 'High' | 'Medium' | 'Low'; est: number; labour?: number; notMine?: boolean; note: string;
  drive?: Drive; assignee?: string; due?: string; photos?: { id: string; src: string; phase?: 'before' | 'after'; side?: 'left' | 'right'; hash?: string; at?: string }[];
  effort?: 'Low' | 'Medium' | 'High'; // how hard the job is; unset means unknown
  files?: FileRef[]; activity?: Activity[]; fault?: Fault; createdBy?: string | null; createdAt?: string; logged?: boolean; autoRec?: string; doneAt?: string; src?: string;
  lane?: Lane; scheduleId?: string; snoozedUntil?: string; checklist?: CheckItem[]; sourceInspectionId?: string; // scheduleId: the reminder that raised it
  num?: number; links?: TaskLink[]; // num: the task's #number; links: kept on one side, shown on both
  summary?: JobSummary; // the job's Summary tab (#39)
}
export type SumKey = 'cause' | 'evidence' | 'ruledOut' | 'next';
export interface SumLine { text: string; ref?: string } // ref: the activity entry it came from
/** Where a job is up to. ai: when AI last filled it; edited: sections written by hand, which a refill keeps. */
export interface JobSummary { cause: string; evidence: SumLine[]; ruledOut: SumLine[]; next: string; at: string; by?: string | null; ai?: string; edited?: SumKey[] }
export type LinkKind = 'blockedBy' | 'related' | 'duplicate' | 'parent';
export interface TaskLink { to: string; kind: LinkKind }
/** Each kind as read from the task holding it, then from the other task. */
export const LINKS: [LinkKind, string, string][] = [['blockedBy', tl('Blocked by'), tl('Blocks')], ['parent', tl('Sub-task of'), tl('Sub-task')], ['related', tl('Related to'), tl('Related to')], ['duplicate', tl('Duplicate of'), tl('Duplicated by')]];
export const tnum = (t: { num?: number }) => (t.num ? '#' + t.num : '');
export type Lane = 'maintenance' | 'repairs' | 'mods';
export interface CheckItem { id: string; label: string; result: null | 'pass' | 'fail'; note?: string; spec?: string; page?: string; part?: string } // spec: the figure the step needs, e.g. 25 Nm; page: a manual page, e.g. Haynes p.142; part: the id of a part the step uses
/** A step as one line, its figure after it. */
export const stepText = (c: Pick<CheckItem, 'label' | 'spec'>) => (c.spec ? `${c.label} · ${c.spec}` : c.label);
/** A task's lane: set by hand, else from where it came from or its type. */
// Before areas, a task's type was its kind of job (Repair, Upgrade…); cards saved then still carry it and get their lane from it.
export const laneOf = (t: Task): Lane => t.lane || (t.scheduleId || ['Inspection', 'Registration', 'Service'].includes(t.type) ? 'maintenance' : ['Upgrade', 'Bodywork', 'Electrical', 'Interior'].includes(t.type) ? 'mods' : 'repairs');
/** Which part of the car a task is on. Inspection and Registration are kept for cards raised by those schedules. */
export const AREAS = ['Engine', 'Cooling', 'Fuel & intake', 'Exhaust', 'Drivetrain', 'Brakes', 'Suspension & steering', 'Wheels & tyres', 'Electrical', 'Paint, body & rust', 'Interior', 'General'];
export const areaOf = (type: string) => (AREAS.includes(type) || type === 'Inspection' || type === 'Registration' ? type : type === 'Bodywork' || type === 'Body & rust' ? 'Paint, body & rust' : 'General');
export type Board = Record<Col, Task[]>;

export interface Part { // unit: '' or absent = counted; cost is per unit
  id: string; vid: string; cardId: string | null; recId?: string | null; name: string; partNo: string; vendor: string;
  qty: number; unit?: string; cost: number | ''; status: 'Needed' | 'Ordered' | 'In stock' | 'Installed' | 'Not used' | 'Sold'; url: string; sold?: { price: number; date: string }; files?: FileRef[]; at?: string; by?: string; src?: string; fromShelf?: string; // fromShelf: the spare it was taken from; sold: what it went for, all of the qty
  kind?: 'part' | CostKind; // labour and shipping are costs on a job, not parts; absent: worked out from the name (see costKind)
  single?: boolean; // single use: must be new each time (crush washers, stretch bolts)
}
export type CostKind = 'labour' | 'shipping' | 'fuel';
export const COSTNAME: Record<CostKind, string> = { labour: tl('Labour'), shipping: tl('Shipping'), fuel: tl('Fuel') };
/** Units a part can be measured in. '' is counted (each) and is always offered. */
export const UNITS: { u: string; label: string; sys: 'count' | 'metric' | 'imperial' }[] = [
  { u: '', label: tl('each'), sys: 'count' }, { u: 'pair', label: tl('pair'), sys: 'count' }, { u: 'set', label: tl('set'), sys: 'count' }, { u: 'kit', label: tl('kit'), sys: 'count' },
  { u: 'L', label: 'L', sys: 'metric' }, { u: 'ml', label: 'ml', sys: 'metric' }, { u: 'kg', label: 'kg', sys: 'metric' }, { u: 'g', label: 'g', sys: 'metric' }, { u: 'm', label: 'm', sys: 'metric' }, { u: 'cm', label: 'cm', sys: 'metric' },
  { u: 'qt', label: 'qt', sys: 'imperial' }, { u: 'gal', label: 'gal', sys: 'imperial' }, { u: 'fl oz', label: 'fl oz', sys: 'imperial' }, { u: 'lb', label: 'lb', sys: 'imperial' }, { u: 'oz', label: 'oz', sys: 'imperial' }, { u: 'ft', label: 'ft', sys: 'imperial' },
];
/** The units someone has turned on: their own choice, else counted units plus the garage's system (km → metric, mi → imperial). */
export const unitsOn = (u: Pick<User, 'partUnits'> | undefined, sys: Units) => u?.partUnits ?? UNITS.filter(x => x.u && (x.sys === 'count' || x.sys === (sys === 'km' ? 'metric' : 'imperial'))).map(x => x.u);
/** "4.5 L", "×2", or '' for one of something counted. */
export const fmtQty = (p: { qty: number; unit?: string }) => (p.unit ? `${+p.qty || 1} ${p.unit}` : +p.qty !== 1 && +p.qty > 0 ? `×${+p.qty}` : '');
/** A typed quantity: positive, up to 3 decimals, else 1. */
export const toQty = (v: unknown) => (+(v as number) > 0 ? Math.round(+(v as number) * 1000) / 1000 : 1);

export interface ShelfItem { id: string; name: string; partNo: string; qty: number; fits: string; at: string; src?: string; code?: string } // code: a scanned barcode
/** Shop supplies that get used up: sprays, cleaners, gloves, wax. Oil and fluids that go into a car are spares (ShelfItem). low: at or below it, it goes on the Shopping list (null: never). */
export interface Consumable { id: string; name: string; qty: number; unit: string; low: number | null; loc: string; at: string; code?: string }
/** ai: filled from the AI's memory and not checked by anyone yet; cleared when the value is edited. */
export interface ToolSpec { k: string; v: string; ai?: boolean }
export interface Tool { id: string; type: string; name: string; model: string; specs: ToolSpec[]; loc: string; lent: string; lentAt?: string; notes: string; at: string; code?: string; want?: boolean; files?: FileRef[] } // want: on the wishlist, not owned yet; files: its receipt, when filed from the paperwork inbox

export interface User {
  id: string; name: string; email?: string; provider?: string; color: string; role: 'admin' | 'member' | 'viewer'; removed?: boolean;
  lang?: string; locale?: string; // lang: the language they picked ('' or absent: their browser's); locale: their browser's, for server text
  mfa?: boolean; must2?: boolean; pinLen?: number; // mfa: the person always wants a second step after their PIN; must2 (sign-in list): they, or an admin, require one
  hasPin?: boolean; hasTotp?: boolean; passkeys?: { id: string; name: string; at: string }[]; apiKeys?: { id: string; name: string; at: string; used?: string; access?: 'full' | 'readings' | 'read' }[]; oauthLinks?: Record<string, string>; // provider → the email of the account linked in Settings → Security // PINs, TOTP secrets, passkey keys and API keys never leave the server
  seenTour?: boolean; // the first-visit questions have been answered (or skipped)
  start?: boolean; // show the getting-started list on Home, until it's hidden
  mainCar?: string; // the car they drive most, for Add fill-up on Home; '' = no main car, absent = the garage's daily driver
  savedBackup?: boolean; // has downloaded a backup
  inviteUntil?: string; // an unused invite or setup code runs out then
  partUnits?: string[]; // units offered when adding parts, set in Settings; absent = counted plus this garage's system
  notify?: { app?: Record<string, boolean>; email?: Record<string, boolean>; digest?: 'off' | 'daily' | 'weekly'; quiet?: [string, string] }; // set in Settings › Notifications
}

export interface Settings {
  units: Units; currency: string; soonDays: number; soonDist: number; accent: string; fullWidth: boolean;
  showTotals: boolean; fuelCents?: boolean; sideLabels?: 'lr' | 'dp'; driverSide?: 'left' | 'right'; tripUrl?: string; mechanics?: Mechanic[]; defaultSec: string; showDoneCol: boolean; showNextCol?: boolean; hideDoneDays: number; compact?: boolean;
  taskSeq?: number; // the last task number given out, so a deleted task's number isn't reused
}

export interface InboxItem { id: string; at: string; by: string; subject: string; files: FileRef[]; kind?: 'rego' | 'rwc' | 'insurance' | 'purchase' /* from a #rego, #insurance or #roadworthy tag in the subject */ }
/** Email-in (Admin › Email): the mailbox Garage reads. The password stays on the server. */
export interface MailInCfg { enabled: boolean; host: string; port: number; user: string; folder: string; address: string; useSmtp?: boolean; hasPass?: boolean; last?: string | null; error?: string | null }
/** A push destination (Admin › Email & push). Its URL and token stay on the server: only the host and whether a token is saved. */
export interface PushDest { id: string; type: 'discord' | 'ntfy' | 'homeassistant' | 'webhook'; name: string; enabled: boolean; events: string[]; lang?: string; host: string; hasToken: boolean; last?: string | null; error?: string | null }
export interface Garage {
  vehicles: Vehicle[]; records: Rec[]; reminders: Reminder[]; parts: Part[]; boards: Record<string, Board>;
  notes: Record<string, string>; shelf: ShelfItem[]; consumables: Consumable[]; tools: Tool[]; users: User[]; settings: Settings;
  inbox?: InboxItem[]; // emailed-in paperwork that named no task, waiting to be filed
  mailIn?: MailInCfg;
  push?: PushDest[];
  sessionMfa?: boolean; // this browser signed in with a second factor (or through Cloudflare Access, which counts as one)
  stepUp?: boolean; // this admin must confirm a second factor before Admin settings open
  auth: { signins: boolean; tfaTotp?: boolean; tfaPasskey?: boolean; pinAuto?: boolean; cfAccess?: boolean; tfaRequire?: 'off' | 'admins' | 'all' | 'settings'; google?: boolean; oEnforce?: boolean;
    sso?: { key: string; name: string }[]; // providers switched on and set up: one sign-in button each
    providers?: Record<string, OAuthProvider> }; // every provider's settings (admins); secrets stay on the server
  log: { id: string; at: string; by: string | null; vid: string | null; text: string; ref?: string }[]; // ref: the id of what a delete removed, so a link to it can say who deleted it
  /** Admin-set integrations, sent by the server. Their secrets stay there: only whether one is saved. */
  ai?: AiCfg; smtp?: SmtpCfg; tunnel?: TunCfg; crowdsec?: CsCfg; envLocked?: string[]; // variables set in the server's environment: they win again on restart
  aiUsage?: Record<string, { req: number; fail: number; inTok: number; outTok: number }>; // AI requests per month (YYYY-MM), counted by the server
  update?: { name: string; date: string; url: string; items: string[] }; // the newest Garage release, while this server runs an older one
}
export type OAuthProvider = { on: boolean; oName: string; issuer: string; clientId: string; scopes: string; allowed: string; googleRole: 'admin' | 'member'; hasSecret?: boolean };
export type CsCfg = { enabled: boolean; lapiUrl: string; proxies: string; failure: 'pass' | 'ban' | 'captcha'; fail2ban?: boolean; logAuth: boolean; banAfter: number; rateLimit: number; banScanners: boolean; turnstileSite: string; hasTurnstileSecret: boolean; hasKey: boolean; machineId: string; hasMachinePass: boolean; machineAuto?: boolean };
export type TunCfg = { enabled: boolean; accountId: string; appUrl: string; allow: string; appliedAt: string | null; error: string | null; hasToken: boolean; accessAud?: string; accessDomain?: string; status: 'stopped' | 'starting' | 'connected' | 'error'; since: string | null; runError: string | null; service: string };
/** One AI: where it is and how to ask it. error: why its last request failed. */
export type AiHelper = { provider: 'anthropic' | 'openai' | 'ollama'; model: string; baseUrl: string; hasKey: boolean; ctx: number; error?: string };
export type AiCfg = AiHelper & { enabled: boolean; more?: (AiHelper & { id: string })[]; shareSpecs: boolean; shareHistory: boolean; shareNotes: boolean; shareManual: boolean; small: 'auto' | 'on' | 'off' }; // more: AI 2 and on, asked in order when the ones before don't reply; small: small-model mode, auto = on for Ollama; ctx: Ollama's context size in tokens
export type SmtpCfg = { enabled: boolean; host: string; port: number; security: 'starttls' | 'ssl' | 'none'; user: string; fromName: string; fromAddr: string; replyTo: string; to: string; digest: 'off' | 'daily' | 'weekly'; overdue: boolean; blockers: boolean; summary: boolean; signin: boolean; hasPass: boolean; defaults?: 'app' | 'urgent' }; // digest/overdue/blockers/signin/to: before per-person settings

/** A mechanic: a name to assign tasks and history to. Not a user: no sign-in, no notifications. */
export type Mechanic = { id: string; name: string; removed?: boolean };
/** Signed-in people plus mechanics, for "assign to" lists. */
export const people = (g: Garage) => [...g.users.filter(u => !u.removed).map(u => ({ id: u.id, name: u.name, color: u.color, mech: false })), ...(g.settings.mechanics || []).filter(m => !m.removed).map(m => ({ id: m.id, name: m.name, color: '#8d9099', mech: true }))];
/** Name and colour for a user or mechanic id, removed ones included so history keeps its names. */
export const person = (g: Garage, id?: string | null): { name: string; color: string } | undefined => {
  if (!id) return undefined;
  const u = g.users.find(x => x.id === id); if (u) return u;
  const m = (g.settings.mechanics || []).find(x => x.id === id); return m && { name: m.name, color: '#8d9099' };
};
/** OAuth2 is the only way in (enforced). Off means profiles and PINs work, with the OAuth2 button beside them when it's on. Unset counts as enforced. */
export const oauthOnly = (a: Garage['auth']) => !!(a.signins && a.google && a.oEnforce !== false);
/** The sign-in buttons' names, for messages: "Google or Cloudflare". */
export const ssoNames = (a: Garage['auth']) => (a.sso || []).map(p => p.name).join(' or ') || 'OAuth2';
export const isMech = (g: Garage, id?: string | null) => !!id && !!(g.settings.mechanics || []).some(m => m.id === id);
export const SETTINGS0: Settings = { units: 'km', currency: '$', soonDays: 14, soonDist: 500, accent: '', fullWidth: false, showTotals: true, defaultSec: 'overview', showDoneCol: true, hideDoneDays: 7 };

// ---------- constants ----------
export const COLS: [Col, string, string][] = [['backlog', tl('Backlog'), '#8d9099'], ['next', tl('Do next'), '#b48cff'], ['parts', tl('On hold'), '#e8b04b'], ['progress', tl('In progress'), '#5b84ff'], ['done', tl('Done'), '#3fcf8e']];
/** The columns of work not yet done. */
export const OPEN: Col[] = ['backlog', 'next', 'parts', 'progress'];
/** Boards saved before Do next existed lack that column. */
export const emptyBoard = (): Board => ({ backlog: [], next: [], parts: [], progress: [], done: [] });
/** Column names in English, for saved activity text (shown through tlog()). */
export const COL_EN: Record<Col, string> = { backlog: 'Backlog', next: 'Do next', parts: 'On hold', progress: 'In progress', done: 'Done' };
export const COLNAME = Object.fromEntries(Object.entries(COL_EN).map(([k, v]) => [k, tl(v)])) as Record<Col, string>;
export const RTYPES: RecType[] = ['Service', 'Repair', 'Inspection', 'Upgrade', 'Fuel', 'Registration', 'Insurance', 'Other'];
export const TCOL: Record<string, string> = { Service: '#5b84ff', Repair: '#f2685f', Inspection: '#c9d65b', Upgrade: '#3fcf8e', Fuel: '#e8b04b', Registration: '#b48cff', Insurance: '#4fc3d9', 'Purchase of car': '#e8935b', Other: '#a3a6ad', Maintenance: '#5b84ff', Bodywork: '#e8935b', Electrical: '#e8b04b', Interior: '#b48cff',
  Engine: '#f2685f', Cooling: '#4fc3d9', 'Fuel & intake': '#e8935b', Exhaust: '#a3a6ad', Drivetrain: '#c98bff', Brakes: '#ff7f9d', 'Suspension & steering': '#5b84ff', 'Wheels & tyres': '#8fb3c9', 'Paint, body & rust': '#e8935b', 'Body & rust': '#e8935b', General: '#a3a6ad' };
export const DRIVE: Record<Drive, { rank: number; hint: string; color: string; label?: string }> = { 'N/A': { rank: 0, hint: tl('No limits'), color: '#8d9099' }, 'Around the block': { rank: 1, label: tl('Around town'), hint: tl('Short trips only / no highway'), color: '#e8b04b' }, 'Moving in garage': { rank: 2, label: tl('Not road-safe'), hint: tl('Not road-safe'), color: '#f2685f' } };
/** The one wording for a drive limit everywhere it shows. */
export const driveText = (d?: Drive | null) => (d && DRIVE[d]?.label) || '';
/** Tasks done out of all tasks on a board, every column counted: "24 of 65 done". */
export function taskCounts(board: Partial<Board> | undefined) {
  const done = (board?.done || []).length, open = OPEN.reduce((a, k) => a + (board?.[k] || []).length, 0);
  return { done, open, total: done + open, text: `${done} of ${done + open} done` };
}
export const UCOLORS = ['#5b84ff', '#3fcf8e', '#e8b04b', '#f2685f', '#b48cff', '#4fc3d9'];
export const SECS = { overview: tl('Overview'), details: tl('Car details'), specs: tl('Specs'), tyres: tl('Tyres'), board: tl('To-do'), photos: tl('Build photos'), history: tl('Service history'), fuel: tl('Fuel log'), reminders: tl('Reminders'), parts: tl('Parts'), notes: tl('Notes'), manual: tl('Workshop manual'), costs: tl('Costs'), spares: tl('Spare parts'), consumables: tl('Consumables'), tools: tl('Tools') };
export type Sec = keyof typeof SECS;
export const STATUS_COL = ['#f2685f', '#e8b04b', '#b5b5b5'];
export const FUELS = ['Petrol — 91 / Regular', 'Petrol — 95 / Mid-grade', 'Petrol — 98 / Premium', 'E10', 'E85', 'Diesel', 'LPG'];
/**
 * Labour, shipping and fuel are costs, not parts: no status, never on a shopping list, never "needed", but still in the job's cost.
 * Older data (and receipt imports) logged them as parts named "Labour" or "Caliper Shipping", so a name says so when `kind` is absent.
 */
export const costKind = (p: Pick<Part, 'name' | 'kind'>): CostKind | null => {
  if (p.kind) return p.kind === 'part' ? null : p.kind;
  const n = (p.name || '').trim();
  return /^labou?r\b/i.test(n) ? 'labour' : /^(shipping|freight|postage)\b|\b(shipping|freight|postage)( (cost|fee|charge)s?)?$/i.test(n) ? 'shipping' : null;
};
export const isCost = (p: Pick<Part, 'name' | 'kind'>) => costKind(p) !== null;
export const PSTAT: Part['status'][] = ['Needed', 'Ordered', 'In stock', 'Installed', 'Not used', 'Sold'];
/** The statuses a click steps through; Sold needs a price, so it's picked in Edit part. */
export const PCYCLE = PSTAT.slice(0, 4);
/** A sold part: what it cost, what it went for, the profit (or loss, below 0), and how much it changes the car's costs.
 * A part already in a service entry has its cost counted there, so only the sale comes off; otherwise the loss is added. */
export function partSale(p: Part) {
  const paid = Math.round(+(p.cost || 0) * (p.qty || 1) * 100) / 100, got = +(p.sold?.price || 0), net = Math.round((got - paid) * 100) / 100;
  return { paid, got, net, spend: p.recId ? -got : -net, date: p.sold?.date || '' };
}
/** What a job's bought-but-not-used parts cost: part of the job's cost, never of its service entry. */
export const unusedTotal = (parts: Part[], cardId: string) => Math.round(parts.filter(p => p.cardId === cardId && !p.recId && p.status === 'Not used').reduce((a, p) => a + +(p.cost || 0) * (p.qty || 1), 0) * 100) / 100;
/** What a task's own service entry costs: its estimate less anything bought and not used. */
export const jobRecCost = (parts: Part[], c: Pick<Task, 'id' | 'est'>) => Math.max(0, Math.round(((+c.est || 0) - unusedTotal(parts, c.id)) * 100) / 100);
/** Parts in hand for a job: bought and here (In stock, Installed, or bought and Not used). Board and job card both count these. */
export const inHand = (ps: Part[]) => ps.filter(p => ['In stock', 'Installed', 'Not used'].includes(p.status));
/** Money on open jobs: spent (parts bought, whatever happened to them since), still to spend (the rest of each job's estimate) and how many parts have no price yet. */
export function jobMoney(parts: Part[], cards: Pick<Task, 'id' | 'est'>[]) {
  let spent = 0, est = 0, unpriced = 0;
  for (const c of cards) {
    est += +c.est || 0;
    for (const p of parts) if (p.cardId === c.id) {
      if (p.cost === '' || p.cost == null) { if (p.status !== 'Not used') unpriced++; }
      else if (p.status !== 'Needed') spent += +p.cost * (p.qty || 1);
    }
  }
  spent = Math.round(spent * 100) / 100;
  return { spent, toGo: Math.max(0, Math.round((est - spent) * 100) / 100), unpriced };
}
export const PRIO: Record<string, string> = { High: '#f2685f', Medium: '#e8b04b', Low: '#8d9099' };
export const PCOL: Record<string, string> = { Needed: '#f2685f', Ordered: '#e8b04b', 'In stock': '#5b84ff', Installed: '#3fcf8e', 'Not used': '#b48cff', Sold: '#8d9099' };
/** The grade of the last fill-up, else the car's fuel type. */
export const lastGrade = (g: Garage, vid: string) => g.records.filter(r => r.vid === vid && r.type === 'Fuel' && r.title && r.title !== 'Fill-up').sort((a, b) => b.date.localeCompare(a.date))[0]?.title || g.vehicles.find(v => v.id === vid)?.fuelType || FUELS[0];

// ---------- dates ----------
export const liso = (x: Date) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
export const today = () => liso(new Date());
export const days = (a: string, b: string) => Math.round((+new Date(b + 'T00:00') - +new Date(a + 'T00:00')) / 864e5);
/** Whole years and months from one date to another, e.g. "3 years, 4 months". */
export function ownedFor(from: string, to: string) {
  const a = new Date(from + 'T00:00'), b = new Date(to + 'T00:00');
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0);
  if (m < 0) return '';
  const y = Math.floor(m / 12); m %= 12;
  return [y ? `${y} year${y > 1 ? 's' : ''}` : '', m || !y ? `${m} month${m === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
}
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00'); x.setDate(x.getDate() + n); return liso(x); };
/** The same day n months on, or the month's last day when it has no such day (31 Aug + 6 months is 28 Feb, not 3 Mar). */
export const addMonths = (d: string, n: number) => { const x = new Date(d + 'T00:00'), day = x.getDate(); x.setMonth(x.getMonth() + n); if (x.getDate() !== day) x.setDate(0); return liso(x); };
/** Whether text is a real day written YYYY-MM-DD: not 2026-02-31. */
export const realDay = (d: unknown) => { const t = typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(d + 'T00:00:00Z') : NaN; return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };
// Yearly repeats use calendar years so a leap day doesn't drift.
export const nextDue = (d: string, n: number) => (n && n % 365 === 0 ? addMonths(d, (n / 365) * 12) : addDays(d, n));
// Making a formatter is slow and lists show hundreds of dates, so each is made once. In UTC, so a kept one stays right when the device changes time zone.
const fmts = new Map<string, Intl.DateTimeFormat>();
function dfmt(d: string, year?: 'numeric') {
  const k = locale() + (year || ''), x = new Date(d + 'T00:00Z');
  if (Number.isNaN(+x)) return 'Invalid Date';
  if (!fmts.has(k)) fmts.set(k, new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year, timeZone: 'UTC' }));
  return fmts.get(k)!.format(x);
}
export const fdate = (d?: string) => (d ? dfmt(d, 'numeric') : '—');
export const sdate = (d?: string) => (d ? dfmt(d) : '—');
export const uid = () => Math.random().toString(36).slice(2, 9);
export const tint = (hex: string, a: string) => hex + a;

// ---------- formatting ----------
export function money(n: number | null | '' | undefined, cur: string, dec?: boolean) {
  if (n == null || n === '') return '—';
  const x = Math.round(Number(n) * 100) / 100, d = dec || x % 1 !== 0;
  return cur + x.toLocaleString(locale(), { minimumFractionDigits: d ? 2 : 0, maximumFractionDigits: d ? 2 : 0 });
}
export const dist = (n: number | '' | null | undefined, u: Units) => (n === '' || n == null ? '—' : Number(n).toLocaleString(locale()) + ' ' + u);

/** The user-set accent, clamped to a readable lightness, with the text colour that sits on it. */
export function accentTheme(hex?: string, light = false) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return light ? { acc: '#1b1b1b', accs: 'rgba(0,0,0,.07)', fg: '#f4f3f1' } : { acc: '#ececec', accs: 'rgba(255,255,255,.09)', fg: '#0b0b0b' };
  let r = parseInt(hex!.slice(1, 3), 16) / 255, g = parseInt(hex!.slice(3, 5), 16) / 255, b = parseInt(hex!.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hh = 0, ss = 0, l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; ss = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh /= 6; }
  const f = (p: number, q: number, t: number) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  const rgb = (l: number) => { const q = l < 0.5 ? l * (1 + ss) : l + ss - l * ss, p = 2 * l - q; return ss ? [f(p, q, hh + 1 / 3), f(p, q, hh), f(p, q, hh - 1 / 3)] : [l, l, l]; };
  const lumOf = ([r, g, b]: number[]) => 0.2126 * r ** 2.2 + 0.7152 * g ** 2.2 + 0.0722 * b ** 2.2;
  // Dark theme: light enough to stand out. Light theme: darkened until it reads as text on white (4.5:1).
  l = light ? Math.min(0.5, l) : Math.min(0.82, Math.max(0.5, l));
  while (light && l > 0.05 && 1.05 / (lumOf(rgb(l)) + 0.05) < 4.5) l -= 0.02;
  [r, g, b] = rgb(l);
  const to = (x: number) => Math.round(x * 255), lum = lumOf([r, g, b]);
  return { acc: '#' + [r, g, b].map(x => to(x).toString(16).padStart(2, '0')).join(''), accs: `rgba(${to(r)},${to(g)},${to(b)},.16)`, fg: lum > 0.28 ? '#0b0b0b' : '#ffffff' };
}

// ---------- fuel ----------
/** Economy per fill-up in distance per volume. Partial fills roll into the next full tank; a missed fill-up resets the baseline. */
/** Full-tank fills before fuel economy is firm; from ECON_EARLY it shows, marked early. */
export const ECON_FULLS = 3, ECON_EARLY = 2;
export const fullTanks = (fl: Rec[]) => fl.filter(r => r.type === 'Fuel' && r.gallons && !r.partial && !r.missed).length;
/** Fuel spend per km (or mile) over the distance the fill-ups span. The first fill's fuel was burnt before the first reading, so it isn't counted. Works from the second fill. */
export function fuelPerDist(recs: Rec[]) {
  const fl = recs.filter(r => r.type === 'Fuel' && +r.odo > 0).sort((a, b) => +a.odo - +b.odo || a.date.localeCompare(b.date));
  const d = fl.length > 1 ? +fl[fl.length - 1].odo - +fl[0].odo : 0;
  return d > 0 ? fl.slice(1).reduce((a, r) => a + +(r.cost || 0), 0) / d : null;
}
export const drivingName = (d?: Driving) => (d === 'town' ? tl('In town') : d === 'highway' ? tl('Highway') : d === 'combined' ? tl('Combined') : '');
export function econSeries(fl: Rec[]) {
  let lastFull: Rec | null = null, acc = 0, d0 = 0, gal = 0, uses = new Set<Driving | undefined>();
  const by: Record<Driving, { d: number; gal: number }> = { town: { d: 0, gal: 0 }, combined: { d: 0, gal: 0 }, highway: { d: 0, gal: 0 } };
  const rows: { r: Rec; d: number | null; e: number | null }[] = [];
  fl.forEach((r, i) => {
    const prev = i ? fl[i - 1] : null, d = prev ? +r.odo - +prev.odo : null;
    let e: number | null = null;
    if (r.missed) { lastFull = r.partial ? null : r; acc = 0; uses.clear(); rows.push({ r, d, e }); return; }
    if (lastFull) {
      acc += +(r.gallons || 0); uses.add(r.driving);
      if (!r.partial && acc > 0) {
        const dd = +r.odo - +lastFull.odo; e = dd / acc; d0 += dd; gal += acc;
        // Town and highway count only when every fill-up in the stretch says so; a mix is combined, and one with an unset fill-up isn't counted.
        if (!uses.has(undefined)) { const b = by[uses.size > 1 ? 'combined' : [...uses][0]!]; b.d += dd; b.gal += acc; }
      }
    }
    if (!r.partial) { lastFull = r; acc = 0; uses.clear(); }
    rows.push({ r, d, e });
  });
  const of = (k: Driving) => (by[k].gal ? by[k].d / by[k].gal : null);
  return { rows, avg: gal ? d0 / gal : null, dist: d0, by: { town: of('town'), combined: of('combined'), highway: of('highway') } };
}

/** The Fuel tank row of Specs › Fluids, always first (added blank when missing). */
export function fluidRows(sp: Specs | undefined): SpecRow[] {
  const rows: SpecRow[] = [...(sp?.fluids || [])], i = rows.findIndex(r => /^fuel tank$/i.test((r?.system || '').trim()));
  return i < 0 ? [{ system: 'Fuel tank' }, ...rows] : [rows[i], ...rows.filter((_, j) => j !== i)];
}
/** Tank size from the Fuel tank capacity cell, only when it's written in the garage's own volume unit (L for km, gal for miles); sub-tanks add up ("95 L + 45 L"). A capacity in the other unit isn't converted, so it gives none. */
export function tankSize(v: Vehicle, u: Units): number | null {
  const cap = fluidRows(v.specs)[0].capacity || '', n = (cap.match(/\d+(\.\d+)?/g) || []).reduce((a, x) => a + +x, 0);
  if (!n) return null;
  const gal = /gal/i.test(cap) ? true : /\bl\b|litre|liter|\dl/i.test(cap) ? false : u === 'mi';
  return gal === (u === 'mi') ? n : null;
}
/**
 * The economy of a fill-up being entered, against the car's usual. Economy is distance per volume, like econSeries.
 * Looks partial when the fuel is under 60% of what the car usually uses for that distance (after 3 full fills);
 * looks missed when the distance since the last fill is more than a tank's range.
 */
export function fillCheck(g: Garage, vid: string, odo: number, vol: number, u: Units) {
  const fl = g.records.filter(r => r.vid === vid && r.type === 'Fuel' && +r.odo > 0 && +r.odo < odo).sort((a, b) => +a.odo - +b.odo);
  const v = g.vehicles.find(x => x.id === vid), tank = v ? tankSize(v, u) : null, prev = fl[fl.length - 1];
  const es = econSeries(fl.filter(r => r.gallons)).rows.filter(x => x.e).map(x => x.e!).sort((a, b) => a - b);
  const median = es.length ? es[Math.floor(es.length / 2)] : null;
  let lf = fl.length - 1, used = vol;
  while (lf >= 0 && fl[lf].partial) used += +(fl[lf--].gallons || 0);
  const full = lf >= 0 ? fl[lf] : null, dist = full && odo > 0 ? odo - +full.odo : null;
  const econ = dist && used > 0 ? dist / used : null, gap = prev ? odo - +prev.odo : null;
  let verdict: 'normal' | 'partial' | 'missed' | null = null;
  if (median && tank && gap && gap > tank * median) verdict = 'missed';
  else if (median && es.length >= 3 && econ) verdict = used < (0.6 * dist!) / median ? 'partial' : 'normal';
  return { econ, dist, used, gap, median, tank, verdict, share: median && dist ? used / (dist / median) : null };
}

/**
 * A typed odometer reading against the car's other readings, for a warning under the field as it's typed.
 * strict (fill-ups, Update odometer): anything below the highest reading is an error, as saveRecord refuses it.
 * Otherwise (a log entry, maybe back-dated) it is compared with the readings either side of its date, and only warns.
 */
export function odoCheck(g: Garage, vid: string, raw: string, date: string, o: { u: Units; perDay: number; strict?: boolean; skip?: string; emptyOk?: boolean }): { kind: '' | 'red' | 'amber' | 'hint'; text: string } {
  const v = g.vehicles.find(x => x.id === vid), t = String(raw ?? '').trim(), n = +t, u = o.u;
  if (!v || (t !== '' && !Number.isFinite(n))) return { kind: '', text: '' };
  if (t === '') return o.emptyOk ? { kind: 'hint', text: tl('No reading: saved as unknown, so it won’t count toward distance reminders.') } : { kind: '', text: '' };
  if (!n) return o.strict ? { kind: 'red', text: tl('Enter the reading from the dash.') } : { kind: 'amber', text: tl('0 isn’t a reading. Leave it empty if you don’t know it, so it’s saved as unknown.') };
  const pts = [...g.records.filter(r => r.vid === vid && r.id !== o.skip && +r.odo > 0).map(r => ({ date: r.date, odo: +r.odo, src: r.type === 'Fuel' ? tl('Fill-up') : r.title })),
    ...(v.odoLog || []).filter(x => +x.odo > 0).map(x => ({ date: x.date, odo: +x.odo, src: tl('Odometer update') })),
    ...(+(v.odometer || 0) > 0 && (v.odoAt || o.strict) ? [{ date: v.odoAt || '', odo: +v.odometer!, src: tl('Odometer update') }] : [])];
  const top = (xs: typeof pts) => xs.reduce<(typeof pts)[number] | null>((a, x) => (!a || x.odo > a.odo ? x : a), null);
  const prev = o.strict ? top(pts) : top(pts.filter(x => x.date <= date));
  const next = o.strict ? null : pts.filter(x => x.date > date).reduce<(typeof pts)[number] | null>((a, x) => (!a || x.odo < a.odo ? x : a), null);
  const at = (x: (typeof pts)[number]) => ({ odo: x.odo.toLocaleString(locale()), u, when: x.date ? tl(' on {date}', { date: fdate(x.date) }) : '', src: x.src });
  if (prev && n === prev.odo || next && n === next.odo) return { kind: 'amber', text: tl('Same as the reading{when} ({src}). Copied from it? Check the dash, or leave it empty if you don’t know it.', at(prev && n === prev.odo ? prev : next!)) };
  if (prev && n < prev.odo) return o.strict ? { kind: 'red', text: tl('Lower than the last reading, {odo} {u}{when}. Check the dash, or fix the old reading in Service history.', at(prev)) }
    : { kind: 'amber', text: tl('Lower than {odo} {u}{when} ({src}), which is before this date. Wrong date or reading?', at(prev)) };
  if (next && n > next.odo) return { kind: 'amber', text: tl('Higher than {odo} {u}{when} ({src}), which is after this date. Wrong date or reading?', at(next)) };
  // The jump is measured from the highest dated reading (the car's own odometer may carry no date).
  const base = prev?.date ? prev : top(pts.filter(x => x.date && x.date <= date));
  if (base) {
    const d = Math.max(1, days(base.date, date)), per = (n - base.odo) / d;
    // A typo usually adds a digit: flag over 1,000 km (620 mi) a day, or a 5,000 km (3,100 mi) jump at ten times the car's usual rate.
    const far = u === 'km' ? 1 : 0.62;
    if (per > 1000 * far || (n - base.odo > 5000 * far && per > o.perDay * 10)) return { kind: 'amber', text: tl('+{x} {u} in {d} days, about {per} {u} a day. This car usually does about {wk} {u} a week. Typo?', { x: (n - base.odo).toLocaleString(locale()), u, d, per: Math.round(per).toLocaleString(locale()), wk: Math.round(o.perDay * 7).toLocaleString(locale()) }) };
  }
  return { kind: '', text: '' };
}

/** Fuel typed for a fill-up that is more than the tank holds (5% over, for the filler neck), or '' when it fits or the tank is unknown. */
export function fuelOver(v: Vehicle, vol: number, u: Units): string {
  const tank = tankSize(v, u), unit = u === 'km' ? 'L' : 'gal';
  return tank && vol > tank * 1.05 ? tl('{x} {unit} is more than this car’s {tank} {unit} tank. Typo, or is the tank size wrong in Details?', { x: +vol.toFixed(2), unit, tank: Math.round(tank) }) : '';
}

// ---------- reminders ----------
export function syncRego(vehicles: Vehicle[], reminders: Reminder[]) {
  const out = reminders.slice();
  const sync = (v: Vehicle, auto: 'rego' | 'ins', date: string | undefined, title: string, months: number) => {
    const i = out.findIndex(r => r.vid === v.id && r.auto === auto);
    if (!date || v.sold) { if (i > -1) out.splice(i, 1); return; }
    const base: Reminder = i > -1 ? out[i] : { id: uid(), vid: v.id, auto, title, dueDate: '', dueOdo: '', repeatDist: '', isCheck: false, checklist: [], done: false };
    const r: Reminder = { ...base, title: base.title || title, dueDate: date, repeatDays: months === 12 ? 365 : Math.round(months * 30.42), repeatMonths: months, done: false };
    if (i > -1) out[i] = r; else out.push(r);
  };
  vehicles.forEach(v => sync(v, 'rego', v.regoExpiry, 'Rego renewal', +(v.regoTerm || 12)));
  vehicles.forEach(v => sync(v, 'ins', v.insuranceRenewal, 'Insurance renewal', 12));
  return out;
}

/** The other way round from syncRego: when a change moves a rego or insurance reminder's date, the car's date follows, so the two don't disagree. */
export function carDates(was: Garage, g: Garage): Garage {
  let vehicles = g.vehicles;
  (g.reminders || []).forEach(r => {
    const k = r.auto === 'rego' ? 'regoExpiry' : r.auto === 'ins' ? 'insuranceRenewal' : null;
    if (k && !r.done && r.dueDate && r.dueDate !== was.reminders?.find(x => x.id === r.id)?.dueDate) vehicles = vehicles.map(v => (v.id === r.vid && v[k] && v[k] !== r.dueDate ? { ...v, [k]: r.dueDate } : v));
  });
  return vehicles === g.vehicles ? g : { ...g, vehicles };
}

export interface RemInfo { rank: 0 | 1 | 2; color: string; status: string; due: string; short: string; sortKey: number; pct: string; every: number; late: number; dueDate: string | null; daysLeft: number | null; dueOdo: number | null; distLeft: number | null }

/** The task that limits driving most: the strictest limit, then the highest priority. */
export function driveLimit(board: Partial<Board>) {
  let best: Task | null = null;
  const pr = (c: Task) => ({ High: 2, Medium: 1, Low: 0 })[c.priority] ?? 1;
  OPEN.forEach(k => (board[k] || []).forEach(c => {
    const d = c.drive && DRIVE[c.drive];
    if (d && d.rank > 0 && (!best || d.rank > DRIVE[best.drive!].rank || (d.rank === DRIVE[best.drive!].rank && pr(c) > pr(best)))) best = c;
  }));
  return best as Task | null;
}

/** Derived numbers and lookups for one garage snapshot. Built once per render. */
export class Calc {
  private kpd: Record<string, number> = {};
  /** Cars with enough driving data (3+ readings over 60+ days) for a dated forecast. */
  kpdOk: Record<string, boolean> = {};
  g: Garage;
  TODAY: string;
  constructor(g: Garage, TODAY = today()) { this.g = g; this.TODAY = TODAY; }
  get u() { return this.g.settings.units || 'km'; }
  get cur() { return this.g.settings.currency || '$'; }
  money = (n: number | null | '' | undefined, dec?: boolean) => money(n, this.cur, dec);
  dist = (n: number | '' | null | undefined) => dist(n, this.u);
  /** Fuel price per litre/gallon: 189.9¢ when the garage counts fuel in cents, else $1.899. */
  ppu = (n: number) => (this.g.settings.fuelCents ? (n * 100).toFixed(1) + '¢' : this.cur + n.toFixed(3));

  stats(v: Vehicle) {
    const recs = this.g.records.filter(r => r.vid === v.id);
    const sold = this.g.parts.filter(p => p.vid === v.id && p.status === 'Sold' && p.sold).map(p => ({ p, ...partSale(p) }));
    const notMine = new Set(Object.values(this.g.boards[v.id] || {}).flat().filter(t => t.notMine).map(t => t.id));
    // Bought and not used: in no service entry, so it counts by itself, on the day the part was added.
    const unused = this.g.parts.filter(p => p.vid === v.id && p.status === 'Not used' && !p.recId && !(p.cardId && notMine.has(p.cardId))).map(p => ({ p, spend: +(p.cost || 0) * (p.qty || 1), date: (p.at || this.TODAY).slice(0, 10) }));
    const total = Math.round((recs.reduce((a, r) => a + counted(r), 0) + [...sold, ...unused].reduce((a, x) => a + x.spend, 0)) * 100) / 100;
    const odo = Math.max(+v.odometer || 0, ...recs.map(r => +r.odo || 0));
    const fuel = recs.filter(r => r.type === 'Fuel' && r.gallons).sort((a, b) => +a.odo - +b.odo);
    const es = econSeries(fuel);
    const b = this.g.boards[v.id] || ({} as Board);
    const open = OPEN.reduce((a, k) => a + (b[k] || []).length, 0);
    // Economy from two full tanks (marked early until the third): no estimate before that.
    const fulls = fullTanks(fuel);
    return { recs, sold, unused, total, odo, econ: fulls >= ECON_EARLY ? es.avg : null, econDist: es.dist, fulls, econs: es.rows.filter(x => x.e).map(x => x.e!), open, doneN: (b.done || []).length };
  }

  /** km per day from the last year of readings, falling back to a guess from how the car is used. */
  kmPerDay(vid: string) {
    if (this.kpd[vid] != null) return this.kpd[vid];
    const v = this.g.vehicles.find(x => x.id === vid) || ({} as Vehicle);
    const pts: [string, number][] = this.g.records.filter(r => r.vid === vid && +r.odo > 0 && days(r.date, this.TODAY) <= 365).map(r => [r.date, +r.odo]);
    if (v.odoAt && v.odometer) pts.push([v.odoAt, +v.odometer]);
    (v.odoLog || []).forEach(x => { if (+x.odo > 0 && days(x.date, this.TODAY) <= 365) pts.push([x.date, +x.odo]); });
    pts.sort((a, b) => a[0].localeCompare(b[0]));
    let rate: number | null = null;
    if (pts.length >= 2) { const d = days(pts[0][0], pts[pts.length - 1][0]), k = pts[pts.length - 1][1] - pts[0][1]; if (d >= 21 && k > 0) rate = k / d; this.kpdOk[vid] = rate != null && pts.length >= 3 && d >= 60; }
    if (rate == null) rate = ({ daily: 40, weekend: 10, track: 5 } as Record<string, number>)[v.usage || 'weekend'] || 10;
    return (this.kpd[vid] = rate);
  }

  kmPause(vid: string) {
    const v = this.g.vehicles.find(x => x.id === vid);
    if (v?.usage === 'storage') return 'in storage';
    const b = this.g.boards[vid] || ({} as Board);
    return OPEN.some(k => (b[k] || []).some(c => c.drive === 'Moving in garage')) ? 'it’s limited to moving in the garage' : '';
  }

  /** A distance repeat with no due reading counts from the odometer of the entry it was last done in. '' if unknown. */
  odoFromHistory(r: Reminder): number | '' {
    if (!+(r.repeatDist || 0) || !r.lastDone) return '';
    const that = this.g.records.filter(x => x.vid === r.vid && x.date === r.lastDone && +x.odo > 0);
    const linked = that.filter(x => x.remId === r.id || x.remIds?.includes(r.id));
    const odo = Math.max(0, ...(linked.length ? linked : that).map(x => +x.odo));
    return odo ? odo + +r.repeatDist! : '';
  }

  /** Status of a reminder: whichever of the date or distance limit comes first. */
  remInfo(r: Reminder, odo: number): RemInfo {
    const u = this.u, sw = +this.g.settings.soonDays || 14, sd = +this.g.settings.soonDist || 500;
    // A reminder that repeats by distance alone and has a due reading is judged by distance; a date left on it is ignored.
    const distOnly = !+(r.repeatDays || 0) && !r.repeatMonths && +(r.repeatDist || 0) > 0 && r.dueOdo !== '' && r.dueOdo != null;
    const dueDate = distOnly ? '' : r.dueDate || (r.repeatDays && r.lastDone ? nextDue(r.lastDone, +r.repeatDays) : '');
    const dD = dueDate ? days(this.TODAY, dueDate) : null;
    const dueOdo = r.dueOdo !== '' && r.dueOdo != null ? r.dueOdo : this.odoFromHistory(r);
    const hasOdo = dueOdo !== '', left = hasOdo ? +dueOdo - odo : null;
    const pause = hasOdo && left! > 0 ? this.kmPause(r.vid) : '', kpd = this.kmPerDay(r.vid);
    const estD = hasOdo ? (left! <= 0 ? 0 : pause ? null : Math.round(left! / kpd)) : null;
    const odoOver = hasOdo && left! <= 0, dateOver = dD != null && dD <= 0, overdue = odoOver || dateOver;
    const soon = !overdue && ((dD != null && dD <= sw) || (hasOdo && left! <= sd) || (estD != null && estD <= sw));
    const kmTxt = (n: number) => Math.abs(n).toLocaleString(locale()) + ' ' + u;
    let due: string, short: string;
    if (dateOver) { due = fdate(dueDate) + ' · ' + (dD ? tl('{n}d overdue', { n: -dD! }) : tl('due today')); short = dD ? tl('{n} days overdue', { n: -dD! }) : tl('due today'); }
    else if (odoOver) { due = tl('at {at} · {n} over', { at: this.dist(dueOdo), n: kmTxt(left!) }); short = tl('{n} over', { n: kmTxt(left!) }); }
    else if (dD != null && (estD == null || dD <= estD)) { due = fdate(dueDate) + ' · ' + tl('in {n}d', { n: dD }); short = tl('in {n} days', { n: dD }); }
    // A dated forecast needs real driving data and a date within five years; otherwise just the distance left.
    else if (estD != null && this.kpdOk[r.vid] && estD <= 1826) { const est = addDays(this.TODAY, estD); due = tl('at {at} · {n} to go · ≈ {date} at {rate} {u}/wk', { at: this.dist(dueOdo), n: kmTxt(left!), date: fdate(est), rate: Math.round(kpd * 7), u }); short = tl('{n} to go · ≈ {date}', { n: kmTxt(left!), date: sdate(est) }); }
    else if (!hasOdo) { due = tl('No date or distance set'); short = tl('not scheduled'); }
    else { due = tl('at {at} · {n} to go', { at: this.dist(dueOdo), n: kmTxt(left!) }) + (pause ? ' · ' + tl('date estimate paused while {x}', { x: pause }) : ''); short = tl('{n} to go', { n: kmTxt(left!) }); }
    if (!hasOdo && +(r.repeatDist || 0)) due += ' · ' + tl('distance not tracked');
    let pct = 0;
    if (dD != null) pct = Math.max(pct, Math.min(1, 1 - dD / (+(r.repeatDays || 0) || 180)));
    if (hasOdo) pct = Math.max(pct, Math.min(1, 1 - left! / (+(r.repeatDist || 0) || 3000)));
    const rank = (overdue ? 0 : soon ? 1 : 2) as 0 | 1 | 2;
    const sortKey = Math.min(dD != null ? dD : Infinity, estD != null ? estD : hasOdo ? 1e5 : Infinity);
    // How often the job comes up, in days: the shorter of its time and distance intervals. Frequent jobs sort first when overdue.
    const every = Math.min(+(r.repeatDays || 0) || (r.repeatMonths ? r.repeatMonths * 30.4 : Infinity), +(r.repeatDist || 0) ? +r.repeatDist! / kpd : Infinity);
    // late: about how many days overdue, by date or by distance at this car's usual rate.
    const late = overdue ? Math.max(dD != null && dD < 0 ? -dD : 0, odoOver ? Math.round(-left! / kpd) : 0) : 0;
    return { dueDate: dueDate || null, daysLeft: dD, dueOdo: hasOdo ? +dueOdo : null, distLeft: left, rank, color: STATUS_COL[rank], status: [tl('Overdue'), tl('Due soon'), tl('Upcoming')][rank], due, short, sortKey, every, late, pct: Math.round(pct * 100) + '%' };
  }

  /** Why a due reminder isn't moving: its job on the board, that job's column, and a part still Needed or Ordered. */
  stuck(vid: string, remId: string) {
    const b = this.g.boards[vid];
    const k = b && OPEN.find(x => (b[x] || []).some(c => c.scheduleId === remId));
    if (!k) return null;
    const c = b[k].find(x => x.scheduleId === remId)!, ps = this.g.parts.filter(p => p.cardId === c.id);
    const part = ps.some(p => p.status === 'Ordered' && !isCost(p)) ? 'Ordered' : ps.some(p => p.status === 'Needed' && !isCost(p)) ? 'Needed' : '';
    return { c, k, part, text: part ? 'part ' + part.toLowerCase() : k === 'parts' ? 'job on hold' : '' };
  }

  /** Overdue by more than a year: most likely a stale record rather than a real job. */
  stale = (i: RemInfo) => i.late > 365;

  activeRems(v: Vehicle, odo = this.stats(v).odo) {
    return this.g.reminders.filter(r => r.vid === v.id && !r.done && !r.manual).map(r => ({ r, i: this.remInfo(r, odo) })).sort((a, b) => a.i.rank - b.i.rank || (a.i.rank ? 0 : a.i.every - b.i.every) || a.i.sortKey - b.i.sortKey);
  }

  /** One Due list: reminders plus tasks that block driving or have a target date. */
  dueFor(vs: Vehicle[], withUpcoming: boolean) {
    const soon = +this.g.settings.soonDays || 14;
    // grp: within the top rank, overdue jobs come before driving blockers. every: how often the job comes up, in days.
    type Item = { kind: 'rem'; v: Vehicle; r: Reminder; i: RemInfo; rank: number; grp: number; every: number; key: number }
      | { kind: 'task'; v: Vehicle; c: Task; k: Col; blk: boolean; rank: number; grp: number; every: number; key: number; color: string; status: string; due: string; short: string };
    const items: Item[] = [];
    vs.forEach(v => {
      const odo = this.stats(v).odo;
      const b = this.g.boards[v.id] || ({} as Board), open = OPEN.flatMap(k => b[k] || []);
      // A schedule's card stands for it, so the schedule is listed once (as itself) and hidden while its card is snoozed.
      const snoozed = new Set(open.filter(c => c.scheduleId && c.snoozedUntil && c.snoozedUntil > this.TODAY).map(c => c.scheduleId));
      this.g.reminders.filter(r => r.vid === v.id && !r.done && !r.manual && !snoozed.has(r.id)).forEach(r => { const i = this.remInfo(r, odo); if (!withUpcoming && i.rank === 2) return; items.push({ kind: 'rem', v, r, i, rank: i.rank, grp: 0, every: i.rank ? 0 : i.every, key: i.sortKey }); });
      OPEN.forEach(k => (b[k] || []).forEach(c => {
        if (c.scheduleId) return;
        const d = c.drive ? DRIVE[c.drive] : null, blk = !!(d && d.rank > 0), dd = c.due ? days(this.TODAY, c.due) : null;
        const rank = blk || (dd != null && dd < 0) ? 0 : dd != null && dd <= soon ? 1 : dd != null ? 2 : null;
        if (rank == null || (!withUpcoming && rank === 2)) return;
        items.push({ kind: 'task', v, c, k, blk, rank, grp: rank === 0 && !(dd != null && dd < 0) ? 1 : 0, every: rank ? 0 : Infinity, key: blk ? -1e6 - d!.rank : dd!, color: blk ? d!.color : STATUS_COL[rank],
          status: blk ? c.drive! : dd! < 0 ? tl('Overdue') : rank === 1 ? tl('Due soon') : tl('Planned'),
          due: blk ? tl('Blocker · {x} until fixed · {col}', { x: d!.hint.toLowerCase(), col: COLNAME[k] }) : tl('Task · target {date}', { date: fdate(c.due) }) + (dd! < 0 ? ' · ' + tl('{n}d late', { n: -dd! }) : dd === 0 ? ' · ' + tl('today') : ' · ' + tl('in {n}d', { n: dd })) + ' · ' + COLNAME[k],
          short: blk ? tl('{x} until fixed', { x: c.drive }) : dd! < 0 ? tl('{n} days late', { n: -dd! }) : dd === 0 ? tl('today') : tl('in {n} days', { n: dd }) });
      }));
    });
    return items.sort((a, b) => a.rank - b.rank || a.grp - b.grp || (a.every === b.every ? 0 : a.every - b.every) || a.key - b.key);
  }
}

// ---------- board ----------
/** The history type a finished task logs as: from its lane (Maintenance → Service, Repairs → Repair, Mods → Upgrade). */
export const recTypeFor = (t: Task): RecType => (t.type === 'Inspection' || t.type === 'Registration' ? t.type : ({ maintenance: 'Service', repairs: 'Repair', mods: 'Upgrade' } as const)[laneOf(t)]);
const ev = (text: string, by: string | null): Activity => ({ id: uid(), at: new Date().toISOString(), kind: 'event', text, by });

/** Move a task. Done logs it to service history and installs its in-stock parts; moving it back out undoes the auto entry. */
export function moveCard(g: Garage, vid: string, id: string, toCol: Col, idx: number, by: string | null, TODAY = today()): Garage {
  const b = structuredClone(g.boards[vid]);
  const f = (Object.keys(b) as Col[]).find(k => b[k].some(x => x.id === id));
  if (!f) return g;
  const fi = b[f].findIndex(x => x.id === id);
  let [card] = b[f].splice(fi, 1);
  if (f === toCol && fi < idx) idx--;
  let records = g.records, parts = g.parts, log = g.log;
  if (f !== toCol) {
    card = { ...card, activity: [...(card.activity || []), ev(tx('Moved from {x} to {x2}', { x: COL_EN[f], x2: COL_EN[toCol] }), by)] };
    log = [{ id: uid(), at: new Date().toISOString(), by, vid, text: tx('moved "{title}" to {x}', { title: card.title, x: COL_EN[toCol] }) }, ...log];
  }
  if (toCol === 'done' && f !== 'done') {
    if (!card.logged) {
      const v = g.vehicles.find(x => x.id === vid), odo = v ? new Calc(g, TODAY).stats(v).odo : 0;
      const rec: Rec = { id: uid(), vid, cardId: card.id, type: recTypeFor(card), date: TODAY, odo, title: card.title, cost: jobRecCost(parts, card), notMine: card.notMine, notes: 'From build board' + (card.note ? ' · ' + card.note : ''), by: isMech(g, card.assignee) ? card.assignee! : by };
      records = [rec, ...records];
      card = { ...card, logged: true, autoRec: rec.id, doneAt: TODAY };
    } else card = { ...card, doneAt: TODAY };
    const inst = parts.filter(p => p.cardId === id && p.status === 'In stock');
    card = { ...card, activity: [...(card.activity || []), ...inst.map(p => ev(tx('Marked “{x}” as installed', { x: p.name || 'a part' }), by))] };
    parts = parts.map(p => (p.cardId === id && p.status === 'In stock' ? { ...p, status: 'Installed' as const } : p));
  } else if (f === 'done' && toCol !== 'done') {
    if (card.autoRec) records = records.filter(r => r.id !== card.autoRec);
    card = { ...card, logged: card.autoRec ? false : card.logged, autoRec: undefined, doneAt: undefined };
  }
  b[toCol].splice(idx, 0, card);
  return { ...g, boards: { ...g.boards, [vid]: b }, records, parts, log };
}

// ---------- reminders ----------
export const fmtMonths = (m: number) => (m === 1 ? 'month' : m === 12 ? 'year' : m % 12 === 0 ? `${m / 12} years` : `${m} months`);
export const fmtEvery = (d: number) => (!d ? '' : d % 365 === 0 ? (d === 365 ? 'year' : `${d / 365} years`) : d >= 28 ? fmtMonths(Math.round(d / 30.42)) : d === 7 ? 'week' : `${d} days`);

// [title, history match, repeat days, repeat km, pass/fail check, checklist]
/** General intervals (whichever comes first) from common manufacturer schedules; a car's own manual wins. */
/** A repeat distance: one figure in the garage's own unit, or a km and a mile figure to pick from. Never converted from one to the other. */
export type Dist = number | '' | { km: number; mi: number };
export const distIn = (d: Dist, unit: Units): number | '' => (typeof d === 'object' ? d[unit] : d);
export const TEMPLATES: [string, RegExp, number, Dist, boolean, string[]][] = [
  ['Oil change', /oil change|oil &|oil and/i, 365, { km: 10000, mi: 6000 }, false, ['Engine oil', 'Oil filter']],
  ['Air filter', /air filter/i, 730, { km: 40000, mi: 25000 }, false, ['Air filter']],
  ['Brake fluid change', /brake fluid/i, 730, '', false, ['Check brake pads', 'Check rotors', 'Flush fluid']],
  ['Tyre check', /tyre|tire/i, 30, '', true, ['Inspect tyre tread', 'Check sidewalls for cracks or bulges', 'Pump up tyre pressure']],
  ['Coolant flush', /coolant/i, 730, '', false, ['Drain coolant', 'Flush system', 'Refill 50/50 mix', 'Bleed air from system']],
  ['Spark plugs', /spark plug|plugs/i, 1825, { km: 100000, mi: 60000 }, false, ['Remove and inspect plugs', 'Check and set gaps', 'Inspect leads for cracks', 'Anti-seize on threads']],
  ['Wheel alignment', /alignment/i, 365, { km: 10000, mi: 6000 }, false, ['Check tyre wear pattern', 'Set toe', 'Check camber and caster', 'Centre the steering wheel']],
  ['Timing belt', /timing belt/i, 1825, { km: 100000, mi: 60000 }, false, ['Timing belt', 'Tensioner and roller', 'Water pump', 'Cam and crank seals', 'Set timing marks']],
  ['Diff oil change', /diff/i, 1460, { km: 60000, mi: 40000 }, false, ['Drain diff', 'Inspect drain plug magnet', 'Refill 75W-90', 'Check for leaks after a drive']],
  ['Carburettor tune', /carb/i, 182, '', false, ['Balance carbs', 'Set idle mixture', 'Top up dashpot oil', 'Check linkage free play']],
  ['Cooling system check', /cooling/i, 30, '', true, ['Coolant level at cold', 'Hoses firm, no cracks', 'Radiator cap seal', 'Fan kicks in at temperature']],
  ['Battery tender check', /battery/i, 30, '', true, ['Tender connected', 'Terminals clean and tight', 'Resting voltage above 12.6 V']],
  ['Pre-track inspection', /track/i, 30, '', true, ['Torque wheel nuts', 'Check brake pad thickness', 'Check fluid levels', 'Look for leaks under the car', 'Helmet and harness ready']],
  ['Storage check', /storage/i, 30, '', true, ['Battery tender connected', 'Tyre pressures', 'Check for rodents', 'Run engine to temperature']],
  ['Annual inspection', /\bmot\b|roadworthy|annual inspection|^inspection/i, 365, '', true, ['Lights & indicators', 'Brakes & handbrake', 'Tyres & wheels', 'Steering & suspension', 'Seatbelts', 'Exhaust & emissions', 'Windscreen, wipers & washers', 'Horn', 'Body & chassis corrosion', 'VIN & plates legible']],
  ['Monthly safety check', /safety (inspection|check)/i, 30, '', true, ['Lights & indicators', 'Brake pedal feel', 'Tyre tread depth', 'Tyre pressure', 'Wipers & washers']],
];
export function fuelSys(v: Partial<Vehicle>) {
  if (v.fuelSystem) return v.fuelSystem;
  const e = ((v.engine || '') + ' ' + (v.fuelType || '')).toLowerCase();
  if (/electric/.test(e)) return 'Electric'; if (/diesel|tdi|crd/.test(e)) return 'Diesel';
  if (/carb|\bsu\b|weber|dellorto|solex/.test(e)) return 'Carburettor'; if (/efi|inject|\bfi\b|jetronic|motronic|mpfi|\bgdi\b/.test(e)) return 'Fuel injection';
  const y = +(v.year || 0); return !y ? '' : y >= 1986 ? 'Fuel injection' : y < 1980 ? 'Carburettor' : '';
}
/** Templates are filtered by fuel system: no carb tune on an injected car, no oil change on an EV. */
export function tplApplies(tp: typeof TEMPLATES[0], v: Partial<Vehicle>) {
  const fs = fuelSys(v), n = tp[0];
  if (/Carburettor/.test(n)) return fs === 'Carburettor' || fs === '';
  if (n === 'Spark plugs') return fs !== 'Diesel' && fs !== 'Electric';
  if (['Oil change', 'Timing belt', 'Coolant flush'].includes(n)) return fs !== 'Electric';
  return true;
}
/** A reminder from a template, due from the last matching entry in the car's history (or today). */
export function templateRem(tp: typeof TEMPLATES[0], vid: string, odo: number, unit: Units, recs: Rec[], TODAY = today()): Reminder {
  const [title, re, rd, km, isCheck, checklist] = tp, dist = distIn(km, unit);
  const l = recs.filter(r => r.vid === vid && r.type !== 'Fuel' && re.test(r.title || '')).sort((x, y) => y.date.localeCompare(x.date))[0];
  const base = l ? l.date : TODAY, bo = l ? +l.odo || odo : odo;
  return { id: uid(), vid, title, dueDate: addDays(base, rd), dueOdo: dist ? bo + dist : '', repeatDays: rd, repeatDist: dist, isCheck, checklist: [...checklist], notes: '', repeatFrom: 'done', done: false, ...(l ? { lastDone: l.date } : {}) };
}

/** Every reminder an entry ticked off. */
/** Parts used on a history entry: its own, plus those of the task it was logged from. */
export function recParts(g: Garage, r: Rec): Part[] {
  const card = Object.values(g.boards[r.vid] || {}).flat().find(c => c.autoRec === r.id || (!!r.cardId && c.id === r.cardId));
  return g.parts.filter(p => p.recId === r.id || (!!card && p.cardId === card.id));
}

/** History search. Every word has to appear somewhere in the entry: title, notes, work done, checks,
 *  attachment names or the parts used. Gives the parts that mention a word (shown on the row), or null for no match. */
export function recMatch(g: Garage, r: Rec, q: string): Part[] | null {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const parts = recParts(g, r), partText = (p: Part) => [p.name, p.partNo, p.vendor].join(' ').toLowerCase();
  const all = [r.title, r.notes, ...(r.actions || []), ...(r.checks || []).map(c => c.text), ...(r.files || []).map(f => f.name), ...parts.map(partText)].join(' ').toLowerCase();
  if (!words.every(w => all.includes(w))) return null;
  return parts.filter(p => words.some(w => partText(p).includes(w)));
}

export const recRems = (r: Rec) => [r.remId, ...(r.remIds || [])].filter((x): x is string => !!x);
/** Link a reminder to an entry, alongside any it already has. */
export const withRem = (r: Rec, id: string): Rec => (recRems(r).includes(id) ? r : r.remId ? { ...r, remIds: [...(r.remIds || []), id] } : { ...r, remId: id });

/** Service-history entries for a reminder, newest first: the ones that completed it, plus title matches (like templateRem). */
export function remHistory(g: Garage, r: Reminder) {
  const t = r.title.trim().toLowerCase(), re = TEMPLATES.find(x => x[0].toLowerCase() === t)?.[1];
  return g.records.filter(x => x.vid === r.vid && x.type !== 'Fuel' && (recRems(x).includes(r.id) || (!!t && (x.title || '').toLowerCase().includes(t)) || !!re?.test(x.title || ''))).sort((a, b) => b.date.localeCompare(a.date));
}

/** A test line as typed: "Vacuum at idle = 17 inHg (17–21)". The verdict comes from a numeric spec range. */
/** The entry type a note's words suggest (#38): a reading with a unit is a test, and so on. None when nothing fits. */
export function suggestType(t: string): DType | '' {
  if (/\b(so it'?s|turned out|caused by|the cause|culprit|confirmed)\b/i.test(t)) return 'result';
  if (/\d\s?(v|volts?|°\s?[cf]|nm|ft-?lbs?|psi|kpa|bar|inhg|mm|ohms?|Ω|amps?|rpm|%)(?![a-z])/i.test(t)) return 'test';
  if (/\b(replaced|fitted|installed|fixed|swapped|rebuilt|bled)\b/i.test(t)) return 'repair';
  if (/\b(noticed|smells?|sounds?|noise|leak(s|ing)?|hot|vibrat\w*|squeal\w*|grind\w*|knock\w*|rattl\w*)\b/i.test(t)) return 'observation';
  return '';
}
export function parseTest(t: string): NonNullable<Activity['test']> {
  const m = t.match(/^(.*?)\s*[=:]\s*(.+?)\s*(?:\(([^)]*)\))?\s*$/);
  if (!m) return { what: t.trim(), reading: '' };
  const [, what, reading, spec] = m, n = parseFloat(reading.replace(/,/g, '')), r = (spec || '').match(/(-?\d+(?:\.\d+)?)\s*[–—-]\s*(-?\d+(?:\.\d+)?)/);
  const verdict = r && !isNaN(n) ? (n < +r[1] ? 'low' : n > +r[2] ? 'high' : 'ok') : /^(ok|pass(ed)?|good|none)$/i.test(reading.trim()) ? 'ok' : undefined;
  return { what: what.trim(), reading: reading.trim(), ...(spec ? { spec: spec.trim() } : {}), ...(verdict ? { verdict } : {}) };
}

// ---------- export ----------
export const csv = (rows: unknown[][]) => rows.map(r => r.map(c => { const s = c == null ? '' : String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
export function download(name: string, text: string, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- specs ----------
// key → [title, hint, columns [field, label, placeholder, flex], always shown, noun for "+ Add", starter rows]
export const SPEC_DEF: Record<string, [string, string, [string, string, string, number][], boolean, string, string[]?]> = {
  fluids: ['Fluids & capacities', 'Type and fill amount', [['system', 'System', 'Engine oil', 1.3], ['type', 'Type', 'e.g. 5W-30', 1.2], ['capacity', 'Capacity', 'e.g. 3.8 L', 0.9]], true, 'fluid', ['Fuel tank']],
  parts: ['Filters & bulbs', 'Part numbers you re-buy', [['item', 'Item', 'Oil filter', 1.3], ['partNo', 'Part number', 'e.g. Wix 51358', 1.3]], true, 'part number'],
  tyres: ['Tyres', 'Sizes and cold pressures', [['pos', 'Position', 'Front', 0.9], ['size', 'Size', 'e.g. 195/50R15', 1.3], ['pressure', 'Pressure', 'e.g. 28 psi', 1]], true, 'tyre'],
  torque: ['Torque specs', 'Fasteners you undo often', [['item', 'Fastener', 'Wheel nuts', 2], ['value', 'Torque', 'e.g. 65–80 ft-lb', 1]], true, 'torque spec'],
  tune: ['Engine tune', 'Ignition, idle and valve settings', [['item', 'Setting', 'Spark plug gap', 1.4], ['value', 'Value', 'e.g. 1.0–1.1 mm', 1.2]], false, 'setting', ['Spark plug gap', 'Ignition timing', 'Idle speed', 'Valve clearance']],
  alignment: ['Alignment & suspension', 'Wheel alignment and ride height', [['item', 'Setting', 'Camber', 1.1], ['front', 'Front', 'e.g. -1.0°', 1], ['rear', 'Rear', 'e.g. -1.5°', 1]], false, 'setting', ['Camber', 'Caster', 'Toe', 'Ride height']],
  brakes: ['Brakes', 'Pads, rotors and minimum thickness', [['item', 'Part', 'Front pads', 1.2], ['spec', 'Spec', 'e.g. EBC Yellowstuff DP4', 1.4], ['min', 'Min. thickness', 'e.g. 18 mm', 0.9]], false, 'brake spec', ['Front pads', 'Front rotors', 'Rear pads', 'Rear rotors']],
  electrical: ['Electrical', 'Battery, charging and fuses', [['item', 'Item', 'Battery', 1.2], ['value', 'Spec', 'e.g. 12 V 45 Ah, group 51R', 1.6]], false, 'electrical spec', ['Battery', 'Alternator output', 'Main fuse']],
  dims: ['Dimensions & weights', 'Handy when towing or shipping', [['item', 'Measurement', 'Kerb weight', 1.3], ['value', 'Value', 'e.g. 960 kg', 1.1]], false, 'measurement', ['Kerb weight', 'Wheelbase', 'Length × width', 'Towing capacity', 'Roof load', 'Boot load', 'Trailer (unbraked)', 'Trailer (braked)', 'Tow ball download']],
  belts: ['Belts', 'Drive belt sizes', [['item', 'Belt', 'Alternator', 1.3], ['value', 'Size', 'e.g. 9.5 x 1005', 1.1]], false, 'belt', ['Fan & alternator', 'Power steering', 'Air conditioning', 'Timing']],
};

/** Reminders and task target dates as an iCalendar file. Distance-only reminders use the estimated date. */
export function buildIcs(c: Calc) {
  const esc = (t: string) => String(t || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n'), d8 = (d: string) => d.replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev: [string, string, string, string][] = [];
  c.g.vehicles.filter(v => !v.sold).forEach(v => {
    const nm = v.nickname || v.model, odo = c.stats(v).odo;
    c.g.reminders.filter(r => r.vid === v.id && !r.done && !r.manual).forEach(r => {
      let d = r.dueDate, est = false;
      if (!d && r.dueOdo !== '' && r.dueOdo != null) { d = addDays(c.TODAY, Math.max(0, Math.round((+r.dueOdo - odo) / c.kmPerDay(v.id)))); est = true; }
      if (d) ev.push(['rem-' + r.id, d, `${r.title} · ${nm}`, (est ? 'Estimated from average distance. Due at ' + c.dist(r.dueOdo) + '. ' : '') + 'Garage reminder']);
    });
    (Object.entries(c.g.boards[v.id] || {}) as [Col, Task[]][]).forEach(([k, l]) => k !== 'done' && l.forEach(t => t.due && ev.push(['task-' + t.id, t.due, `${t.title} · ${nm}`, 'To-do · ' + COLNAME[k]])));
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Garage//Reminders//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Garage',
    ...ev.flatMap(([id, d, t, desc]) => ['BEGIN:VEVENT', 'UID:' + id + '@garage', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d8(d), 'DTEND;VALUE=DATE:' + d8(addDays(d, 1)), 'SUMMARY:' + esc(t), 'DESCRIPTION:' + esc(desc), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(t), 'TRIGGER:-P1D', 'END:VALARM', 'END:VEVENT']),
    'END:VCALENDAR'].join('\r\n') + '\r\n';
}

export const fmtSize = (n: number) => (!n ? '' : n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
/** Whether someone has a second step set up that's switched on: an authenticator app or a passkey. */
export const has2fa = (u: User, a: Garage['auth']) => !!((a.tfaTotp !== false && u.hasTotp) || (a.tfaPasskey !== false && u.passkeys?.length));
