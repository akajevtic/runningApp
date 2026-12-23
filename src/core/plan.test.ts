import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, fromDay, mondayOf, toDay, weekday } from './days.ts';
import { estimateFitness, raceSeconds, trainingPaces, vdot, type Past } from './fitness.ts';
import { buildPlan, checkGoal, keepPast, longestRecent, type PlanGoal, type Workout } from './plan.ts';

const today = '2026-12-23';

const goal = (extra: Partial<PlanGoal> = {}): PlanGoal => ({
  meters: 10_000,
  targetSeconds: null,
  raceDate: addDays(today, 81),
  startDate: today,
  days: [1, 3, 6],
  longDay: 6,
  best: null,
  ...extra,
});

const habit = (weeks: number, perWeek: number, meters: number, pace = 360, effort: number | null = null): Past[] =>
  Array.from({ length: weeks * perWeek }, (_, i) => ({
    day: addDays(today, -1 - Math.floor((i * 7) / perWeek)),
    meters,
    seconds: (meters / 1000) * pace,
    effort,
  }));

const training = (plan: Workout[]) => plan.filter((w) => w.kind !== 'race');
const weekTotals = (plan: Workout[]) => {
  const totals = new Map<number, number>();
  for (const w of training(plan)) {
    const key = mondayOf(toDay(w.date));
    totals.set(key, (totals.get(key) ?? 0) + w.meters);
  }
  return [...totals.values()];
};

test('calendar helpers', () => {
  assert.equal(weekday(toDay('2026-12-23')), 2);
  assert.equal(fromDay(mondayOf(toDay('2027-01-03'))), '2026-12-28');
});

test('fitness matches the published running tables', () => {
  assert.ok(Math.abs(vdot(5000, 20 * 60) - 49.8) < 0.3);
  assert.ok(Math.abs(vdot(10_000, 50 * 60) - 40) < 0.5);
  assert.ok(Math.abs(raceSeconds(50, 42_195) - (3 * 3600 + 10 * 60 + 49)) < 60);
  const paces = trainingPaces(50);
  assert.ok(paces.easy > paces.tempo && paces.tempo > paces.interval);
  assert.ok(Math.abs(paces.tempo - 255) < 4, `${paces.tempo}`);
});

test('walks, GPS errors and old runs do not set fitness', () => {
  const junk: Past[] = [
    { day: today, meters: 4000, seconds: 4000 * 0.75, effort: null },
    { day: today, meters: 9000, seconds: 900, effort: null },
    { day: addDays(today, -200), meters: 10_000, seconds: 2400, effort: null },
  ];
  assert.equal(estimateFitness(junk, today, null), null);
  assert.ok(estimateFitness(junk, today, { meters: 5000, seconds: 1500 })! > 35);
});

test('no training run is over 10% longer than the last 30 days, for many runners', () => {
  for (const meters of [5000, 10_000, 21_097, 42_195]) {
    for (const past of [[], habit(4, 2, 4000), habit(6, 3, 8000), habit(8, 5, 12_000)]) {
      for (const days of [[2], [1, 5], [1, 3, 6], [0, 1, 3, 5, 6], [0, 1, 2, 3, 4, 5, 6]]) {
        for (const span of [20, 81, 180, 330]) {
          const plan = buildPlan(goal({ meters, days, raceDate: addDays(today, span) }), past, today);
          const load = past.map((run) => ({ n: toDay(run.day), meters: run.meters }));
          for (const w of training(plan)) {
            const cap = Math.max(3000, longestRecent(load, toDay(w.date)) * 1.1);
            assert.ok(w.meters <= cap + 0.01, `${meters} ${days} ${w.date} ${w.kind} ${w.meters} > ${cap}`);
            assert.ok(w.meters >= 2000 && Number.isFinite(w.pace));
            load.push({ n: toDay(w.date), meters: w.meters });
          }
        }
      }
    }
  }
});

test('runs land on chosen days and end with the race', () => {
  const plan = buildPlan(goal(), habit(6, 3, 6000), today);
  for (const w of training(plan)) assert.ok([1, 3, 6].includes(weekday(toDay(w.date))));
  assert.equal(new Set(plan.map((w) => w.date)).size, plan.length);
  assert.equal(plan.at(-1)!.kind, 'race');
  assert.equal(plan.at(-1)!.date, goal().raceDate);
  assert.ok(plan.every((w) => w.date >= today));
});

