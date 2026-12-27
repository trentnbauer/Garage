import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { sendMail } from './smtp.js';
import { askAI, askInOrder } from './ai.js';

// A fake SMTP server that records what it is sent. failAt: a command to reject.
function fakeSmtp(failAt) {
  const got = { cmds: [], data: '' };
  const srv = net.createServer(s => {
    let buf = '', inData = false;
    s.write('220 fake ESMTP\r\n');
    s.on('data', d => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\r\n')) > -1) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (inData) { if (line === '.') { inData = false; s.write('250 queued\r\n'); } else got.data += line + '\n'; continue; }
        got.cmds.push(line);
        const verb = line.split(/[ :]/)[0];
        if (failAt && verb === failAt) { s.write('535 5.7.8 Bad credentials\r\n'); continue; }
        if (verb === 'EHLO') s.write('250-fake\r\n250-AUTH PLAIN\r\n250 8BITMIME\r\n');
        else if (verb === 'AUTH') s.write('235 ok\r\n');
        else if (verb === 'DATA') { inData = true; s.write('354 go\r\n'); }
        else if (verb === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
        else s.write('250 ok\r\n');
      }
    });
  });
  return new Promise(r => srv.listen(0, () => r({ srv, got, port: srv.address().port })));
}

test('sends a message: auth, recipients, dot-stuffing, safe headers', async () => {
  const { srv, got, port } = await fakeSmtp();
  await sendMail({ host: '127.0.0.1', port, security: 'none', user: 'me@x.com', pass: 'pw' },
    { fromName: 'Garage', from: 'garage@x.com', to: ['a@x.com', 'b@x.com'], subject: 'Hi\r\nBcc: evil@x.com ✓', text: 'line one\n.leading dot\nend' });
  srv.close();
  assert.ok(got.cmds.includes('AUTH PLAIN ' + Buffer.from('\0me@x.com\0pw').toString('base64')));
  assert.deepEqual(got.cmds.filter(c => c.startsWith('RCPT')), ['RCPT TO:<a@x.com>', 'RCPT TO:<b@x.com>']);
  assert.match(got.data, /^\.\.leading dot$/m);
  assert.doesNotMatch(got.data, /^Bcc:/m);
  assert.match(got.data, /^Subject: =\?UTF-8\?B\?/m);
  assert.doesNotMatch(got.data, /multipart/); // no html: plain text only
});

test('sends an HTML alternative beside the text when given one', async () => {
  const { srv, got, port } = await fakeSmtp();
  const html = '<p>' + 'x'.repeat(200) + '</p>\n.dot';
  await sendMail({ host: '127.0.0.1', port, security: 'none' }, { from: 'garage@x.com', to: ['a@x.com'], subject: 'Hi', text: 'plain', html });
  srv.close();
  const bnd = got.data.match(/^Content-Type: multipart\/alternative; boundary="([^"]+)"$/m)[1];
  const [, txt, htm, end] = got.data.split(`--${bnd}`);
  assert.match(txt, /text\/plain[^]*\n\n?plain/);
  assert.match(htm, /Content-Type: text\/html; charset=utf-8/);
  assert.equal(Buffer.from(htm.split(/\r?\n\r?\n/)[1].replace(/\s/g, ''), 'base64').toString(), html);
  assert.ok(htm.split('\n').every(l => l.length <= 78)); // short lines
  assert.match(end, /^--/);
});

test('attaches the icon inline when the HTML shows it', async () => {
  const { srv, got, port } = await fakeSmtp();
  await sendMail({ host: '127.0.0.1', port, security: 'none' }, { from: 'garage@x.com', to: ['a@x.com'], subject: 'Hi', text: 'plain', html: '<img src="cid:garage-icon">' });
  srv.close();
  assert.match(got.data, /Content-Type: multipart\/related; boundary=/);
  const png = got.data.split('Content-ID: <garage-icon>')[1].split(/\r?\n\r?\n/)[1].split('--')[0].replace(/\s/g, '');
  assert.equal(Buffer.from(png, 'base64').subarray(1, 4).toString(), 'PNG');
});

