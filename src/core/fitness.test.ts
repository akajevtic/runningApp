import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays } from './days.ts';
import { predictRaces, type Past } from './fitness.ts';
import { formatRange } from './format.ts';

const today = '2026-12-24';
const run = (ago: number, meters: number, seconds: number, effort: number | null = null): Past => ({
  day: addDays(today, -ago), meters, seconds, effort,
});
const ranges = (past: Past[]) => predictRaces(past, today)!.races.map(({ range }) => range);

test('there are no race times without a recent hard run', () => {
  assert.equal(predictRaces([], today), null);
  assert.equal(predictRaces([run(100, 5000, 1370)], today), null);
  assert.equal(predictRaces([run(3, 6000, 2400, 3)], today), null);
  assert.equal(predictRaces([run(3, 2000, 480, 10)], today), null);
});

test('race times are ranges around the runner\'s own run', () => {
  const past = [run(5, 5000, 1370, 9), run(2, 6000, 2400, 3)];
  const { from, races } = predictRaces(past, today)!;
  assert.equal(from.meters, 5000);
  const [five, ten, half, marathon] = races;
  assert.ok(five.range![0] < 1370 && five.range![1] > 1370);
  assert.equal(formatRange(five.range!), '22:20 to 23:20');
  assert.ok(ten.range![0] < 2860 && ten.range![1] > 3000);
  assert.deepEqual([half.range, marathon.range], [null, null]);
});

test('half and marathon times wait for a long run from the last 6 weeks', () => {
  const hard = run(5, 10_000, 3000, 9);
  const known = (past: Past[]) => ranges([hard, ...past]).map((range) => range !== null);
  assert.deepEqual(known([run(43, 30_000, 12_000)]), [true, true, false, false]);
  assert.deepEqual(known([run(42, 14_000, 5600)]), [true, true, true, false]);
  assert.deepEqual(known([run(10, 25_000, 10_000)]), [true, true, true, true]);
  for (const [from, to] of ranges([hard, run(10, 25_000, 10_000)]) as [number, number][]) assert.ok(from < to);
});
