// AI help: a question or a chat in, plain text out. The provider and key are set in Admin settings → AI help.
import { lang, LANGS, tx } from '../web/src/lib/i18n.ts';
import Anthropic from '@anthropic-ai/sdk';

export const PROVIDERS = {
  anthropic: { label: 'Anthropic API', key: true, model: 'claude-opus-5-5' },
  openai: { label: 'OpenAI-compatible', key: true, base: true, model: 'gpt-4o-mini', basePh: 'https://api.openai.com/v1' },
  ollama: { label: 'Ollama (local)', base: true, model: 'llama3.1', basePh: 'http://localhost:11434' },
};
// Models that take effort and the server-side refusal fallback.
const CURRENT = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);
const SYSTEM = 'You are an experienced mechanic helping the owner of a project car work on it at home. Use the car and task details you are given. Reply in plain text — no markdown headings, tables or bold. Be practical and concise, use numbered steps for procedures, give specs where you are confident and say when they should be checked in a workshop manual, and call out anything safety-critical.';
// Answers in the asker's language (each request runs in it); JSON field names stay as asked.
const system = () => SYSTEM + (lang() === 'en' ? '' : ` Reply in ${LANGS[lang()]}. In JSON, keep the field names exactly as given.`);

// The one tool: the AI asks Garage for more about the car. Its calls come back as "FETCH: …" lines, the same as a model without tools writes them.
const FETCHES = { specs: "the car's recorded specs", history: 'the service history', notes: "the owner's notes on the car", manual: 'a search of the workshop manual', workshop: "the owner's tools, consumables and spare parts" };
const fetchTool = kinds => ({ name: 'garage_fetch', description: 'Get more about this car from Garage before answering: ' + kinds.map(k => `"${k}" for ${FETCHES[k]}`).join(', ') + '. Call it once per thing you need.',
  schema: { type: 'object', properties: { what: { type: 'string', enum: kinds }, search: { type: 'string', description: 'Search words, for what=manual' } }, required: ['what'] } });
const asFetch = calls => calls.map(c => { let a = c.args; if (typeof a === 'string') try { a = JSON.parse(a); } catch { a = {}; } return `FETCH: ${a?.what || ''}${a?.what === 'manual' && a.search ? ' ' + a.search : ''}`; }).join('\n');

/** Lines of a streamed HTTP body. */
async function* lines(body) {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of body) { buf += dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf('\n')) > -1) { yield buf.slice(0, i).trim(); buf = buf.slice(i + 1); } }
  if (buf.trim()) yield buf.trim();
}

/**
 * Ask the configured provider. Throws an Error whose message is fit to show the user.
 * input: a prompt, or the chat as [{ role: 'user' | 'assistant', content }], ending with the owner's turn.
 * opts: json (reply must be JSON), temperature (local and OpenAI-compatible models only), tools (what the AI may fetch; calls come back as FETCH lines), onText (stream the reply),
 * onUsage ({ in, out } tokens, when the provider reports them), signal (gives up on the request), images (data URLs sent with the last turn), or image for a single image.
 */
