import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearJob, getJobs, jobSay, runJob } from './background.ts';

test('jobs under one key run in turn, stay busy until the last ends, and keep a failure to show', async () => {
  const at = { sec: 'details', vid: 'v' }, order: string[] = [];
  let release!: () => void;
  const a = runJob('k', at, 'first', async () => { await new Promise<void>(ok => { release = ok; }); order.push('a'); });
  const b = runJob('k', at, 'second', async () => { order.push('b'); assert.ok(getJobs().get('k')!.busy); throw new Error('bad file'); });
  clearJob('k');
  assert.ok(getJobs().get('k')!.busy);
  await new Promise(ok => setTimeout(ok, 5));
  release(); await a; await b;
  assert.deepEqual(order, ['a', 'b']);
  assert.deepEqual(getJobs().get('k'), { ok: false, t: 'bad file', busy: false, ...at });
  clearJob('k');
  assert.equal(getJobs().get('k'), undefined);
  jobSay('k', true, 'late');
  assert.equal(getJobs().size, 0);
});
