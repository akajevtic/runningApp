import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { mock, test } from 'node:test';

import type { ActivityState } from './activity.ts';

const sqlite = new DatabaseSync(':memory:');
const spoken: string[] = [];
const appState = { currentState: 'active' };
const gps = { on: false, failStart: false };
let onPosition: (position: object) => void;

mock.module('expo-sqlite', {
  namedExports: {
    openDatabaseSync: () => ({
      execSync: (sql: string) => sqlite.exec(sql),
      runSync: (sql: string, ...args: any[]) => ({
        lastInsertRowId: Number(sqlite.prepare(sql).run(...args).lastInsertRowid),
      }),
      withTransactionSync: (task: () => void) => {
        sqlite.exec('BEGIN');
        task();
        sqlite.exec('COMMIT');
      },
      getFirstSync: (sql: string, ...args: any[]) => sqlite.prepare(sql).get(...args) ?? null,
      getAllSync: (sql: string, ...args: any[]) => sqlite.prepare(sql).all(...args),
    }),
  },
});
mock.module('expo-location/next', {
  namedExports: {
    Location: {
      requestForegroundPermissions: async () => ({ granted: true, accuracy: 'full' }),
      requestBackgroundPermissions: async () => ({ granted: false }),
    },
    LocationAccuracy: { FULL: 'full' },
    LocationProfile: { FITNESS: 'fitness' },
    LocationUpdatesHandle: class {
      withProfile() {
        return this;
      }
      async start() {
        if (gps.failStart) throw new Error('no GPS');
        gps.on = true;
      }
      async stop() {
        gps.on = false;
      }
      async hasStarted() {
        return gps.on;
      }
    },
    defineLocationTask: (task: { onPosition: typeof onPosition }) => {
      onPosition = task.onPosition;
    },
  },
});
mock.module('react-native', { namedExports: { AppState: appState } });
mock.module(new URL('./voice.ts', import.meta.url).href, {
  namedExports: { say: async (text: string) => void spoken.push(text) },
});

const shown: ActivityState[] = [];
let onLockScreen = false;
mock.module(new URL('./activity.ts', import.meta.url).href, {
  namedExports: {
    startActivity: (state: (typeof shown)[0]) => {
      onLockScreen = true;
      shown.push(state);
    },
    updateActivity: (state: (typeof shown)[0]) => shown.push(state),
    endActivity: () => (onLockScreen = false),
  },
});

mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.UTC(2026, 11, 23, 8) });
const wait = (seconds: number) => mock.timers.tick(seconds * 1000);

sqlite.exec(`
  CREATE TABLE run (id INTEGER PRIMARY KEY, started INTEGER NOT NULL, ended INTEGER, restarts INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE fix (run INTEGER NOT NULL, t REAL NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, accuracy REAL, background INTEGER NOT NULL);
  INSERT INTO run (started, ended) VALUES (1000000, 1600000);
`);
for (let s = 1; s <= 600; s++) {
  sqlite
    .prepare('INSERT INTO fix VALUES (1, ?, ?, 0, 5, 0)')
    .run(1_000_000 + s * 1000, (s * 3) / 111_195);
}

let loads = 0;
const launch = async () => {
  const run = `launch=${loads++}`;
  const recorder: typeof import('./recorder.ts') = await import(`./recorder.ts?${run}`);
  return recorder;
};
const store = await import('./store.ts');

type App = Awaited<ReturnType<typeof launch>>;
const begin = async (app: App, ...run: Parameters<App['prepareRun']>) => {
  await app.prepareRun(...run);
  app.countDown();
  wait(3);
};

let place = 0;
const go = (seconds: number, speed = 3) => {
  for (let s = 0; s < seconds; s++) {
    wait(1);
    place += speed;
    onPosition({
      timestamp: Date.now(),
      coordinates: { latitude: place / 111_195, longitude: 0 },
      horizontalAccuracy: 5,
      speed,
      speedAccuracy: 0.5,
    });
  }
};
const heard = (pattern: RegExp) => spoken.filter((text) => pattern.test(text)).length;

