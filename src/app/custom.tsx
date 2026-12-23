import { useState } from 'react';
import { ScrollView, Text } from 'react-native';

import { goalSteps, solveGoal, type Goal, type GoalField } from '../core/goal.ts';
import { Button, page, text } from '../ui/theme.tsx';
import {
  kmParts,
  PartsInput,
  paceParts,
  readNumber,
  readSeconds,
  timeParts,
  toDraft,
  type Draft,
} from '../ui/TimeInput.tsx';
import { begin } from '../ui/workout.tsx';

const fields: { field: GoalField; label: string; parts: typeof kmParts }[] = [
  { field: 'meters', label: 'Distance', parts: kmParts },
  { field: 'pace', label: 'Pace per km', parts: paceParts },
  { field: 'seconds', label: 'Time', parts: timeParts },
];

const read = (field: GoalField, draft: Draft) =>
  field === 'meters' ? readNumber(draft.km) * 1000 || null : readSeconds(draft);

const show = (field: GoalField, value: number | null): Draft => {
  if (field === 'meters') return value === null ? {} : { km: (value / 1000).toFixed(2) };
  return toDraft(value, field === 'seconds');
};

export default function CustomRun() {
  const [drafts, setDrafts] = useState<Record<GoalField, Draft>>({ meters: {}, pace: {}, seconds: {} });
  const [edited, setEdited] = useState<GoalField[]>([]);
  const [busy, setBusy] = useState(false);

  const values: Goal = {
    meters: read('meters', drafts.meters),
    pace: read('pace', drafts.pace),
    seconds: read('seconds', drafts.seconds),
  };
  const goal = solveGoal(values, edited);
  const unrealistic = goal.pace !== null && (goal.pace < 150 || goal.pace > 1200);

  function change(field: GoalField, draft: Draft) {
    setDrafts({ ...drafts, [field]: draft });
    const others = edited.filter((other) => other !== field);
    setEdited(read(field, draft) === null ? others : [field, ...others].slice(0, 2));
  }

  async function start() {
    setBusy(true);
    await begin('Custom run', goalSteps(goal, edited));
    setBusy(false);
  }

  return (
    <ScrollView
      style={page.screen}
      contentContainerStyle={page.content}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
    >
      <Text style={text.muted}>
        Fill in one or two. The third is calculated. Leave everything empty to run free.
      </Text>
      {fields.map(({ field, label, parts }) => {
        const mine = edited.includes(field) || goal[field] === null;
        return (
          <PartsInput
            key={field}
            label={label}
            parts={parts}
            computed={!mine}
            draft={mine ? drafts[field] : show(field, goal[field])}
            onChange={(draft) => change(field, draft)}
          />
        );
      })}
      {unrealistic && (
        <Text accessibilityRole="alert" style={text.body}>
          Check the numbers. This pace is outside what the app can coach.
        </Text>
      )}
      <Button
        label={edited.length ? 'Start' : 'Start a free run'}
        disabled={busy || unrealistic}
        onPress={start}
      />
    </ScrollView>
  );
}
