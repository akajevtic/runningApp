import assert from 'node:assert/strict';
import { test } from 'node:test';

import { strToU8, Zip, ZipDeflate, zipSync } from 'fflate';

import { mergeRuns, toPast, type PastRun } from './history.ts';
import { readExport } from './import.ts';

async function* slices(data: Uint8Array, size: number) {
  for (let i = 0; i < data.length; i += size) yield data.subarray(i, i + size);
}

const read = (data: string | Uint8Array, size = 50_000) =>
  readExport(slices(typeof data === 'string' ? strToU8(data) : data, size));

const health = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [ <!ELEMENT Workout (MetadataEntry*)> ]>
<HealthData locale="sr_RS">
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="Šetač" value="12"/>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="30" durationUnit="min" totalDistance="5.02" totalDistanceUnit="km" sourceName="Strava" startDate="2024-05-01 07:12:33 +0200" endDate="2024-05-01 07:43:33 +0200"/>
 <Workout workoutActivityType="HKWorkoutActivityTypeCycling" duration="60" durationUnit="min" totalDistance="20" totalDistanceUnit="km" startDate="2024-05-02 07:00:00 +0200" endDate="2024-05-02 08:00:00 +0200"/>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="50.5" durationUnit="min" sourceName="Mi Fitness" startDate="2024-12-03 18:00:00 +0100" endDate="2024-12-03 18:51:00 +0100">
  <MetadataEntry key="HKIndoorWorkout" value="0"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="151" unit="count/min"/>
  <WorkoutStatistics type="HKQuantityTypeIdentifierDistanceWalkingRunning" sum="5" unit="mi"/>
  <WorkoutRoute sourceName="x"><FileReference path="/a.gpx"/></WorkoutRoute>
 </Workout>
 <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="5" durationUnit="min" startDate="2024-12-04 18:00:00 +0100" endDate="2024-12-04 18:05:00 +0100"/>
</HealthData>`;

test('reads runs from a Health export in both formats, whatever the chunk size', async () => {
  for (const size of [7, 100, 50_000]) {
    const runs = await read(health, size);
    assert.equal(runs.length, 2);
    assert.deepEqual(runs[0], {
      source: 'health',
      started: Date.UTC(2024, 4, 1, 5, 12, 33),
      ended: Date.UTC(2024, 4, 1, 5, 43, 33),
      meters: 5020,
      seconds: 1800,
    });
    assert.equal(Math.round(runs[1].meters), 8047);
    assert.equal(runs[1].seconds, 3030);
  }
});

const strava = `Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Elapsed Time,Moving Time,Distance
1,"Jan 5, 2024, 7:12:33 PM","Morning, ""easy""",Run,"two
lines",1900,5.01,1900.0,1800.0,5012.3
2,"Jan 6, 2024, 12:00:05 AM",Ride,Ride,,3600,20.00,3600.0,3500.0,20000
3,"Jan 7, 2024, 12:00:05 AM",Night,Trail Run,,1200,3.00,1200.0,,3000
`;

test('reads runs from a Strava export', async () => {
  const runs = await read(strava);
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[0], {
    source: 'strava',
    started: Date.UTC(2024, 0, 5, 19, 12, 33),
    ended: Date.UTC(2024, 0, 5, 19, 44, 13),
    meters: 5012.3,
    seconds: 1800,
  });
  assert.equal(runs[1].started, Date.UTC(2024, 0, 7, 0, 0, 5));
  assert.equal(runs[1].seconds, 1200);
});

test('reads both exports straight from the zip', async () => {
  const healthZip = zipSync({
    'apple_health_export/export_cda.xml': strToU8('<ClinicalDocument/>'),
    'apple_health_export/export.xml': strToU8(health),
    'apple_health_export/workout-routes/a.gpx': strToU8('<gpx/>'),
  });
  assert.equal((await read(healthZip, 64)).length, 2);

  const pieces: Uint8Array[] = [];
  const zip = new Zip((error, data) => {
    if (error) throw error;
    pieces.push(data);
  });
  for (const [name, text] of [['profile.csv', 'a,b'], ['activities.csv', strava]]) {
    const file = new ZipDeflate(name);
    zip.add(file);
    file.push(strToU8(text), true);
  }
  zip.end();
  assert.equal((await read(Buffer.concat(pieces), 64)).length, 2);
});

test('other files are refused clearly', async () => {
  await assert.rejects(read('hello'), /no running data/);
  await assert.rejects(read(new Uint8Array(0)), /no running data/);
  await assert.rejects(read(zipSync({ 'photo.jpg': strToU8('x') })), /no running data/);
});

const run = (source: PastRun['source'], startMinute: number, minutes: number): PastRun => ({
  source,
  id: startMinute,
  started: startMinute * 60_000,
  ended: (startMinute + minutes) * 60_000,
  meters: minutes * 180,
  seconds: minutes * 60,
  effort: null,
});

test('one run from three sources counts once, and the app wins', () => {
  const merged = mergeRuns([run('strava', 1, 30), run('health', 0, 31), run('app', 2, 29), run('strava', 40, 20)]);
  assert.deepEqual(merged.map((r) => r.source), ['strava', 'app']);
  assert.equal(toPast(merged).length, 2);
});

test('back to back runs stay separate', () => {
  assert.equal(mergeRuns([run('app', 0, 30), run('strava', 29, 30)]).length, 2);
});