test('reports the server’s refusal and bad addresses', async () => {
  const { srv, port } = await fakeSmtp('AUTH');
  await assert.rejects(sendMail({ host: '127.0.0.1', port, security: 'none', user: 'u', pass: 'p' }, { from: 'g@x.com', to: ['a@x.com'], subject: 's', text: 't' }), /Bad credentials/);
  srv.close();
  await assert.rejects(sendMail({ host: 'h', port: 1, security: 'none' }, { from: 'not an address', to: ['a@x.com'], subject: 's', text: 't' }), /isn’t an email address/);
});

test('AI: Anthropic uses the default model with refusal fallback; refusals and text are handled', async () => {
  let sent;
  const anthropic = { beta: { messages: { create: async p => { sent = p; return { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: ' Check the fuse. ' }] }; } } } };
  assert.equal(await askAI({ provider: 'anthropic' }, 'k', 'Why no lights?', { anthropic }), 'Check the fuse.');
  assert.equal(sent.model, 'claude-opus-5-5');
  assert.equal(sent.fallbacks, 'default');
  assert.deepEqual(sent.betas, ['server-side-fallback-2026-07-01']);
  const refuse = { beta: { messages: { create: async () => ({ stop_reason: 'refusal', content: [] }) } } };
  await assert.rejects(askAI({ provider: 'anthropic' }, 'k', 'x', { anthropic: refuse }), /declined/);
  await assert.rejects(askAI({ provider: 'anthropic' }, '', 'x'), /Add an API key/);
});

test('AI: OpenAI-compatible and Ollama', async () => {
  const fetch = async (url, o) => ({ ok: true, json: async () => (url.endsWith('/api/chat') ? { message: { content: 'ollama says' } } : { choices: [{ message: { content: JSON.parse(o.body).model } }] }) });
  assert.equal(await askAI({ provider: 'openai', baseUrl: 'https://x/v1/' }, 'k', 'q', { fetch }), 'gpt-4o-mini');
  assert.equal(await askAI({ provider: 'ollama' }, '', 'q', { fetch }), 'ollama says');
});

const stream = parts => ({ async *[Symbol.asyncIterator]() { for (const p of parts) yield new TextEncoder().encode(p); } });

test('AI: Ollama gets the chat, a big enough context, a cool temperature, JSON mode and the fetch tool', async () => {
  let sent;
  const fetch = async (url, o) => { sent = JSON.parse(o.body); return { ok: true, json: async () => ({ message: { content: '', tool_calls: [{ function: { name: 'garage_fetch', arguments: { what: 'manual', search: 'idle valve' } } }, { function: { arguments: { what: 'specs' } } }] } }) }; };
  const chat = [{ role: 'user', content: 'q1' }, { role: 'assistant', content: 'a1' }, { role: 'user', content: 'q2' }];
  assert.equal(await askAI({ provider: 'ollama' }, '', chat, { fetch }, { tools: ['specs', 'manual'], json: true, temperature: 0 }), 'FETCH: manual idle valve\nFETCH: specs');
  assert.deepEqual(sent.messages.slice(1), chat);
  assert.deepEqual(sent.options, { num_ctx: 8192, temperature: 0 });
  assert.equal(sent.format, 'json');
  assert.deepEqual(sent.tools[0].function.parameters.properties.what.enum, ['specs', 'manual']);
  await askAI({ provider: 'ollama', ctx: 16384 }, '', 'q', { fetch });
  assert.deepEqual(sent.options, { num_ctx: 16384, temperature: 0.3 });
  assert.equal(sent.tools, undefined);
});

