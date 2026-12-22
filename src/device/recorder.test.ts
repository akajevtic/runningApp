import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mock, test } from 'node:test';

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
      getFirstSync: (sql: string) => sqlite.prepare(sql).get() ?? null,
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

let loads = 0;
const launch = (): Promise<typeof import('./recorder.ts')> => import(`./recorder.ts?launch=${loads++}`);

const move = (t: number, meters: number) =>
  onPosition({
    timestamp: t,
    coordinates: { latitude: meters / 111_195, longitude: 0 },
    horizontalAccuracy: 5,
  });

test('a run survives iOS closing the app', async () => {
  let app = await launch();
  await app.startRun();
  const { started } = app.getRun()!;

  move(started - 5000, 0);
  for (let s = 1; s <= 60; s++) move(started + s * 1000, s * 3);
  assert.equal(spoken.filter((text) => text.startsWith('1 minute.')).length, 1);

  gps.on = false;
  app = await launch();
  await app.resumeIfNeeded();
  assert.equal(gps.on, true);
  assert.equal(app.getRun()!.restarts, 1);

  appState.currentState = 'background';
  for (let s = 61; s <= 120; s++) move(started + s * 1000, s * 3);
  const run = app.getRun()!;
  assert.ok(Math.abs(run.track.meters - 357) < 6, `${run.track.meters}`);
  assert.equal(run.backgroundFixes, 60);
  assert.equal(spoken.filter((text) => text.startsWith('1 minute.')).length, 1);
  assert.equal(spoken.filter((text) => text.startsWith('2 minutes.')).length, 1);

  await app.stopRun();
  assert.equal(gps.on, false);
  move(started + 130_000, 500);
  assert.equal(app.getRun()!.backgroundFixes, 60);
});

test('GPS left on after a finished run is turned off at launch', async () => {
  gps.on = true;
  const app = await launch();
  await app.resumeIfNeeded();
  assert.equal(gps.on, false);
  assert.equal(app.getRun()!.restarts, 1);
});

test('a run that cannot start leaves nothing behind', async () => {
  const app = await launch();
  const before = app.getRun()!.id;
  gps.failStart = true;
  await assert.rejects(app.startRun(), /no GPS/);
  assert.equal(app.getRun()!.id, before);
  assert.equal((await launch()).getRun()!.id, before);
});
