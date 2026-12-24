import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defaultCoachSettings, startCoach, tick, type Coach } from './coach.ts';
import { averagePace, formatClock, formatPace, speakDuration, speakPace } from './format.ts';
import { goalSteps, solveGoal, type Goal, type GoalField, type Step } from './goal.ts';

const blank: Goal = { meters: null, pace: null, seconds: null };

test('any two goal fields give the third', () => {
  assert.equal(solveGoal({ ...blank, meters: 8000, pace: 330 }, ['meters', 'pace']).seconds, 44 * 60);
  assert.equal(solveGoal({ ...blank, meters: 10000, seconds: 3000 }, ['seconds', 'meters']).pace, 300);
  const km = solveGoal({ ...blank, seconds: 2400, pace: 360 }, ['pace', 'seconds']).meters!;
  assert.equal(Math.round(km), 6667);
});

test('the latest two edits win over the older one', () => {
  const goal = solveGoal({ meters: 8000, pace: 300, seconds: 2640 }, ['pace', 'meters', 'seconds']);
  assert.equal(goal.seconds, 2400);
});

test('single fields and empty goals stay as they are', () => {
  assert.deepEqual(solveGoal({ ...blank, meters: 5000 }, ['meters']), { ...blank, meters: 5000 });
  assert.deepEqual(solveGoal(blank, []), blank);
  assert.deepEqual(solveGoal({ ...blank, meters: 0, pace: 300 }, ['meters', 'pace']), { ...blank, pace: 300 });
});

test('a run ends by the field the runner chose', () => {
  const ends = (values: Goal, edited: GoalField[]) => {
    const [step] = goalSteps(solveGoal(values, edited), edited);
    return [step.meters, step.seconds];
  };
  assert.deepEqual(ends({ ...blank, meters: 8000, pace: 330 }, ['pace', 'meters']), [8000, null]);
  assert.deepEqual(ends({ ...blank, seconds: 2400, pace: 360 }, ['pace', 'seconds']), [null, 2400]);
  assert.deepEqual(ends({ ...blank, pace: 360 }, ['pace']), [null, null]);
});

function simulate(steps: Step[], legs: { seconds: number; pace: number }[], settings = defaultCoachSettings) {
  let coach: Coach = startCoach(steps);
  let meters = 0;
  let t = 0;
  const cues: { t: number; text: string }[] = [];
  for (const leg of legs) {
    for (let i = 0; i < leg.seconds; i++) {
      t++;
      meters += 1000 / leg.pace;
      const result = tick(coach, meters, t, settings);
      coach = result.coach;
      cues.push(...result.cues.map((text) => ({ t, text })));
    }
  }
  return { coach, cues, texts: cues.map((cue) => cue.text) };
}

const steady = (extra: Partial<Step>): Step => ({
  kind: 'run', meters: null, seconds: null, pace: null, ceiling: false, ...extra,
});

test('on target the voice only gives a summary every 5 km', () => {
  const { texts } = simulate([steady({ meters: 12_000, pace: 330 })], [{ seconds: 3970, pace: 330 }]);
  const average = 'Average 5 minutes 30 seconds per kilometer.';
  assert.deepEqual(texts, [
    `5 kilometers in 27 minutes 30 seconds. ${average} 7 kilometers to go.`,
    `10 kilometers in 55 minutes. ${average} 2 kilometers to go.`,
    `Goal reached. 12 kilometers in 1 hour 6 minutes. ${average}`,
  ]);
});

test('the summary distance can be changed or turned off', () => {
  const said = (summaryKm: number) =>
    simulate([], [{ seconds: 1400, pace: 330 }], { ...defaultCoachSettings, summaryKm }).texts.length;
  assert.equal(said(1), 4);
  assert.equal(said(2), 2);
  assert.equal(said(0), 0);
});

test('by itself the summary comes every km under 10 km and every 5 km on longer runs', () => {
  const kms = (steps: Step[], km: number) =>
    simulate(steps, [{ seconds: km * 330 + 5, pace: 330 }]).texts
      .map((text) => /^(\d+) kilometers? in/.exec(text)?.[1])
      .filter(Boolean)
      .map(Number);
  assert.deepEqual(kms([steady({ meters: 4000 })], 3), [1, 2, 3]);
  assert.deepEqual(kms([steady({ meters: 12_000 })], 11), [5, 10]);
  assert.deepEqual(kms([steady({ seconds: 3600, pace: 330 })], 6), [5]);
  assert.deepEqual(kms([steady({ seconds: 1800 })], 3), [1, 2, 3]);
  assert.deepEqual(kms([], 16), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15]);
});

test('a goal on a summary kilometer is announced once', () => {
  const { texts } = simulate([steady({ meters: 5000 })], [{ seconds: 1700, pace: 330 }]);
  assert.equal(texts.filter((text) => text.includes('5 kilometers')).length, 1);
  assert.match(texts.at(-1)!, /^Goal reached\. 5 kilometers/);
});

test('a short change of pace is not mentioned', () => {
  const legs = [{ seconds: 120, pace: 330 }, { seconds: 15, pace: 380 }, { seconds: 120, pace: 330 }];
  assert.deepEqual(simulate([steady({ pace: 330 })], legs).texts, []);
});

test('the voice corrects a slow and a fast runner, then confirms', () => {
  const slow = simulate([steady({ pace: 330 })], [{ seconds: 120, pace: 345 }, { seconds: 90, pace: 330 }]);
  assert.equal(slow.texts[0], 'Too slow. Go 15 seconds per kilometer faster.');
  assert.equal(slow.texts.at(-1), 'On pace.');
  const fast = simulate([steady({ pace: 330 })], [{ seconds: 100, pace: 300 }]);
  assert.equal(fast.texts[0], 'Too fast. Go 30 seconds per kilometer slower.');
});