test('AI: a model that refuses tools or JSON mode is asked again without them', async () => {
  const bodies = [];
  const fetch = async (url, o) => { const b = JSON.parse(o.body); bodies.push(b); return b.tools ? { ok: false, status: 400, json: async () => ({ error: 'does not support tools' }) } : { ok: true, json: async () => ({ choices: [{ message: { content: 'plain answer' } }] }) }; };
  assert.equal(await askAI({ provider: 'openai' }, 'k', 'q', { fetch }, { tools: ['specs'], json: true }), 'plain answer');
  assert.deepEqual([bodies.length, bodies[0].response_format, bodies[1].response_format], [2, { type: 'json_object' }, undefined]);
});

test('AI: replies stream from Ollama and OpenAI-compatible servers, tool calls included', async () => {
  const got = [];
  const ol = async () => ({ ok: true, body: stream(['{"message":{"content":"Check "}}\n{"message":{"con', 'tent":"the fuse."}}\n{"done":true}\n']) });
  assert.equal(await askAI({ provider: 'ollama' }, '', 'q', { fetch: ol }, { onText: t => got.push(t) }), 'Check the fuse.');
  assert.deepEqual(got, ['Check ', 'the fuse.']);
  const oa = async () => ({ ok: true, body: stream([': ping\n', 'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"garage_fetch","arguments":"{\\"what\\":"}}]}}]}\n', 'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"history\\"}"}}]}}]}\n', 'data: [DONE]\n']) });
  assert.equal(await askAI({ provider: 'openai' }, 'k', 'q', { fetch: oa }, { onText: () => {}, tools: ['history'] }), 'FETCH: history');
  const bad = async () => ({ ok: true, body: stream(['{"error":"model not found"}\n']) });
  await assert.rejects(askAI({ provider: 'ollama' }, '', 'q', { fetch: bad }, { onText: () => {} }), /model not found/);
});

test('AI: Anthropic gets the chat and the tool, and its tool calls come back as FETCH lines', async () => {
  let sent;
  const anthropic = { beta: { messages: { create: async p => { sent = p; return { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Let me look.' }, { type: 'tool_use', name: 'garage_fetch', input: { what: 'notes' } }] }; } } } };
  assert.equal(await askAI({ provider: 'anthropic' }, 'k', [{ role: 'user', content: 'q' }], { anthropic }, { tools: ['notes'] }), 'FETCH: notes');
  assert.equal(sent.tools[0].name, 'garage_fetch');
  assert.equal(sent.temperature, undefined);
});

test('AI: token usage is reported where the provider gives it', async () => {
  const seen = [], on = { onUsage: u => seen.push(u) };
  const anthropic = { beta: { messages: { create: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 120, output_tokens: 8 } }) } } };
  await askAI({ provider: 'anthropic' }, 'k', 'q', { anthropic }, on);
  const fetch = async url => ({ ok: true, json: async () => (url.endsWith('/api/chat') ? { message: { content: 'x' }, prompt_eval_count: 50, eval_count: 5 } : { choices: [{ message: { content: 'y' } }], usage: { prompt_tokens: 30, completion_tokens: 3 } }) });
  await askAI({ provider: 'ollama' }, '', 'q', { fetch }, on);
  await askAI({ provider: 'openai' }, 'k', 'q', { fetch }, on);
  const ol = async () => ({ ok: true, body: stream(['{"message":{"content":"a"}}\n{"done":true,"prompt_eval_count":40,"eval_count":2}\n']) });
  await askAI({ provider: 'ollama' }, '', 'q', { fetch: ol }, { ...on, onText: () => {} });
  assert.deepEqual(seen, [{ in: 120, out: 8 }, { in: 50, out: 5 }, { in: 30, out: 3 }, { in: 40, out: 2 }]);
});

test('AI: a photo goes with the last turn in each provider’s shape', async () => {
  const image = 'data:image/jpeg;base64,QUJD';
  let sent;
  const anthropic = { beta: { messages: { create: async p => { sent = p; return { stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }] }; } } } };
  await askAI({ provider: 'anthropic' }, 'k', 'read it', { anthropic }, { image });
  assert.deepEqual(sent.messages[0].content, [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } }, { type: 'text', text: 'read it' }]);
  const bodies = [], fetch = async (url, o) => { bodies.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ message: { content: '{}' }, choices: [{ message: { content: '{}' } }] }) }; };
  await askAI({ provider: 'ollama' }, '', 'read it', { fetch }, { image });
  await askAI({ provider: 'openai' }, 'k', 'read it', { fetch }, { image });
  assert.deepEqual(bodies[0].messages.at(-1), { role: 'user', content: 'read it', images: ['QUJD'] });
  assert.deepEqual(bodies[1].messages.at(-1).content, [{ type: 'text', text: 'read it' }, { type: 'image_url', image_url: { url: image } }]);
  await askAI({ provider: 'ollama' }, '', 'q', { fetch }, { image: 'javascript:alert(1)' });
  assert.deepEqual(bodies[2].messages.at(-1), { role: 'user', content: 'q' }); // not a photo: left out

  const second = 'data:image/png;base64,REVG';
  const images = [image, second];
  const chat = [{ role: 'user', content: 'Previous question' }, { role: 'assistant', content: 'Previous answer' }, { role: 'user', content: 'Compare these' }];
  await askAI({ provider: 'anthropic' }, 'k', chat, { anthropic }, { images });
  assert.deepEqual(sent.messages.slice(0, 2), chat.slice(0, 2));
  assert.deepEqual(sent.messages.at(-1).content.map(part => part.source?.data || part.text), ['QUJD', 'REVG', 'Compare these']);
  await askAI({ provider: 'ollama' }, '', chat, { fetch }, { images });
  await askAI({ provider: 'openai' }, 'k', chat, { fetch }, { images });
  assert.deepEqual(bodies[3].messages.at(-1).images, ['QUJD', 'REVG']);
  assert.deepEqual(bodies[4].messages.at(-1).content.map(part => part.image_url?.url || part.text), ['Compare these', image, second]);
});

