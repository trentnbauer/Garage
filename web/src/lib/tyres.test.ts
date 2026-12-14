import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse, depthColor, depthText, depthUnit, distLeft, dotAge, findingText, parseDepth, type TreadRead } from './tyres.ts';

const g = (i: number, c: number, o: number) => ({ i, c, o });
const even = g(8, 8, 8);
const read = (odo: number, w: TreadRead['w'], x: Partial<TreadRead> = {}): TreadRead => ({ id: String(odo), date: `2026-0${1 + odo / 5000}-01`, odo, set: 's', w, ...x });

test('an inner edge wearing faster suggests an alignment', () => {
  const r = analyse([read(0, { fl: even, fr: even }), read(5000, { fl: g(5, 6.4, 6.6), fr: g(6.5, 6.5, 6.5) })], '', 1000);
  assert.deepEqual(r.findings.map(f => [f.wheel, f.kind, f.fix, f.n]), [['fl', 'inner', 'alignment', 1.6]]);
});

test('wear is measured from the start, so a tyre that began uneven is fine', () => {
  const r = analyse([read(0, { fl: g(6, 8, 8) }), read(5000, { fl: g(5, 7, 7) })], '', 1000);
  assert.equal(r.findings.length, 0);
});

test('centre and both-edge wear point at pressures', () => {
  const r = analyse([read(0, { fl: even, rr: even }), read(5000, { fl: g(7, 6, 7), rr: g(5.5, 6.5, 5.5) })], '', 1000);
  assert.deepEqual(r.findings.map(f => [f.wheel, f.kind, f.fix]), [['fl', 'centre', 'pressure'], ['rr', 'edges', 'pressure']]);
});

test('one side of an axle wearing faster suggests an alignment', () => {
  const r = analyse([read(0, { rl: even, rr: even }), read(5000, { rl: g(5, 5, 5), rr: g(6.5, 6.5, 6.5) })], '', 1000);
  assert.deepEqual(r.findings.map(f => [f.axle, f.worse, f.n]), [['rear', 'rl', 1.5]]);
});

test('one reading is judged on its shape; a rotation or an alignment starts again', () => {
  assert.equal(analyse([read(0, { fl: g(5, 6, 6.5) })], '', 1000).findings[0].kind, 'inner');
  const rs = [read(0, { fl: even }), read(5000, { fl: g(5, 6.5, 6.5) }), read(10000, { fl: g(6, 6, 6) }, { rotated: true })];
  assert.equal(analyse(rs, '', 1000).findings.length, 0); // rotated: judged from this reading on
  assert.equal(analyse(rs.slice(0, 2), rs[1].date, 1000).last, null); // aligned after the last reading: nothing to judge yet
});

test('distance to 3 mm and DOT age', () => {
  assert.equal(distLeft([read(5000, { fl: even }), read(10000, { fl: g(7, 7, 7) })]), 20000);
  assert.equal(distLeft([read(0, { fl: even })]), null);
  assert.equal(Math.floor(dotAge('2423', '2026-12-14')!), 3);
  assert.equal(dotAge('99', '2026-12-14'), null);
});

test('depths are kept as entered in the garage unit, never converted', () => {
  assert.equal(depthUnit('mi'), '32');
  assert.equal(depthUnit('km'), 'mm');
  assert.equal(parseDepth('6'), 6);
  assert.equal(parseDepth('6/32'), 6);
  assert.equal(parseDepth('4,5'), 4.5);
  assert.equal(parseDepth(''), null);
  assert.equal(depthText(5.5), '5.5');
  assert.equal(depthText(6), '6');
  assert.equal(depthText(null), '');
});

test('the 32nds lines are 2/32 and 4/32, the mm lines 1.6 and 3', () => {
  assert.equal(depthColor(4, '32'), 'var(--up)');
  assert.equal(depthColor(3, '32'), 'var(--warn)');
  assert.equal(depthColor(2, '32'), 'var(--warn)');
  assert.equal(depthColor(1, '32'), 'var(--down)');
  assert.equal(depthColor(3, 'mm'), 'var(--up)');
  assert.equal(depthColor(1.5, 'mm'), 'var(--down)');
  // 8/32 to 7/32 over 5,000 km: 1/32 per 5,000, so 3/32 more to reach 4/32 is 15,000 on from 10,000
  const rs = [read(5000, { fl: g(8, 8, 8) }), read(10000, { fl: g(7, 7, 7) })];
  assert.equal(distLeft(rs, '32'), 15000);
});

test('findings read in the garage unit', () => {
  const f = analyse([read(0, { fl: even }), read(5000, { fl: g(5, 6.4, 6.6) })], '', 1000).findings[0];
  assert.match(findingText(f), /1\.6 mm more than the outer/);
  const f32 = analyse([read(0, { fl: g(8, 8, 8) }), read(5000, { fl: g(6, 7, 8) })], '', 1000, '32').findings[0];
  assert.match(findingText(f32, '32'), /2\/32 more than the outer/);
});