test('mostly easy, with one harder run a week, never next to the long run', () => {
  const plan = buildPlan(goal({ days: [0, 1, 3, 5, 6] }), habit(8, 5, 9000), today);
  const weeks = Map.groupBy(training(plan), (w) => mondayOf(toDay(w.date)));
  let hardWeeks = 0;
  for (const week of weeks.values()) {
    const hard = week.filter((w) => w.kind === 'tempo' || w.kind === 'intervals');
    assert.ok(hard.length <= 1);
    hardWeeks += hard.length;
    const long = week.find((w) => w.kind === 'long');
    if (hard[0] && long) assert.ok(Math.abs(toDay(hard[0].date) - toDay(long.date)) >= 2);
  }
  assert.ok(hardWeeks >= 8);
});

test('every fourth week is lighter and the race week lightest', () => {
  const totals = weekTotals(buildPlan(goal({ raceDate: addDays(today, 95) }), habit(8, 3, 9000), today));
  assert.ok(totals[3] < totals[2]);
  assert.ok(totals[7] < totals[6]);
  assert.ok(totals.at(-1)! < totals.at(-3)! * 0.6);
});

test('the same data gives the same plan', () => {
  const past = habit(6, 3, 7000);
  assert.deepEqual(buildPlan(goal(), past, today), buildPlan(goal(), past, today));
});

test('missed training lowers the next weeks instead of doubling them', () => {
  const later = addDays(today, 26);
  const steady = habit(6, 3, 8000);
  const kept = [...steady, ...[2, 4, 7, 9, 11, 14, 16, 18, 21].map((d) => ({ ...steady[0], day: addDays(today, d) }))];
  const missed = weekTotals(buildPlan(goal(), steady, later));
  const trained = weekTotals(buildPlan(goal(), kept, later));
  assert.ok(missed[1] < trained[1], `${missed[1]} ${trained[1]}`);
});

test('a break stops the plan and the return is gradual without hard runs', () => {
  const past = habit(8, 3, 9000);
  assert.deepEqual(buildPlan(goal(), past, today, [{ from: today, to: null }]), []);
  const back = addDays(today, 10);
  const returned = buildPlan(goal(), past, back, [{ from: today, to: back }]);
  const usual = buildPlan(goal(), past, back);
  assert.ok(weekTotals(returned)[1] < weekTotals(usual)[1]);
  const firstTwoWeeks = returned.filter((w) => toDay(w.date) < mondayOf(toDay(back)) + 14);
  assert.ok(firstTwoWeeks.every((w) => w.kind === 'easy' || w.kind === 'long'));
});

test('hard feeling runs ease the coming week', () => {
  const monday = '2026-12-28';
  const build = (effort: number) =>
    buildPlan(goal({ startDate: monday }), habit(6, 3, 9000, 360, effort).map((r) => ({ ...r, day: addDays(r.day, 5) })), monday);
  assert.ok(weekTotals(build(9))[0] < weekTotals(build(4))[0]);
  assert.ok(build(9)[0].pace > build(4)[0].pace);
});

test('unrealistic goals are named with a better option', () => {
  const past = habit(8, 3, 8000);
  const wild = checkGoal(goal({ targetSeconds: 32 * 60 }), past, today);
  assert.equal(wild.ok, false);
  assert.match(wild.message, /realistic target is about \d/);

  const soon = checkGoal(goal({ meters: 42_195, raceDate: addDays(today, 28) }), past, today);
  assert.equal(soon.ok, false);
  assert.ok(soon.saferDate! > addDays(today, 28));
  assert.equal(checkGoal(goal({ meters: 42_195, raceDate: soon.saferDate! }), past, today).ok, true);

  assert.equal(checkGoal(goal(), past, today).ok, true);
  assert.equal(checkGoal(goal({ meters: 5000 }), [], today).fitness, null);
});

test('a run already done today is not planned again', () => {
  const tuesday = '2026-12-29';
  const past = [...habit(4, 3, 6000), { day: tuesday, meters: 6000, seconds: 2160, effort: null }];
  assert.ok(buildPlan(goal(), past, tuesday).every((w) => w.date > tuesday));
});