test('corrections respect the chosen interval', () => {
  const settings = { ...defaultCoachSettings, everySeconds: 60, summaryKm: 0 };
  const { cues } = simulate([steady({ pace: 330 })], [{ seconds: 300, pace: 370 }], settings);
  assert.ok(cues.length >= 4);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].t - cues[i - 1].t >= 60);
});

test('easy runs only warn about going too fast', () => {
  const step = steady({ pace: 360, ceiling: true });
  assert.deepEqual(simulate([step], [{ seconds: 200, pace: 420 }]).texts, []);
  assert.match(simulate([step], [{ seconds: 100, pace: 320 }]).texts[0], /^Too fast/);
});

test('a near stop is not told to speed up', () => {
  assert.deepEqual(simulate([steady({ pace: 330 })], [{ seconds: 200, pace: 1000 }]).texts, []);
});

test('intervals are announced in order', () => {
  const steps: Step[] = [
    steady({ kind: 'warmup', meters: 1000 }),
    steady({ kind: 'work', meters: 800, pace: 290 }),
    steady({ kind: 'recover', seconds: 90 }),
    steady({ kind: 'cooldown', meters: 500 }),
  ];
  const { texts, coach } = simulate(
    steps,
    [{ seconds: 360, pace: 360 }, { seconds: 232, pace: 290 }, { seconds: 92, pace: 500 }, { seconds: 200, pace: 360 }],
    { ...defaultCoachSettings, summaryKm: 0 },
  );
  assert.deepEqual(texts.slice(0, 5), [
    'Run 800 meters at 4 minutes 50 seconds per kilometer.',
    '100 meters left.',
    'Recover for 1 minute 30 seconds.',
    '10 seconds.',
    'Cool down. 500 meters, easy.',
  ]);
  assert.match(texts[5], /^Goal reached\./);
  assert.equal(coach.done, true);
});

test('pace is forgotten after GPS silence', () => {
  let coach = startCoach([steady({ pace: 300 })]);
  for (let t = 1; t <= 60; t++) coach = tick(coach, t * 3, t, defaultCoachSettings).coach;
  assert.ok(coach.pace);
  assert.equal(tick(coach, 200, 120, defaultCoachSettings).coach.pace, null);
});

test('formats times and paces', () => {
  assert.equal(formatClock(3725), '1:02:05');
  assert.equal(formatPace(359.7), '6:00');
  assert.equal(formatPace(averagePace(5, 60)), '--:--');
  assert.equal(speakDuration(3600), '1 hour');
  assert.equal(speakPace(300), '5 minutes per kilometer');
});

test('standing still ends a timed step but gives no pace advice', () => {
  const steps = [steady({ kind: 'recover', seconds: 90 }), steady({ kind: 'work', meters: 800, pace: 290 })];
  let coach = startCoach(steps);
  const cues: string[] = [];
  for (let t = 1; t <= 200; t++) {
    const result = tick(coach, 0, t, defaultCoachSettings, false);
    coach = result.coach;
    cues.push(...result.cues);
  }
  assert.deepEqual(cues, ['10 seconds.', 'Run 800 meters at 4 minutes 50 seconds per kilometer.']);
  assert.equal(coach.pace, null);
});

test('4 x 400 m is counted, timed and warned before each change', () => {
  const steps: Step[] = [steady({ kind: 'warmup', meters: 1000 })];
  for (let i = 0; i < 4; i++) {
    if (i) steps.push(steady({ kind: 'recover', seconds: 75 }));
    steps.push(steady({ kind: 'work', meters: 400, pace: 300 }));
  }
  steps.push(steady({ kind: 'cooldown', meters: 1000 }));
  const legs = [{ seconds: 400, pace: 400 }];
  for (let i = 0; i < 4; i++) {
    if (i) legs.push({ seconds: 75, pace: 500 });
    legs.push({ seconds: 120, pace: 300 });
  }
  legs.push({ seconds: 420, pace: 400 });
  const { texts, coach } = simulate(steps, legs, { ...defaultCoachSettings, summaryKm: 0 });
  const rep = (n: number) => `Fast ${n} of 4. Run 400 meters at 5 minutes per kilometer.`;
  const rest = ['100 meters left.', 'Recover for 1 minute 15 seconds.', '10 seconds.'];
  assert.deepEqual(texts.slice(0, -1), [
    rep(1), ...rest, rep(2), ...rest, rep(3), ...rest, rep(4), '100 meters left.', 'Cool down. 1 kilometer, easy.',
  ]);
  assert.match(texts.at(-1)!, /^Goal reached/);
  const fast = coach.laps.filter((lap) => steps[lap.step].kind === 'work');
  assert.equal(fast.length, 4);
  for (const lap of fast) {
    assert.ok(Math.abs(lap.meters - 400) < 6, `${lap.meters}`);
    assert.ok(Math.abs(lap.seconds - 120) <= 3, `${lap.seconds}`);
  }
});

test('the pace in a fast part does not mix in the rest before it', () => {
  const steps = [steady({ kind: 'recover', seconds: 60 }), steady({ kind: 'work', meters: 400, pace: 300 })];
  const right = simulate(steps, [{ seconds: 60, pace: 600 }, { seconds: 85, pace: 300 }]);
  assert.ok(Math.abs(right.coach.pace! - 300) < 1);
  const slow = simulate(steps, [{ seconds: 60, pace: 600 }, { seconds: 60, pace: 340 }]);
  assert.equal(slow.texts.at(-1), 'Too slow. Go 40 seconds per kilometer faster.');
});
