import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toGpx } from './gpx.ts';

const fix = (s: number, meters: number, accuracy = 5) => ({
  t: Date.UTC(2026, 11, 24, 8, 0, s), lat: 10 + meters / 111_195, lon: 20, accuracy, speed: 3,
});

test('the Strava file keeps good positions and splits at pauses', () => {
  const fixes = [fix(1, 0), fix(2, 3), fix(3, 6, 90), fix(4, 900), fix(5, 12), fix(60, 500), fix(61, 503)];
  const gpx = toGpx('Tempo <5 & 10>', fixes, [{ started: fixes[4].t + 500 }]);
  const segments = gpx.split('<trkseg>').slice(1).map((part) => part.match(/<trkpt /g)!.length);
  assert.deepEqual(segments, [3, 2]);
  assert.match(gpx, /<name>Tempo &lt;5 &amp; 10&gt;<\/name><type>running<\/type>/);
  assert.match(gpx, /<trkpt lat="10\.0000000" lon="20\.0000000"><time>2026-12-24T08:00:01\.000Z<\/time><\/trkpt>/);
});

test('pauses before the first and after the last position leave no empty parts', () => {
  const gpx = toGpx('Run', [fix(10, 0), fix(11, 3)], [{ started: fix(1, 0).t }, { started: fix(2, 0).t }, { started: fix(20, 0).t }]);
  assert.equal(gpx.match(/<trkseg>/g)!.length, 1);
});
