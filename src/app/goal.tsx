import { router } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { addDays, formatDay, toDay, WEEKDAYS } from '../core/days.ts';
import { estimateFitness } from '../core/fitness.ts';
import { formatClock } from '../core/format.ts';
import { checkGoal, guessLongest, needsLongest, weeklyGrowth, type OwnDistances, type PlanGoal } from '../core/plan.ts';
import { defaultGoal, getPast, getTraining, saveGoal, today } from '../device/training.ts';
import { Button, Section, Choice, colors, page, text } from '../ui/theme.tsx';
import {
  kmParts,
  PartsInput,
  readNumber,
  readSeconds,
  timeParts,
  toDraft,
  type Draft,
} from '../ui/TimeInput.tsx';

const distances = [
  { value: 5000, label: '5 km' },
  { value: 10_000, label: '10 km' },
  { value: 21_097, label: 'Half' },
  { value: 42_195, label: 'Marathon' },
];
const dayOptions = WEEKDAYS.map((label, value) => ({ value, label }));
const longestOptions = [3000, 5000, 8000, 10_000, 15_000].map((value) => ({ value, label: `${value / 1000} km` }));
const LONGEST_PLAN_DAYS = 364;
const ownParts = [
  { key: 'easy', unit: 'km easy', decimal: true },
  { key: 'long', unit: 'km long', decimal: true },
];
const ownWeeks = [2, 4, 6, 8].map((value) => ({ value, label: `${value} weeks` }));
const SAFE_GROWTH = 0.1;
const half = (meters: number) => Math.round(meters / 500) * 500;
const kmText = (meters: number) => String(meters / 1000);
const sane = (meters: number) => meters >= 2000 && meters <= 60_000;

