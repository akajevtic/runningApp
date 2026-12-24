import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addFix, breakTrack, emptyTrack, liveMeters, usableSpeed, type Fix } from './track.ts';

const METERS_PER_DEGREE = 111_195;

const at = (
  s: number, north: number, east = 0, accuracy: number | null = 5, speed: number | null = null,
): Fix => ({
  t: s * 1000,
  lat: north / METERS_PER_DEGREE,
  lon: east / METERS_PER_DEGREE,
  accuracy,
  speed,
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
  const track = run([at(0, 0, 0, 5, 3), at(10, 30, 0, 5, 3), at(11, 33, 0, 5, 3)]);
  assert.ok(Math.abs(track.meters - 30) < 0.1);
  assert.ok(Math.abs(liveMeters(track) - 33) < 0.1);
});

function lieStill(accuracy: number, speed: number | null, seconds: number) {
  let seed = 1;
  const push = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return ((seed / 2_147_483_647) * 2 - 1) * accuracy * 0.25;
  };
  let north = 0;
  let east = 0;
  return Array.from({ length: seconds }, (_, s) => {
    north = north * 0.95 + push();
    east = east * 0.95 + push();
    return at(s, north, east, accuracy, speed);
  });
}

test('GPS drift indoors adds no distance', () => {
  for (const accuracy of [8, 15, 25]) {
    assert.equal(liveMeters(run(lieStill(accuracy, 0, 600))), 0);
    assert.equal(liveMeters(run(lieStill(accuracy, null, 60))), 0);
  }
});

test('running counts in full with weak GPS and with no speed', () => {
  for (const [accuracy, speed] of [[5, 2.5], [25, 2.5], [25, null]] as const) {
    const track = run(Array.from({ length: 401 }, (_, s) => at(s, s * 2.5, 0, accuracy, speed)));
    assert.ok(Math.abs(liveMeters(track) - 1000) <= 2 * accuracy, `${accuracy} ${speed} ${liveMeters(track)}`);
  }
});

test('a stop keeps the last meters and ignores drift during it', () => {
  let track = run([at(0, 0, 0, 10, 3), at(10, 30, 0, 10, 3), at(11, 33, 0, 10, 3)]);
  for (let s = 12; s < 72; s++) track = addFix(track, at(s, 33 + (s - 11) * 0.2, 0, 10, 0.1));
  assert.ok(Math.abs(liveMeters(track) - 33) < 0.5, `${liveMeters(track)}`);
  track = addFix(track, at(82, 75, 0, 10, 3));
  assert.ok(Math.abs(liveMeters(track) - 63) < 0.5, `${liveMeters(track)}`);
});

test('distance covered while GPS was gone counts even if the runner then stands', () => {
  assert.ok(Math.abs(liveMeters(run([at(0, 0, 0, 5, 3), at(30, 90, 0, 5, 0)])) - 90) < 0.1);
});

test('speed is used only when its error leaves no doubt about standing or moving', () => {
  assert.equal(usableSpeed(3, 0.5), 3);
  assert.equal(usableSpeed(0, 0.4), 0);
  assert.equal(usableSpeed(0, 1), null);
  assert.equal(usableSpeed(1.2, 1), null);
  assert.equal(usableSpeed(3, null), null);
  assert.equal(usableSpeed(null, null), null);
});
