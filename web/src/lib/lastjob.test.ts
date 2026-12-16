import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeOpened, recentJobs } from './lastjob.ts';

const lastJob = (g: Garage, me: string, opened: { id: string; at: string } | null) => recentJobs(g, me, opened ? [opened] : [], 1)[0] ?? null;
import { type Activity, emptyBoard, type Garage, type Task } from './model.ts';

const act = (at: string, by: string) => ({ id: at, at, by, kind: 'event', text: '' }) as Activity;
const job = (id: string, ...activity: Activity[]) => ({ id, title: id, activity }) as Task;
const g = (over: Partial<Garage> = {}) => ({
  vehicles: [{ id: 'v1' }, { id: 'v2' }],
  boards: { v1: { ...emptyBoard(), backlog: [job('old', act('2026-12-01', 'u1'))], progress: [job('mine', act('2026-12-05', 'u1')), job('theirs', act('2026-12-09', 'u2'))], done: [job('finished', act('2026-12-10', 'u1'))] }, v2: { ...emptyBoard(), parts: [job('other', act('2026-12-04', 'u1'))] } },
  ...over,
}) as unknown as Garage;

test('the last job is the unfinished one this person changed last', () => {
  const x = lastJob(g(), 'u1', null)!;
  assert.deepEqual([x.task.id, x.did], ['mine', 'updated']);
  assert.equal(lastJob(g(), 'u3', null), null);
});

test('opening a job counts, until a later change', () => {
  const x = lastJob(g(), 'u1', { id: 'old', at: '2026-12-06' })!;
  assert.deepEqual([x.task.id, x.did], ['old', 'opened']);
  assert.equal(lastJob(g(), 'u1', { id: 'old', at: '2026-12-02' })!.task.id, 'mine');
});

test('finished, deleted and sold-car jobs are passed over', () => {
  assert.equal(lastJob(g(), 'u1', { id: 'finished', at: '2026-12-11' })!.task.id, 'mine');
  assert.equal(lastJob(g(), 'u1', { id: 'gone', at: '2026-12-11' })!.task.id, 'mine');
  assert.equal(lastJob(g({ vehicles: [{ id: 'v1', sold: { date: '2026-12-01' } }, { id: 'v2' }] as Garage['vehicles'] }), 'u1', null)!.task.id, 'other');
});

test('recent jobs are newest first, one entry per job, capped', () => {
  const opened = [{ id: 'old', at: '2026-12-06' }, { id: 'mine', at: '2026-12-03' }];
  assert.deepEqual(recentJobs(g(), 'u1', opened).map(x => x.task.id), ['old', 'mine', 'other']);
  assert.deepEqual(recentJobs(g(), 'u1', opened, 2).map(x => x.task.id), ['old', 'mine']);
});

test('opens from this device and the server merge newest first, each job once', () => {
  const here = [{ id: 'a', at: '2026-12-05' }, { id: 'b', at: '2026-12-01' }], there = [{ id: 'b', at: '2026-12-07' }, { id: 'c', at: '2026-12-02' }];
  assert.deepEqual(mergeOpened(here, there), [{ id: 'b', at: '2026-12-07' }, { id: 'a', at: '2026-12-05' }, { id: 'c', at: '2026-12-02' }]);
});