test('runs recorded by the first version keep their distance', async () => {
  await launch();
  const [old] = store.getHistory();
  assert.ok(Math.abs(old.meters - 1797) < 12, `${old.meters}`);
  assert.equal(old.seconds, 600);
});

test('a run survives iOS closing the app', async () => {
  let app = await launch();
  await begin(app, 'Easy run', [{ kind: 'run', meters: 2000, seconds: null, pace: 333, ceiling: false }]);
  assert.match(spoken.at(-1)!, /^Run started\. Run 2 kilometers at/);
  go(350);

  gps.on = false;
  app = await launch();
  await app.resumeIfNeeded();
  assert.equal(gps.on, true);
  assert.equal(app.getRun()!.restarts, 1);

  appState.currentState = 'background';
  go(330);
  const run = app.getRun()!;
  assert.ok(Math.abs(run.track.meters - 2037) < 8, `${run.track.meters}`);
  assert.equal(run.backgroundFixes, 330);
  assert.equal(heard(/^Goal reached/), 1);

  const id = await app.stopRun();
  assert.equal(gps.on, false);
  assert.equal(app.getRun(), null);
  go(5);
  const saved = store.getHistory()[0];
  assert.equal(saved.id, id);
  assert.equal(Math.round(saved.seconds), 680);
  const splits = app.loadRun(id!)!.run.coach.splits;
  assert.deepEqual(splits.map(Math.round), run.coach.splits.map(Math.round));
  assert.ok(splits.length === 2 && splits[0] < 340, `${splits}`);
  appState.currentState = 'active';
});

test('lying in bed records no distance and no pace', async () => {
  let app = await launch();
  await begin(app, 'Bed', [{ kind: 'run', meters: 10_000, seconds: null, pace: 300, ceiling: false }]);
  for (let s = 0; s < 120; s++) {
    wait(1);
    onPosition({
      timestamp: Date.now(),
      coordinates: { latitude: (place + (s % 40)) / 111_195, longitude: 0 },
      horizontalAccuracy: 15,
      speed: 0,
      speedAccuracy: 0.4,
    });
  }
  const check = () => {
    const { track, coach } = app.getRun()!;
    assert.deepEqual([track.meters, coach.pace], [0, null]);
  };
  check();
  app = await launch();
  check();
  app.deleteRun((await app.stopRun())!);
});

test('a pause counts neither time nor distance, also after a restart', async () => {
  let app = await launch();
  await begin(app);
  go(100);
  app.pauseRun();
  go(300, 2);
  assert.ok(app.isPaused(app.getRun()!));
  app = await launch();
  assert.ok(app.isPaused(app.getRun()!));
  app.continueRun();
  go(100);
  const run = app.getRun()!;
  assert.equal(Math.round(app.movingSeconds(run)), 200);
  assert.ok(Math.abs(run.track.meters - 594) < 12, `${run.track.meters}`);
  const id = (await app.stopRun())!;
  const again = app.loadRun(id)!;
  assert.ok(Math.abs(again.run.track.meters - run.track.meters) < 0.01);
});

test('the lock screen follows the run', async () => {
  const app = await launch();
  await begin(app, 'Lock screen', [{ kind: 'run', meters: null, seconds: null, pace: 500, ceiling: false }]);
  assert.equal(onLockScreen, true);
  const mine = () => shown.filter((state) => state.title === 'Lock screen');
  const began = Date.now();
  go(100);
  assert.ok(mine().length <= 22);
  assert.equal(mine().at(-1)!.status, 'Too fast');
  assert.ok(Math.abs(mine().at(-1)!.runningSince! - began) < 1000);
  app.pauseRun();
  assert.deepEqual([mine().at(-1)!.status, mine().at(-1)!.runningSince], ['Paused', null]);
  await app.stopRun();
  assert.equal(onLockScreen, false);
});