export default function GoalScreen() {
  const day = today();
  const [saved] = useState(() => getTraining().goal);
  const [goal, setGoal] = useState<PlanGoal>(() =>
    saved && saved.raceDate > day ? saved : { ...defaultGoal(), best: saved?.best ?? null },
  );
  const [km, setKm] = useState<Draft>({ km: String(goal.meters / 1000) });
  const [target, setTarget] = useState<Draft>(toDraft(goal.targetSeconds, true));
  const [bestKm, setBestKm] = useState<Draft>(goal.best ? { km: String(goal.best.meters / 1000) } : {});
  const [bestTime, setBestTime] = useState<Draft>(toDraft(goal.best?.seconds ?? null, true));

  const past = useMemo(() => getPast(), []);
  const needsBest = useMemo(() => estimateFitness(past, day, null) === null, [past, day]);

  const [ownNow, setOwnNow] = useState<Draft>(
    goal.own ? { easy: kmText(goal.own.easy), long: kmText(goal.own.long) } : {},
  );
  const [ownLater, setOwnLater] = useState<Draft>(
    goal.own ? { easy: kmText(goal.own.easyLater), long: kmText(goal.own.longLater) } : {},
  );

  const update = (change: Partial<PlanGoal>) => setGoal((before) => ({ ...before, ...change }));
  const moveDate = (days: number) => {
    const n = toDay(goal.raceDate) + days - toDay(day);
    update({ raceDate: addDays(day, Math.max(7, Math.min(LONGEST_PLAN_DAYS, n))) });
  };
  const toggleDay = (value: number) => {
    const days = goal.days.includes(value)
      ? goal.days.filter((other) => other !== value)
      : [...goal.days, value].sort((a, b) => a - b);
    if (days.length) update({ days, longDay: days.includes(goal.longDay) ? goal.longDay : days.at(-1)! });
  };
  const changeBest = (nextKm: Draft, nextTime: Draft) => {
    setBestKm(nextKm);
    setBestTime(nextTime);
    const meters = readNumber(nextKm.km) * 1000;
    const seconds = readSeconds(nextTime);
    update({ best: meters && seconds ? { meters, seconds } : null });
  };

  const asksLongest = needsLongest(goal, past);
  const level = goal.longest ?? guessLongest(goal);
  const longest = longestOptions.findLast(({ value }) => value <= level)?.value ?? longestOptions[0].value;

  const startOwn = () => {
    const long = Math.max(3000, half(level));
    const easy = Math.max(2000, half(level * 0.7));
    const own: OwnDistances = {
      from: day, weeks: 4, easy, long, easyLater: half(easy * 1.3), longLater: half(long * 1.3),
    };
    setOwnNow({ easy: kmText(own.easy), long: kmText(own.long) });
    setOwnLater({ easy: kmText(own.easyLater), long: kmText(own.longLater) });
    update({ own });
  };
  const changeOwn = (now: Draft, later: Draft, weeks: number) => {
    setOwnNow(now);
    setOwnLater(later);
    update({
      own: {
        from: day,
        weeks,
        easy: readNumber(now.easy) * 1000,
        long: readNumber(now.long) * 1000,
        easyLater: readNumber(later.easy) * 1000,
        longLater: readNumber(later.long) * 1000,
      },
    });
  };
  const validOwn = ({ own }: PlanGoal) => !own || [own.easy, own.long, own.easyLater, own.longLater].every(sane);
  const growth = goal.own && validOwn(goal) ? weeklyGrowth(goal.own) : 0;

  const validDistance = goal.meters >= 1000 && goal.meters <= 100_000;
  const checked = useDeferredValue(goal);
  const check = useMemo(
    () =>
      checked.meters >= 1000 && checked.meters <= 100_000 && validOwn(checked)
        ? checkGoal(checked, past, day, getTraining().pauses)
        : null,
    [checked, past, day],
  );

  return (
    <ScrollView
      style={page.screen}
      contentContainerStyle={page.content}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
    >
      <Choice
        options={distances}
        selected={(value) => value === goal.meters}
        onSelect={(meters) => {
          setKm({ km: String(meters / 1000) });
          update({ meters });
        }}
      />
      <PartsInput
        label="Distance"
        parts={kmParts}
        draft={km}
        onChange={(draft) => {
          setKm(draft);
          update({ meters: Math.round(readNumber(draft.km) * 1000) });
        }}
      />
      <PartsInput
        label="Target time (optional)"
        parts={timeParts}
        draft={target}
        onChange={(draft) => {
          setTarget(draft);
          update({ targetSeconds: readSeconds(draft) });
        }}
      />

      <View style={{ gap: 8 }}>
        <Text style={text.muted}>Race day</Text>
        <Text style={text.heading}>{formatDay(goal.raceDate, true)}</Text>
        <Choice
          options={[
            { value: -7, label: '−7 days' },
            { value: -1, label: '−1 day' },
            { value: 1, label: '+1 day' },
            { value: 7, label: '+7 days' },
          ]}
          selected={() => false}
          onSelect={moveDate}
        />
      </View>

      <View style={{ gap: 8 }}>
        <Text style={text.muted}>Days you can run</Text>
        <Choice options={dayOptions} selected={(value) => goal.days.includes(value)} onSelect={toggleDay} />
      </View>
      <View style={{ gap: 8 }}>
        <Text style={text.muted}>Day for the long run</Text>
        <Choice
          options={dayOptions.filter(({ value }) => goal.days.includes(value))}
          selected={(value) => value === goal.longDay}
          onSelect={(longDay) => update({ longDay })}
        />
      </View>

      <View style={{ gap: 12 }}>
        <Text style={text.muted}>How long your runs are</Text>
        <Choice
          options={[
            { value: 'app', label: 'App decides' },
            { value: 'own', label: 'I decide' },
          ]}
          selected={(value) => (value === 'own') === !!goal.own}
          onSelect={(value) => {
            if (value === 'app') update({ own: null });
            else if (!goal.own) startOwn();
          }}
        />
        {goal.own && (
          <>
            <PartsInput
              label="Now"
              parts={ownParts}
              draft={ownNow}
              onChange={(draft) => changeOwn(draft, ownLater, goal.own!.weeks)}
            />
            <Choice
              options={ownWeeks}
              selected={(value) => value === goal.own!.weeks}
              onSelect={(weeks) => changeOwn(ownNow, ownLater, weeks)}
            />
            <PartsInput
              label={`In ${goal.own.weeks} weeks`}
              parts={ownParts}
              draft={ownLater}
              onChange={(draft) => changeOwn(ownNow, draft, goal.own!.weeks)}
            />
            <Text style={text.muted}>After that your runs keep growing slowly. Every fourth week is lighter.</Text>
            {growth > SAFE_GROWTH + 0.001 && (
              <Text style={[text.body, { color: colors.bad }]}>
                This grows about {Math.round(growth * 100)}% a week. More than 10% raises the risk of injury, so stop if
                something hurts.
              </Text>
            )}
          </>
        )}
      </View>

      {asksLongest && !goal.own && (
        <View style={{ gap: 8 }}>
          <Text style={text.muted}>The longest run you can do now</Text>
          <Choice
            options={longestOptions}
            selected={(value) => value === longest}
            onSelect={(value) => update({ longest: value })}
          />
        </View>
      )}

      {needsBest && (
        <Section>
          <Text style={text.heading}>A recent run at full effort</Text>
          <Text style={text.muted}>Optional, but it makes the paces fit you.</Text>
          <PartsInput
            label="Distance"
            parts={kmParts}
            draft={bestKm}
            onChange={(draft) => changeBest(draft, bestTime)}
          />
          <PartsInput
            label="Time"
            parts={timeParts}
            draft={bestTime}
            onChange={(draft) => changeBest(bestKm, draft)}
          />
        </Section>
      )}

      <Section>
        {check ? (
          <>
            <Text style={[text.body, { color: check.ok ? colors.good : colors.bad }]}>{check.message}</Text>
            {check.predicted && (
              <Text style={text.muted}>
                Your runs point to {formatClock(check.predicted[0])} to {formatClock(check.predicted[1])} today.
              </Text>
            )}
            {check.saferDate && (
              <Button
                label={`Use ${formatDay(check.saferDate, true)}`}
                quiet
                onPress={() => update({ raceDate: check.saferDate! })}
              />
            )}
          </>
        ) : (
          <Text style={text.body}>
            {validDistance ? 'Enter your own runs between 2 and 60 km.' : 'Enter a distance between 1 and 100 km.'}
          </Text>
        )}
      </Section>
      <Button
        label={check && !check.ok ? 'Save anyway' : 'Save plan'}
        disabled={!validDistance || !validOwn(goal)}
        onPress={() => {
          saveGoal(goal);
          router.back();
        }}
      />
    </ScrollView>
  );
}
