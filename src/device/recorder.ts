import {
  defineLocationTask,
  Location,
  LocationAccuracy,
  LocationProfile,
  LocationUpdatesHandle,
} from 'expo-location/next';
import { AppState } from 'react-native';

import { currentStep, forgetPace, paceLabels, paceStatus, startCoach, stepLeft, tick, type Coach } from '../core/coach.ts';
import { formatClock, formatKm, formatPace, speakSummary } from '../core/format.ts';
import { amount, announceStep, stepLabel, type Step } from '../core/goal.ts';
import { addFix, breakTrack, emptyTrack, liveMeters, usableSpeed, type Fix, type Track } from '../core/track.ts';
import { endActivity, startActivity, updateActivity, type ActivityState } from './activity.ts';
import { changed, db, getCoachSettings } from './store.ts';
import { say } from './voice.ts';

type Break = { started: number; ended: number | null };

export type RunState = {
  id: number;
  started: number;
  ended: number | null;
  title: string;
  steps: Step[];
  effort: number | null;
  restarts: number;
  breaks: Break[];
  track: Track;
  coach: Coach;
  backgroundFixes: number;
  error: string;
};

export type Start = { title: string; steps: Step[]; since: number; count: number | null };

type RunRow = Pick<RunState, 'id' | 'started' | 'ended' | 'title' | 'effort' | 'restarts'> & { steps: string };
type FixRow = Fix & { background: number };

const TASK = 'run-location';
const ABANDONED_MS = 3_600_000;
const QUIET_MS = 3000;
const ACTIVITY_MS = 5000;
const COUNT_FROM = 3;
const updates = new LocationUpdatesHandle(TASK).withProfile(LocationProfile.FITNESS);

let lastFixAt = 0;
let activityAt = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let current = loadActiveRun();
let starting: Start | null = null;
completeOldRuns();

defineLocationTask({
  taskName: TASK,
  onPosition: (position) =>
    record({
      t: position.timestamp,
      lat: position.coordinates.latitude,
      lon: position.coordinates.longitude,
      accuracy: position.horizontalAccuracy,
      speed: usableSpeed(position.speed, position.speedAccuracy),
    }),
  onError: (error) => {
    if (current) current.error = error.message;
  },
});

export function getRun(): RunState | null {
  return current;
}

export function getStart(): Start | null {
  return starting;
}

export function isPaused(run: RunState): boolean {
  return run.breaks.at(-1)?.ended === null;
}

export function movingSeconds(run: RunState, at = Date.now()): number {
  const end = Math.min(at, run.ended ?? at);
  const resting = run.breaks.reduce(
    (sum, pause) => sum + Math.max(0, Math.min(pause.ended ?? end, end) - pause.started),
    0,
  );
  return Math.max(0, end - run.started - resting) / 1000;
}

export async function prepareRun(title = 'Run', steps: Step[] = []): Promise<void> {
  if (current || starting) return;

  const permission = await Location.requestForegroundPermissions();
  if (!permission.granted) throw new Error('Allow location for this app in iPhone Settings.');
  if (permission.accuracy !== LocationAccuracy.FULL) {
    throw new Error('Turn on Precise Location for this app in iPhone Settings.');
  }
  await Location.requestBackgroundPermissions();
  if (current || starting) return;

  starting = { title, steps, since: Date.now(), count: null };
  startActivity({ ...activityState(newState(blankRow(title, steps))), status: 'Finding GPS', runningSince: null });
  try {
    await updates.start();
  } catch (error) {
    starting = null;
    endActivity();
    throw error;
  }
  changed();
}

export function countDown(): void {
  if (!starting || starting.count !== null) return;
  clearInterval(timer);
  timer = setInterval(() => count(starting!.count! - 1), 1000);
  count(COUNT_FROM);
}

function count(left: number) {
  if (left === 0) return startRun();
  starting!.count = left;
  void say(String(left));
  changed();
}

export async function cancelStart(): Promise<void> {
  if (!starting) return;
  clearInterval(timer);
  starting = null;
  endActivity();
  changed();
  await updates.stop();
}

