import { openDatabaseSync } from 'expo-sqlite';

import { defaultCoachSettings, type CoachSettings } from '../core/coach.ts';
import { mergeRuns, type PastRun } from '../core/history.ts';
import type { ImportedRun } from '../core/import.ts';

const SCHEMA = 2;
const NOT_A_BACKUP = 'This file is not a backup from this app.';

export const db = openDatabaseSync('phase0.db');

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

const version = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version ?? 0;
if (version < 1) {
  db.withTransactionSync(() => {
    db.execSync(`
      ALTER TABLE run ADD COLUMN title TEXT NOT NULL DEFAULT 'Run';
      ALTER TABLE run ADD COLUMN steps TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE run ADD COLUMN meters REAL;
      ALTER TABLE run ADD COLUMN seconds REAL;
      ALTER TABLE run ADD COLUMN effort INTEGER;
      CREATE TABLE pause (run INTEGER NOT NULL, started INTEGER NOT NULL, ended INTEGER);
      CREATE INDEX pause_run ON pause (run);
      CREATE TABLE imported (
        id INTEGER PRIMARY KEY, source TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER NOT NULL,
        meters REAL NOT NULL, seconds REAL NOT NULL, UNIQUE (source, started)
      );
      CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      PRAGMA user_version = 1;
    `);
  });
}

if (version < 2) {
  db.withTransactionSync(() => {
    db.execSync(`
      ALTER TABLE fix ADD COLUMN speed REAL;
      UPDATE setting SET value = json_set(value, '$.summaryKm', 'auto')
        WHERE key = 'coach' AND json_extract(value, '$.summaryKm') = 5;
      PRAGMA user_version = 2;
    `);
  });
}

const listeners = new Set<() => void>();
let revision = 0;

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function getRevision(): number {
  return revision;
}

export function changed(): void {
  revision++;
  for (const listener of listeners) listener();
}

export function getSetting<T>(key: string, fallback: T): T {
  const row = db.getFirstSync<{ value: string }>('SELECT value FROM setting WHERE key = ?', key);
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export function putSetting(key: string, value: unknown): void {
  db.runSync(
    'INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
    key,
    JSON.stringify(value),
  );
}

let coachSettings: CoachSettings | null = null;

export function getCoachSettings(): CoachSettings {
  coachSettings ??= { ...defaultCoachSettings, ...getSetting<Partial<CoachSettings>>('coach', {}) };
  return coachSettings;
}

export function saveCoachSettings(settings: CoachSettings): void {
  putSetting('coach', settings);
  coachSettings = settings;
  changed();
}

let history: { revision: number; runs: PastRun[] } | null = null;

export function getHistory(): PastRun[] {
  if (history?.revision !== revision) {
    const rows = db.getAllSync<PastRun>(`
      SELECT 'app' AS source, id, started, ended, meters, seconds, effort
        FROM run WHERE ended IS NOT NULL AND meters IS NOT NULL
      UNION ALL
      SELECT source, id, started, ended, meters, seconds, NULL FROM imported
    `);
    history = { revision, runs: mergeRuns(rows) };
  }
  return history.runs;
}

const countImported = () => db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM main.imported')?.n ?? 0;

export function saveImported(runs: ImportedRun[]): number {
  const before = countImported();
  db.withTransactionSync(() => {
    for (const run of runs) {
      db.runSync(
        'INSERT OR IGNORE INTO imported (source, started, ended, meters, seconds) VALUES (?, ?, ?, ?, ?)',
        run.source, run.started, run.ended, run.meters, run.seconds,
      );
    }
  });
  changed();
  return countImported() - before;
}

export function writeBackup(path: string): void {
  db.runSync('VACUUM INTO ?', path);
}

export type Restored = { runs: number; plan: boolean };

export function restoreBackup(path: string): Restored {
  try {
    db.runSync('ATTACH DATABASE ? AS backup', path);
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  try {
    checkBackup();
    const result = { runs: 0, plan: false };
    db.withTransactionSync(() => {
      const missing = db.getAllSync<{ id: number }>(`
        SELECT id FROM backup.run WHERE ended IS NOT NULL AND meters IS NOT NULL
          AND started NOT IN (SELECT started FROM main.run) ORDER BY started
      `);
      for (const { id } of missing) {
        const { lastInsertRowId } = db.runSync(
          `INSERT INTO main.run (started, ended, restarts, title, steps, meters, seconds, effort)
            SELECT started, ended, restarts, title, steps, meters, seconds, effort FROM backup.run WHERE id = ?`,
          id,
        );
        db.runSync(
          `INSERT INTO main.fix (run, t, lat, lon, accuracy, speed, background)
            SELECT ?, t, lat, lon, accuracy, speed, background FROM backup.fix WHERE run = ? ORDER BY rowid`,
          lastInsertRowId, id,
        );
        db.runSync(
          'INSERT INTO main.pause (run, started, ended) SELECT ?, started, ended FROM backup.pause WHERE run = ?',
          lastInsertRowId, id,
        );
      }
      const before = countImported();
      db.runSync(`
        INSERT OR IGNORE INTO main.imported (source, started, ended, meters, seconds)
          SELECT source, started, ended, meters, seconds FROM backup.imported
      `);
      result.runs = missing.length + countImported() - before;
      if (getSetting('goal', null) === null) {
        db.runSync('INSERT OR REPLACE INTO main.setting (key, value) SELECT key, value FROM backup.setting');
        result.plan = getSetting('goal', null) !== null;
      }
    });
    coachSettings = null;
    changed();
    return result;
  } finally {
    db.runSync('DETACH DATABASE backup');
  }
}

function checkBackup(): void {
  let version = 0;
  try {
    const tables = db.getFirstSync<{ n: number }>(`
      SELECT COUNT(*) AS n FROM backup.sqlite_master
        WHERE type = 'table' AND name IN ('run', 'fix', 'pause', 'imported', 'setting')
    `);
    if (tables?.n === 5) {
      version = db.getFirstSync<{ user_version: number }>('PRAGMA backup.user_version')?.user_version ?? 0;
    }
  } catch {
    version = 0;
  }
  if (version < SCHEMA) throw new Error(NOT_A_BACKUP);
  if (version > SCHEMA) throw new Error('This backup is from a newer version of the app. Update the app first.');
}

export function setEffort(id: number, effort: number): void {
  db.runSync('UPDATE run SET effort = ? WHERE id = ?', effort, id);
  changed();
}
