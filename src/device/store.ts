import { openDatabaseSync } from 'expo-sqlite';

import { defaultCoachSettings, type CoachSettings } from '../core/coach.ts';
import { mergeRuns, type PastRun } from '../core/history.ts';
import type { ImportedRun } from '../core/import.ts';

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

export function saveImported(runs: ImportedRun[]): number {
  const count = () => db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM imported')?.n ?? 0;
  const before = count();
  db.withTransactionSync(() => {
    for (const run of runs) {
      db.runSync(
        'INSERT OR IGNORE INTO imported (source, started, ended, meters, seconds) VALUES (?, ?, ?, ?, ?)',
        run.source, run.started, run.ended, run.meters, run.seconds,
      );
    }
  });
  changed();
  return count() - before;
}

export function setEffort(id: number, effort: number): void {
  db.runSync('UPDATE run SET effort = ? WHERE id = ?', effort, id);
  changed();
}
