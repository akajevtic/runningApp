import { localDay } from './days.ts';
import type { Past } from './fitness.ts';

export type Source = 'app' | 'health' | 'strava';

export type PastRun = {
  source: Source;
  id: number;
  started: number;
  ended: number;
  meters: number;
  seconds: number;
  effort: number | null;
};

const trust: Record<Source, number> = { app: 0, health: 1, strava: 2 };
const LONGEST_RUN_MS = 24 * 3_600_000;

export function mergeRuns(runs: PastRun[]): PastRun[] {
  const kept: PastRun[] = [];
  for (const run of [...runs].sort((a, b) => a.started - b.started)) {
    let twin = -1;
    for (let i = kept.length - 1; i >= 0 && run.started - kept[i].started < LONGEST_RUN_MS; i--) {
      if (isSameRun(kept[i], run)) {
        twin = i;
        break;
      }
    }
    if (twin < 0) kept.push(run);
    else if (trust[run.source] < trust[kept[twin].source]) kept[twin] = run;
  }
  return kept.sort((a, b) => b.started - a.started);
}

function isSameRun(a: PastRun, b: PastRun): boolean {
  const shared = Math.min(a.ended, b.ended) - Math.max(a.started, b.started);
  return shared > 0.5 * Math.min(a.ended - a.started, b.ended - b.started);
}

export function toPast(runs: PastRun[]): Past[] {
  return runs.map(({ started, meters, seconds, effort }) => ({
    day: localDay(started),
    meters,
    seconds,
    effort,
  }));
}