function blankRow(title: string, steps: Step[]): RunRow {
  return { id: 0, started: Date.now(), ended: null, title, steps: JSON.stringify(steps), effort: null, restarts: 0 };
}

function startRun() {
  const { title, steps } = starting!;
  starting = null;
  const row = blankRow(title, steps);
  const { lastInsertRowId } = db.runSync(
    'INSERT INTO run (started, title, steps) VALUES (?, ?, ?)',
    row.started, title, row.steps,
  );
  current = newState({ ...row, id: lastInsertRowId });
  startTimer();
  updateActivity(activityState(current));
  const planned = steps[0] && (steps[0].meters ?? steps[0].seconds ?? steps[0].pace) !== null;
  void say(planned ? `Run started. ${announceStep(steps, 0)}` : 'Run started.');
  changed();
}

export function pauseRun(): void {
  if (!current || isPaused(current)) return;
  const pause = { started: Date.now(), ended: null };
  db.runSync('INSERT INTO pause (run, started) VALUES (?, ?)', current.id, pause.started);
  current.breaks.push(pause);
  rest(current);
  updateActivity(activityState(current));
  void say('Run paused.');
  changed();
}

export function continueRun(): void {
  if (!current || !isPaused(current)) return;
  const pause = current.breaks.at(-1)!;
  pause.ended = Date.now();
  db.runSync('UPDATE pause SET ended = ? WHERE run = ? AND ended IS NULL', pause.ended, current.id);
  updateActivity(activityState(current));
  void say('Run resumed.');
  changed();
}

export async function stopRun(): Promise<number | null> {
  if (!current) return null;
  const run = current;
  clearInterval(timer);
  finish(run, Date.now());
  current = null;
  endActivity();
  changed();
  void say(`Run finished. ${speakSummary(liveMeters(run.track), movingSeconds(run))}`);
  await updates.stop();
  return run.id;
}

export async function resumeIfNeeded(): Promise<void> {
  const started = await updates.hasStarted();
  if (current && !started) await updates.start();
  if (!current && !starting && started) await updates.stop();
  if (current) startTimer();
  else if (!starting) endActivity();
}

export function loadRun(id: number): { run: RunState; fixes: Fix[] } | null {
  const row = db.getFirstSync<RunRow>('SELECT * FROM run WHERE id = ?', id);
  return row && replay(row);
}

export function deleteRun(id: number): void {
  if (current?.id === id) return;
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM fix WHERE run = ?', id);
    db.runSync('DELETE FROM pause WHERE run = ?', id);
    db.runSync('DELETE FROM run WHERE id = ?', id);
  });
  changed();
}

function record(fix: Fix) {
  if (starting && fix.t >= starting.since && addFix(emptyTrack, fix).accepted) countDown();
  if (!current || isPaused(current) || fix.t < current.started) return;
  const resumed = current.breaks.at(-1)?.ended;
  if (resumed && fix.t < resumed) return;
  const background = AppState.currentState !== 'active';
  db.runSync(
    'INSERT INTO fix (run, t, lat, lon, accuracy, speed, background) VALUES (?, ?, ?, ?, ?, ?, ?)',
    current.id, fix.t, fix.lat, fix.lon, fix.accuracy, fix.speed, background ? 1 : 0,
  );
  if (background) current.backgroundFixes++;
  lastFixAt = Date.now();
  const { step } = current.coach;
  speak(advance(current, fix));
  refreshActivity(current, current.coach.step !== step);
}

function advance(run: RunState, fix: Fix): string[] {
  const accepted = run.track.accepted;
  run.track = addFix(run.track, fix);
  if (run.track.accepted === accepted) return [];
  const { coach, cues } = tick(
    run.coach, liveMeters(run.track), movingSeconds(run, fix.t), getCoachSettings(),
  );
  run.coach = coach;
  return cues;
}

function rest(run: RunState) {
  run.track = breakTrack({ ...run.track, meters: liveMeters(run.track) });
  run.coach = forgetPace(run.coach);
}

function speak(cues: string[]) {
  if (cues.length) void say(cues.join(' '));
}

