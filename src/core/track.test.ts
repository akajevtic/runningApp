import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addFix, breakTrack, emptyTrack, liveMeters, type Fix } from './track.ts';

const METERS_PER_DEGREE = 111_195;

const at = (s: number, north: number, east = 0, accuracy: number | null = 5): Fix => ({
  t: s * 1000,
  lat: north / METERS_PER_DEGREE,
  lon: east / METERS_PER_DEGREE,
  accuracy,
});

const run = (fixes: Fix[]) => fixes.reduce(addFix, emptyTrack);

test('straight kilometer measures within 1%', () => {
  const track = run(Array.from({ length: 401 }, (_, s) => at(s, s * 2.5)));
  assert.ok(Math.abs(track.meters - 1000) < 10, `${track.meters}`);
  assert.equal(track.lostGaps, 0);
});

test('jitter while standing adds no distance', () => {
  const track = run(Array.from({ length: 300 }, (_, s) => at(s, (s % 3) - 1, (s % 2) * 2 - 1)));
  assert.equal(track.meters, 0);
});

test('unusable fixes are ignored', () => {
  const track = run([
    at(0, 0),
    at(1, 500, 0, 80),
    at(2, 500, 0, null),
    at(3, 500, 0, -1),
    at(4, 900),
    at(5, 12),
    at(4, 40),
  ]);
  assert.ok(Math.abs(track.meters - 12) < 0.1, `${track.meters}`);
  assert.equal(track.accepted, 2);
});

test('a gap while moving is lost GPS, a gap while standing is not', () => {
  const moving = run([at(0, 0), at(30, 90)]);
  assert.equal(moving.lostGaps, 1);
  assert.equal(moving.longestLostS, 30);

  const standing = run([at(0, 0), at(60, 2)]);
  assert.equal(standing.lostGaps, 0);
});

test('movement during a break is not counted', () => {
  let track = run([at(0, 0), at(10, 30)]);
  track = addFix(breakTrack(track), at(600, 900));
  track = addFix(track, at(610, 930));
  assert.ok(Math.abs(track.meters - 60) < 0.5, `${track.meters}`);
  assert.equal(track.lostGaps, 0);
  assert.equal(track.accepted, 4);
});

test('live meters include the step not yet counted', () => {
  const track = run([at(0, 0), at(10, 30), at(11, 33)]);
  assert.ok(Math.abs(track.meters - 30) < 0.1);
  assert.ok(Math.abs(liveMeters(track) - 33) < 0.1);
});
