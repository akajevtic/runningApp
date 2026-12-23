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

test('on target the voice only reports kilometers', () => {
  const { texts } = simulate([steady({ meters: 3000, pace: 330 })], [{ seconds: 1000, pace: 330 }]);
  assert.deepEqual(texts, [
    '1 kilometer done. Last kilometer 5 minutes 30 seconds. 2 kilometers to go.',
    '2 kilometers done. Last kilometer 5 minutes 30 seconds. 1 kilometer to go.',
    'Goal reached. 3 kilometers in 16 minutes 31 seconds.',
  ]);
});

test('the voice corrects a slow and a fast runner, then confirms', () => {
  const slow = simulate([steady({ pace: 330 })], [{ seconds: 120, pace: 345 }, { seconds: 90, pace: 330 }]);
  assert.equal(slow.texts[0], 'Speed up. You are 15 seconds per kilometer too slow.');
  assert.equal(slow.texts.at(-1), 'Good pace.');
  const fast = simulate([steady({ pace: 330 })], [{ seconds: 60, pace: 300 }]);
  assert.equal(fast.texts[0], 'Ease off. You are 30 seconds per kilometer too fast.');
});

test('corrections respect the chosen interval', () => {
  const settings = { ...defaultCoachSettings, everySeconds: 60, splits: false };
  const { cues } = simulate([steady({ pace: 330 })], [{ seconds: 300, pace: 370 }], settings);
  assert.ok(cues.length >= 4);
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].t - cues[i - 1].t >= 60);
});

test('easy runs only warn about going too fast', () => {
  const step = steady({ pace: 360, ceiling: true });
  assert.deepEqual(simulate([step], [{ seconds: 200, pace: 420 }]).texts, []);
  assert.match(simulate([step], [{ seconds: 60, pace: 320 }]).texts[0], /^Ease off/);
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
    { ...defaultCoachSettings, splits: false },
  );
  assert.deepEqual(texts.slice(0, 3), [
    'Run 800 meters at 4 minutes 50 seconds per kilometer.',
    'Recover for 1 minute 30 seconds.',
    'Cool down. 500 meters, easy.',
  ]);
  assert.match(texts[3], /^Goal reached\./);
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
  assert.deepEqual(cues, ['Run 800 meters at 4 minutes 50 seconds per kilometer.']);
  assert.equal(coach.pace, null);
});