function refreshActivity(run: RunState, now: boolean) {
  if (!now && Date.now() - activityAt < ACTIVITY_MS) return;
  activityAt = Date.now();
  updateActivity(activityState(run));
}

function activityState(run: RunState): ActivityState {
  const seconds = movingSeconds(run);
  const paused = isPaused(run);
  const pace = paused ? null : paceStatus(run.coach, getCoachSettings().tolerance);
  const meters = liveMeters(run.track);
  const left = run.steps.length > 1 && currentStep(run.coach) ? stepLeft(run.coach, meters, seconds) : null;
  return {
    title: run.title,
    status: paused ? 'Paused' : pace === null ? '' : paceLabels[pace],
    offPace: pace === 'fast' || pace === 'slow',
    distance: formatKm(meters),
    pace: formatPace(paused ? null : run.coach.pace),
    elapsed: formatClock(seconds),
    runningSince: paused ? null : Date.now() - seconds * 1000,
    step: left ? stepLabel(run.steps, run.coach.step) : '',
    stepLeft: left ? amount(left) : '',
    stepEnds: paused || left?.seconds == null ? null : Date.now() + left.seconds * 1000,
  };
}

function startTimer() {
  clearInterval(timer);
  timer = setInterval(() => {
    if (!current || isPaused(current) || Date.now() - lastFixAt < QUIET_MS) return;
    const { coach, cues } = tick(
      current.coach, liveMeters(current.track), movingSeconds(current), getCoachSettings(), false,
    );
    const newStep = coach.step !== current.coach.step;
    current.coach = coach;
    speak(cues);
    refreshActivity(current, newStep);
  }, 1000);
}

function finish(run: RunState, ended: number) {
  const pause = run.breaks.at(-1);
  if (pause?.ended === null) pause.ended = Math.max(ended, pause.started);
  run.ended = ended;
  db.withTransactionSync(() => {
    db.runSync('UPDATE pause SET ended = ? WHERE run = ? AND ended IS NULL', ended, run.id);
    db.runSync(
      'UPDATE run SET ended = ?, meters = ?, seconds = ? WHERE id = ?',
      ended, liveMeters(run.track), movingSeconds(run), run.id,
    );
  });
}

function loadActiveRun(): RunState | null {
  const row = db.getFirstSync<RunRow>('SELECT * FROM run WHERE ended IS NULL ORDER BY id DESC LIMIT 1');
  if (!row) return null;
  const { run, fixes } = replay(row);
  const lastSign = Math.max(run.started, fixes.at(-1)?.t ?? 0, run.breaks.at(-1)?.started ?? 0);
  if (Date.now() - lastSign > ABANDONED_MS) {
    finish(run, lastSign);
    return null;
  }
  db.runSync('UPDATE run SET restarts = restarts + 1 WHERE id = ?', row.id);
  run.restarts++;
  return run;
}

function completeOldRuns() {
  const rows = db.getAllSync<RunRow>('SELECT * FROM run WHERE ended IS NOT NULL AND meters IS NULL');
  for (const row of rows) finish(replay(row).run, row.ended!);
}

function replay(row: RunRow): { run: RunState; fixes: Fix[] } {
  const run = newState(row);
  run.breaks = db.getAllSync<Break>('SELECT started, ended FROM pause WHERE run = ? ORDER BY started', row.id);
  const fixes = db.getAllSync<FixRow>(
    'SELECT t, lat, lon, accuracy, speed, background FROM fix WHERE run = ? ORDER BY rowid',
    row.id,
  );
  let passed = 0;
  const passBreaks = (until: number) => {
    for (; passed < run.breaks.length && run.breaks[passed].started < until; passed++) rest(run);
  };
  for (const fix of fixes) {
    passBreaks(fix.t);
    advance(run, fix);
    run.backgroundFixes += fix.background;
  }
  passBreaks(Infinity);
  return { run, fixes };
}

function newState(row: RunRow): RunState {
  const steps = JSON.parse(row.steps) as Step[];
  return {
    ...row, steps, breaks: [], track: emptyTrack, coach: startCoach(steps), backgroundFixes: 0, error: '',
  };
}
