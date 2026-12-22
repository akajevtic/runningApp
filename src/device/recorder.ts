import {
  defineLocationTask,
  Location,
  LocationAccuracy,
  LocationProfile,
  LocationUpdatesHandle,
} from 'expo-location/next';
import { openDatabaseSync } from 'expo-sqlite';
import { AppState } from 'react-native';

import { addFix, emptyTrack, minuteCue, type Fix, type Track } from '../core/track.ts';
import { say } from './voice.ts';

export type RunState = {
  id: number;
  started: number;
  ended: number | null;
  track: Track;
  backgroundFixes: number;
  restarts: number;
  spokenMinute: number;
  error: string;
};

type RunRow = { id: number; started: number; ended: number | null; restarts: number };

const db = openDatabaseSync('phase0.db');
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS run (
    id INTEGER PRIMARY KEY, started INTEGER NOT NULL, ended INTEGER, restarts INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS fix (
    run INTEGER NOT NULL, t REAL NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
    accuracy REAL, background INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS fix_run ON fix (run);
`);

const TASK = 'run-location';
const updates = new LocationUpdatesHandle(TASK).withProfile(LocationProfile.FITNESS);

let current = loadLastRun();

defineLocationTask({
  taskName: TASK,
  onPosition: (position) =>
    record({
      t: position.timestamp,
      lat: position.coordinates.latitude,
      lon: position.coordinates.longitude,
      accuracy: position.horizontalAccuracy,
    }),
  onError: (error) => {
    if (current) current.error = error.message;
  },
});

export function getRun(): RunState | null {
  return current;
}

export async function startRun(): Promise<void> {
  if (current && current.ended === null) return;

  const permission = await Location.requestForegroundPermissions();
  if (!permission.granted) throw new Error('Allow location for this app in iPhone Settings.');
  if (permission.accuracy !== LocationAccuracy.FULL) {
    throw new Error('Turn on Precise Location for this app in iPhone Settings.');
  }
  await Location.requestBackgroundPermissions();

  const started = Date.now();
  const { lastInsertRowId } = db.runSync('INSERT INTO run (started) VALUES (?)', started);
  const previous = current;
  current = newState({ id: lastInsertRowId, started, ended: null, restarts: 0 });
  try {
    await updates.start();
  } catch (error) {
    db.runSync('DELETE FROM run WHERE id = ?', lastInsertRowId);
    current = previous;
    throw error;
  }
  void say('Run started.');
}

export async function stopRun(): Promise<void> {
  if (!current || current.ended !== null) return;
  current.ended = Date.now();
  db.runSync('UPDATE run SET ended = ? WHERE id = ?', current.ended, current.id);
  void say('Run finished.');
  await updates.stop();
}

export async function resumeIfNeeded(): Promise<void> {
  const active = current?.ended === null;
  const started = await updates.hasStarted();
  if (active && !started) await updates.start();
  if (!active && started) await updates.stop();
}

function record(fix: Fix) {
  if (!current || current.ended !== null || fix.t < current.started) return;
  const background = AppState.currentState !== 'active';
  db.runSync(
    'INSERT INTO fix (run, t, lat, lon, accuracy, background) VALUES (?, ?, ?, ?, ?, ?)',
    current.id, fix.t, fix.lat, fix.lon, fix.accuracy, background ? 1 : 0,
  );
  current.track = addFix(current.track, fix);
  if (background) current.backgroundFixes++;

  const seconds = (fix.t - current.started) / 1000;
  const minute = Math.floor(seconds / 60);
  if (minute > current.spokenMinute) {
    current.spokenMinute = minute;
    void say(minuteCue(current.track.meters, seconds));
  }
}

function loadLastRun(): RunState | null {
  const row = db.getFirstSync<RunRow>('SELECT * FROM run ORDER BY id DESC LIMIT 1');
  if (!row) return null;
  const state = newState(row);
  const fixes = db.getAllSync<Fix & { background: number }>(
    'SELECT t, lat, lon, accuracy, background FROM fix WHERE run = ? ORDER BY rowid',
    row.id,
  );
  for (const fix of fixes) {
    state.track = addFix(state.track, fix);
    state.backgroundFixes += fix.background;
  }
  if (row.ended === null) {
    db.runSync('UPDATE run SET restarts = restarts + 1 WHERE id = ?', row.id);
    state.restarts++;
    const lastT = fixes.at(-1)?.t ?? row.started;
    state.spokenMinute = Math.floor((lastT - row.started) / 60_000);
  }
  return state;
}

function newState(row: RunRow): RunState {
  return { ...row, track: emptyTrack, backgroundFixes: 0, spokenMinute: 0, error: '' };
}