test('AI: the next helper is asked when one errors, goes quiet, sends nothing or breaks off', async () => {
  const H = (...m) => m.map(model => ({ id: model, key: '', cfg: { provider: 'ollama', model } })), asked = [];
  const fetch = async (url, o) => {
    const { model } = JSON.parse(o.body); asked.push(model);
    if (model === 'down') throw new Error('ECONNREFUSED');
    if (model === 'hangs') return new Promise((ok, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)));
    if (model === 'breaks') return { ok: true, body: stream(['{"message":{"content":"Half an"}}\n', '{"error":"out of memory"}\n']) };
    const content = model === 'empty' ? '' : 'from ' + model;
    return { ok: true, body: stream([JSON.stringify({ message: { content } }) + '\n']), json: async () => ({ message: { content } }) };
  };
  const went = [], opts = { onHelper: (id, error) => went.push([id, !!error]) };
  assert.equal(await askInOrder(H('a', 'b'), 'q', { fetch }, opts), 'from a');
  assert.deepEqual([asked, went], [['a'], [['a', false]]]); // the second is left alone
  assert.equal(await askInOrder(H('down', 'hangs', 'empty', 'b'), 'q', { fetch, waitMs: 20 }, opts), 'from b');
  assert.deepEqual(went.slice(1), [['down', true], ['hangs', true], ['empty', true], ['b', false]]);
  // Streamed: what the failed one had written is marked to be dropped.
  const got = [];
  assert.equal(await askInOrder(H('breaks', 'b'), 'q', { fetch }, { onText: (t, fresh) => got.push([t, fresh]) }), 'from b');
  assert.deepEqual(got, [['Half an', false], ['from b', true]]);
  await assert.rejects(askInOrder(H('down'), 'q', { fetch }), /^Error: Couldn’t reach/);
  await assert.rejects(askInOrder(H('down', 'down'), 'q', { fetch }), /None of the AI helpers replied\. AI 1: .* AI 2: /);
});