test('the lock screen counts down a rest and shows the next part at once', async () => {
  let app = await launch();
  const step = { meters: null, seconds: null, pace: null, ceiling: false };
  await begin(app, 'Lock intervals', [
    { ...step, kind: 'work', meters: 400, pace: 333 },
    { ...step, kind: 'recover', seconds: 60 },
    { ...step, kind: 'work', meters: 400, pace: 333 },
  ]);
  const mine = () => shown.filter((state) => state.title === 'Lock intervals').at(-1)!;
  assert.deepEqual([mine().step, mine().stepLeft, mine().stepEnds], ['Fast 1 of 2', '400 m', null]);
  while (app.getRun()!.coach.step === 0) go(1);
  assert.equal(mine().step, 'Recover');
  assert.ok(Math.abs(mine().stepEnds! - Date.now() - 60_000) < 1500);
  app.pauseRun();
  assert.equal(mine().stepEnds, null);
  wait(30);
  app.continueRun();
  go(62);
  assert.equal(mine().step, 'Fast 2 of 2');
  app = await launch();
  assert.equal(app.getRun()!.coach.step, 2);
  assert.equal(app.getRun()!.coach.laps.length, 2);
  await app.stopRun();
});

test('the lock screen and the app describe a run the same way', () => {
  const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
  assert.equal(
    read('modules/run-activity/ios/RunActivityAttributes.swift'),
    read('targets/lock-screen/RunActivityAttributes.swift'),
  );
});

test('a timed step ends while standing still', async () => {
  const app = await launch();
  const step = { meters: null, pace: null, ceiling: false };
  await begin(app, 'Intervals', [
    { ...step, kind: 'recover', seconds: 90 },
    { ...step, kind: 'cooldown', seconds: 60 },
  ]);
  wait(95);
  assert.equal(heard(/^Cool down/), 1);
  await app.stopRun();
});

test('a run forgotten for hours ends at its last position', async () => {
  let app = await launch();
  await begin(app);
  go(400);
  mock.timers.setTime(Date.now() + 5 * 3_600_000);
  app = await launch();
  await app.resumeIfNeeded();
  assert.equal(app.getRun(), null);
  assert.equal(gps.on, false);
  assert.equal(Math.round(store.getHistory()[0].seconds), 400);
});

const still = (horizontalAccuracy: number, age = 0) =>
  onPosition({
    timestamp: Date.now() - age * 1000,
    coordinates: { latitude: place / 111_195, longitude: 0 },
    horizontalAccuracy,
    speed: 0,
    speedAccuracy: 0.4,
  });

test('a run waits for GPS, counts down and then starts the clock', async () => {
  const app = await launch();
  await app.prepareRun('Wait');
  still(80);
  still(5, 60);
  wait(30);
  assert.deepEqual([app.getStart()!.count, app.getRun()], [null, null]);
  spoken.length = 0;
  still(5);
  wait(1);
  still(5);
  wait(1);
  assert.deepEqual([spoken.join(' '), app.getRun()], ['3 2 1', null]);
  wait(1);
  assert.equal(spoken.at(-1), 'Run started.');
  assert.deepEqual([app.getStart(), app.movingSeconds(app.getRun()!)], [null, 0]);
  go(10);
  app.deleteRun((await app.stopRun())!);
});

test('cancelling the countdown records nothing', async () => {
  const app = await launch();
  const runs = () => sqlite.prepare('SELECT COUNT(*) AS n FROM run').get()!.n;
  const before = runs();
  await app.prepareRun('Cancelled');
  still(5);
  wait(1);
  await app.cancelStart();
  wait(10);
  assert.deepEqual([app.getRun(), app.getStart(), gps.on, onLockScreen, runs()], [null, null, false, false, before]);
});