export async function askAI(cfg, key, input, deps = {}, opts = {}) {
  const pv = PROVIDERS[cfg.provider];
  if (!pv) throw new Error(tx('Pick an AI provider in Admin settings → AI help.'));
  if (pv.key && !key) throw new Error(tx('Add an API key for {name} in Admin settings → AI help.', { name: pv.label }));
  const model = (cfg.model || pv.model).trim(), msgs0 = typeof input === 'string' ? [{ role: 'user', content: input }] : input;
  // Images go with the current user turn, in each provider's own format.
  const images = (opts.images || (opts.image ? [opts.image] : [])).map(url => {
    const match = url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    return match ? { url, type: match[1], data: match[2] } : null;
  }).filter(Boolean);
  const withImages = shape => images.length ? [...msgs0.slice(0, -1), shape(msgs0.at(-1))] : msgs0;
  const msgs = cfg.provider === 'anthropic' ? withImages(m => ({
    role: 'user', content: [...images.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.type, data: img.data } })), { type: 'text', text: m.content }],
  })) : cfg.provider === 'ollama' ? withImages(m => ({ ...m, images: images.map(img => img.data) }))
    : withImages(m => ({ role: 'user', content: [{ type: 'text', text: m.content }, ...images.map(img => ({ type: 'image_url', image_url: { url: img.url } }))] }));
  const tool = opts.tools?.length ? fetchTool(opts.tools) : null, onText = opts.onText;

  if (cfg.provider === 'anthropic') {
    const client = deps.anthropic || new Anthropic({ apiKey: key });
    const params = { model, max_tokens: 16000, system: system(), messages: msgs, ...(tool ? { tools: [{ name: tool.name, description: tool.description, input_schema: tool.schema }] } : {}) };
    const api = CURRENT.has(model) ? client.beta.messages : client.messages, extra = CURRENT.has(model) ? { output_config: { effort: 'medium' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {};
    let res;
    try {
      if (onText) { const st = api.stream({ ...params, ...extra }, { signal: opts.signal }); st.on('text', onText); res = await st.finalMessage(); }
      else res = await api.create({ ...params, ...extra }, { signal: opts.signal });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error(tx('Anthropic rejected the API key. Check it in Admin settings → AI help.'));
      if (e instanceof Anthropic.NotFoundError) throw new Error(tx('Anthropic doesn’t know the model “{model}”.', { model }));
      if (e instanceof Anthropic.RateLimitError) throw new Error(tx('Anthropic is rate-limiting requests. Try again in a minute.'));
      if (e instanceof Anthropic.APIConnectionError) throw new Error(tx('Couldn’t reach Anthropic. Check this server’s internet connection.'));
      if (e instanceof Anthropic.APIError) throw new Error(tx('Anthropic returned an error ({status}): {details}', { status: e.status ?? 'unknown', details: e.message }));
      throw e;
    }
    opts.onUsage?.({ in: res.usage?.input_tokens || 0, out: res.usage?.output_tokens || 0 });
    if (res.stop_reason === 'refusal') throw new Error(tx('The AI declined to answer that. Try asking it a different way.'));
    const calls = res.content.filter(b => b.type === 'tool_use').map(b => ({ args: b.input }));
    return calls.length ? asFetch(calls) : res.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
  }

  // Ollama and OpenAI-compatible servers speak their own HTTP APIs. Small models wander, so answers run cool and spec reading colder.
  const base = (cfg.baseUrl || pv.basePh).replace(/\/+$/, '');
  const doFetch = deps.fetch || fetch, ollama = cfg.provider === 'ollama', temperature = opts.temperature ?? 0.3;
  const body = plain => JSON.stringify(ollama
    // Ollama reads only 2–4k tokens unless asked, and cuts the start of a longer prompt without saying so: that's the car and the task.
    ? { model, stream: !!onText, messages: [{ role: 'system', content: system() }, ...msgs], options: { num_ctx: cfg.ctx || 8192, temperature }, ...(!plain && opts.json ? { format: 'json' } : {}), ...(!plain && tool ? { tools: [{ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.schema } }] } : {}) }
    : { model, stream: !!onText, messages: [{ role: 'system', content: system() }, ...msgs], temperature, ...(!plain && opts.json ? { response_format: { type: 'json_object' } } : {}), ...(!plain && tool ? { tools: [{ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.schema } }] } : {}) });
  const post = plain => doFetch(base + (ollama ? '/api/chat' : '/chat/completions'), { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) }, body: body(plain), signal: opts.signal });
  let r;
  try {
    r = await post(false);
    // Not every model takes tools or JSON mode: ask once more without them, and the FETCH lines in the prompt stand in.
    if (!r.ok && r.status >= 400 && r.status < 500 && (tool || opts.json)) r = await post(true);
  } catch { throw new Error(tx('Couldn’t reach {name} at {address}. Check the address.', { name: pv.label, address: base })); }
  if (!r.ok) { const j = await r.json().catch(() => null); throw new Error(tx('{name} returned an error ({status}): {details}', { name: pv.label, status: r.status, details: j?.error?.message || j?.error || 'no details' })); }
  let text = '';
  const calls = [], use = { in: 0, out: 0 };
  const tally = j => { if (ollama) { use.in += j.prompt_eval_count || 0; use.out += j.eval_count || 0; } else if (j.usage) { use.in += j.usage.prompt_tokens || 0; use.out += j.usage.completion_tokens || 0; } };
  if (onText && r.body) {
    const tc = []; // OpenAI streams a tool call's arguments in pieces
    for await (const l of lines(r.body)) {
      const d = ollama ? l : l.replace(/^data:\s*/, '');
      if (!d || d === '[DONE]' || l.startsWith(':')) continue;
      let j; try { j = JSON.parse(d); } catch { continue; }
      if (j.error) throw new Error(tx('{name} returned an error: {details}', { name: pv.label, details: j.error.message || j.error }));
      tally(j);
      const m = ollama ? j.message : j.choices?.[0]?.delta;
      if (m?.content) { text += m.content; onText(m.content); }
      for (const c of m?.tool_calls || []) {
        if (ollama) calls.push({ args: c.function?.arguments });
        else { const t = (tc[c.index ?? 0] ||= { args: '' }); t.args += c.function?.arguments || ''; }
      }
    }
    calls.push(...tc.filter(Boolean));
  } else {
    const j = await r.json().catch(() => ({})), m = ollama ? j.message : j.choices?.[0]?.message;
    tally(j);
    text = String(m?.content || '');
    calls.push(...(m?.tool_calls || []).map(c => ({ args: c.function?.arguments })));
  }
  opts.onUsage?.(use);
  return calls.length ? asFetch(calls) : text.trim();
}

/**
 * Ask the helpers in order until one replies: [{ id, cfg, key }]. An error, an empty reply or too long a silence moves on to the next; the last one has no time limit of Garage's.
 * opts as askAI, except onText(text, fresh): fresh means an earlier helper failed, so drop what it had written. onHelper(id, error) says how each one asked went.
 */
export async function askInOrder(helpers, input, deps = {}, opts = {}) {
  const errs = [];
  for (const [i, h] of helpers.entries()) {
    const last = i === helpers.length - 1, stop = new AbortController(), mins = opts.onText ? 2 : 5; // a streamed reply only has to start in time
    const timer = last ? null : setTimeout(() => stop.abort(), deps.waitMs ?? mins * 60_000);
    let fresh = i > 0;
    const onText = opts.onText && (t => { clearTimeout(timer); opts.onText(t, fresh); fresh = false; });
    try {
      const text = await askAI(h.cfg, h.key, input, deps, { ...opts, onText, signal: stop.signal });
      if (!text && !last) throw new Error(tx('The AI sent an empty reply.'));
      opts.onHelper?.(h.id, '');
      return text;
    } catch (e) {
      const error = stop.signal.aborted ? tx('No reply after {mins} minutes.', { mins }) : e.message;
      opts.onHelper?.(h.id, error); errs.push(error);
    } finally { clearTimeout(timer); }
  }
  throw new Error(errs.length === 1 ? errs[0] : tx('None of the AI helpers replied. {list}', { list: errs.map((x, i) => `AI ${i + 1}: ${x}`).join(' ') }));
}