test('a complete beginner reaches 5 km and 10 km', () => {
  const five = goal({ meters: 5000, raceDate: addDays(today, 60) });
  assert.equal(checkGoal(five, [], today).ok, true);
  const long = training(buildPlan(five, [], today)).filter((w) => w.kind === 'long');
  assert.ok(long.at(-1)!.meters > long[0].meters);
  assert.equal(checkGoal(goal({ raceDate: addDays(today, 200) }), [], today).ok, true);
});

test('the last six days before any race are short and easy', () => {
  for (let span = 40; span < 47; span++) {
    const raceDate = addDays(today, span);
    const plan = training(buildPlan(goal({ raceDate, days: [0, 1, 3, 5, 6] }), habit(8, 5, 9000), today));
    const close = plan.filter((w) => toDay(raceDate) - toDay(w.date) <= 6);
    assert.ok(close.length > 0);
    assert.ok(close.every((w) => w.kind === 'easy' && w.meters <= 5000));
  }
});

test('past workouts stay visible while the future is replanned', () => {
  const first = buildPlan(goal(), habit(4, 3, 6000), today);
  const later = first[3].date;
  const past = habit(4, 3, 6000);
  const fresh = buildPlan(goal(), past, later);
  const merged = keepPast(first, fresh, past, later);
  assert.deepEqual(merged.slice(0, 3), first.slice(0, 3));
  assert.equal(new Set(merged.map((w) => w.date)).size, merged.length);
  const ran = [...past, { day: later, meters: 5000, seconds: 1800, effort: null }];
  assert.deepEqual(keepPast(first, buildPlan(goal(), ran, later), ran, later)[3], first[3]);
});

test('a runner with a best 5 km time gets real distances and varied runs', () => {
  const faster = goal({ meters: 5000, targetSeconds: 26 * 60 + 30, best: { meters: 5000, seconds: 28 * 60 } });
  const plan = training(buildPlan(faster, [], today));
  const weeks = [...Map.groupBy(plan, (w) => mondayOf(toDay(w.date))).values()];
  const full = weeks.slice(1, -1);
  assert.ok(plan.filter((w) => w.kind === 'long')[0].meters >= 5000);
  for (const week of full) {
    assert.ok(week.every((w) => w.meters >= 3000), JSON.stringify(week.map((w) => w.meters)));
    assert.equal(week.filter((w) => w.kind === 'tempo' || w.kind === 'intervals').length, 1);
  }
  assert.ok(new Set(plan.map((w) => w.kind)).size >= 5);
  const shapes = full.map((week) => week.map((w) => `${w.kind}${w.steps.length}`).join());
  assert.ok(shapes.every((shape, i) => i === 0 || shape !== shapes[i - 1]));
  const longs = full.map((week) => week.find((w) => w.kind === 'long')!.meters);
  assert.ok(longs.at(-1)! > longs[0] * 1.4);
});

test('the longest run you name sets the start, growing at most 10% at a time', () => {
  for (const longest of [3000, 5000, 8000, 15_000]) {
    for (const days of [[2, 6], [1, 3, 6], [0, 2, 4, 6]]) {
      const plan = training(buildPlan(goal({ meters: 5000, targetSeconds: 1500, longest, days }), [], today));
      const load = [{ n: toDay(today) - 1, meters: longest }];
      for (const w of plan) {
        const cap = Math.max(longest, longestRecent(load, toDay(w.date))) * 1.1;
        assert.ok(w.meters <= cap + 0.01, `${w.date} ${w.meters} > ${cap}`);
        const fast = w.steps.filter((step) => step.kind === 'work').reduce((sum, step) => sum + (step.meters ?? 0), 0);
        assert.ok(fast <= 5000, `${w.kind} ${fast}`);
        load.push({ n: toDay(w.date), meters: w.meters });
      }
    }
  }
});

test('the plan does not shrink or slow down after the first easy run', () => {
  const mine = goal({ meters: 5000, targetSeconds: 1500, startDate: today });
  const later = addDays(today, 5);
  const before = training(buildPlan(mine, [], today)).filter((w) => w.date > later);
  const past = [{ day: addDays(today, 1), meters: 4000, seconds: 4 * 420, effort: 3 }];
  const after = training(buildPlan(mine, past, later)).filter((w) => w.date > later);
  assert.equal(after.find((w) => w.kind !== 'easy')!.pace, before.find((w) => w.kind !== 'easy')!.pace);
  assert.ok(weekTotals(after)[0] >= weekTotals(before)[0] * 0.9);
  assert.equal(estimateFitness(past, later, null), null);
});
