import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthsToDays, scheduleFromPhotos, scheduleFromText, scheduleRem, tplFor } from './schedimport.ts';

const T = '2026-12-13';

test('Schedule items match templates by name or a service template’s words, never a check by its words', () => {
  assert.equal(tplFor('Engine oil and filter change')?.[0], 'Oil change');
  assert.equal(tplFor('Replace spark plugs')?.[0], 'Spark plugs');
  assert.equal(tplFor('wheel alignment')?.[0], 'Wheel alignment');
  assert.equal(tplFor('Tyre check')?.[0], 'Tyre check'); // a check, by its name
  assert.equal(tplFor('Tyre rotation'), undefined); // not the monthly tyre check
  assert.equal(tplFor('Wiper blades'), undefined);
  assert.equal(tplFor('  '), undefined);
});

test('Months become days that read as whole years where they can', () => {
  assert.deepEqual([12, 24, 6, 0].map(monthsToDays), [365, 730, 183, 0]);
});

test('A schedule item becomes a reminder with the template’s name and checklist and the schedule’s intervals', () => {
  const recs = [{ id: 'r1', vid: 'v1', type: 'Service' as const, date: '2026-06-01', odo: 100000, title: 'Oil & filter', cost: null, notes: '' }];
  const oil = scheduleRem({ title: 'Engine oil and filter', days: 365, dist: 15000 }, 'Oil change', 'v1', 110000, 'km', recs, T);
  assert.deepEqual([oil.title, oil.repeatDays, oil.repeatDist, oil.dueDate, oil.dueOdo, oil.checklist], ['Oil change', 365, 15000, '2027-06-01', 115000, ['Engine oil', 'Oil filter']]);
  const belt = scheduleRem({ title: 'Drive belt', days: 0, dist: 60000 }, '', 'v1', 110000, 'km', recs, T); // distance only, no template
  assert.deepEqual([belt.title, belt.repeatDays, belt.dueDate, belt.dueOdo, belt.checklist, belt.notes], ['Drive belt', '', '', 170000, [], 'From the service schedule']);
  assert.equal(scheduleRem({ title: 'Drive belt', days: 0, dist: 40000 }, '', 'v1', 110000, 'mi', [], T).repeatDist, 40000); // already in the garage's miles, not converted
});

test('Schedules from photos and from a PDF: numbers in a PDF must be in its pages', async () => {
  const reply = JSON.stringify({ jobs: [{ job: 'Engine oil and filter', time: '12 months', distance: '10,000 km' }, { job: 'Coolant', time: '4 years' }] });
  const photos = await scheduleFromPhotos(async r => { assert.equal(r.images?.length, 1); return { text: reply }; }, ['data:image/jpeg;base64,AA==']);
  assert.deepEqual(photos.map(j => [j.title, j.days, j.dist]), [['Engine oil and filter', 365, 10000], ['Coolant', 1460, 0]]);
  const pages = ['Contents', 'Maintenance schedule. Replace engine oil and filter every 12 months or 10,000 km. Service interval for coolant: every 4 years.'];
  const pdf = await scheduleFromText(async () => ({ text: JSON.stringify({ jobs: [{ job: 'Engine oil and filter', time: '12 months', distance: '10,000 km' }, { job: 'Spark plugs', distance: '99,000 km' }] }) }), 'Schedule.pdf', pages);
  assert.deepEqual(pdf.map(j => j.title), ['Engine oil and filter']); // 99,000 isn't in the pages
  await assert.rejects(scheduleFromText(async () => ({ text: '{}' }), 'x.pdf', ['nothing useful here']), /Couldn’t find a maintenance schedule/);
  await assert.rejects(scheduleFromPhotos(async () => ({ error: 'AI help is off.' }), []), /AI help is off/);
});