test('a run that cannot start leaves nothing behind', async () => {
  const app = await launch();
  const before = store.getHistory().length;
  gps.failStart = true;
  await assert.rejects(app.prepareRun(), /no GPS/);
  gps.failStart = false;
  assert.equal(app.getRun(), null);
  assert.equal(store.getHistory().length, before);
});

test('deleting a run removes everything about it', async () => {
  const app = await launch();
  const { id } = store.getHistory()[0];
  app.deleteRun(id);
  assert.equal(app.loadRun(id), null);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM fix WHERE run = ?').get(id)!.n, 0);
});

test('importing twice adds each run once', () => {
  const run = { source: 'strava' as const, started: 5_000_000, ended: 7_000_000, meters: 6000, seconds: 2000 };
  assert.equal(store.saveImported([run]), 1);
  assert.equal(store.saveImported([run]), 0);
  assert.ok(store.getHistory().some((r) => r.source === 'strava' && r.meters === 6000));
});

test('the plan is saved, paused and resumed', async () => {
  const training = await import('./training.ts');
  training.saveGoal(training.defaultGoal());
  assert.ok(training.getTraining().workouts.length > 10);
  training.pausePlan();
  assert.equal(training.getTraining().paused, true);
  assert.equal(training.getTraining().workouts.length, 0);
  training.resumePlan();
  assert.ok(training.getTraining().workouts.length > 10);
  training.deleteGoal();
  assert.equal(training.getTraining().goal, null);
});

test('a backup brings back missing runs, deletes nothing and never replaces a plan', async (t) => {
  const training = await import('./training.ts');
  const app = await launch();
  const folder = mkdtempSync(join(tmpdir(), 'backup-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, "it's a backup.db");
  const count = (table: string) => sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n;
  const all = () => ['run', 'fix', 'pause', 'imported'].map(count);

  await begin(app, 'Kept <safe>');
  go(60);
  app.pauseRun();
  wait(20);
  app.continueRun();
  go(60);
  const id = (await app.stopRun())!;
  store.setEffort(id, 6);
  training.saveGoal({ ...training.defaultGoal(), meters: 5000 });
  store.saveCoachSettings({ ...store.getCoachSettings(), tolerance: 20 });
  const saved = app.loadRun(id)!;
  const full = all();
  store.writeBackup(file);

  assert.deepEqual(store.restoreBackup(file), { runs: 0, plan: false });
  assert.deepEqual(all(), full);

  app.deleteRun(id);
  sqlite.exec('DELETE FROM imported');
  await begin(app, 'Newer');
  go(30);
  const newer = (await app.stopRun())!;
  training.saveGoal({ ...training.defaultGoal(), meters: 10_000 });
  assert.deepEqual(store.restoreBackup(file), { runs: 2, plan: false });
  assert.equal(training.getTraining().goal!.meters, 10_000);
  assert.equal(app.loadRun(newer)!.run.title, 'Newer');
  const back = app.loadRun(store.getHistory().find((run) => run.started === saved.run.started)!.id)!;
  assert.deepEqual({ ...back, run: { ...back.run, id } }, saved);

  training.deleteGoal();
  store.saveCoachSettings({ ...store.getCoachSettings(), tolerance: 5 });
  assert.deepEqual(store.restoreBackup(file), { runs: 0, plan: true });
  assert.equal(training.getTraining().goal!.meters, 5000);
  assert.equal(store.getCoachSettings().tolerance, 20);

  const wrong = join(folder, 'wrong.db');
  writeFileSync(wrong, 'not a database, only some text that is long enough to be read as a header'.repeat(20));
  assert.throws(() => store.restoreBackup(wrong), /not a backup/);
  const other = join(folder, 'other.db');
  const foreign = new DatabaseSync(other);
  foreign.exec('CREATE TABLE run (id INTEGER)');
  foreign.close();
  assert.throws(() => store.restoreBackup(other), /not a backup/);
  assert.deepEqual(store.restoreBackup(file), { runs: 0, plan: false });
  training.deleteGoal();
});
