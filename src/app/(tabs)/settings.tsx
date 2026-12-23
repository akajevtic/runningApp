import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import type { CoachSettings } from '../../core/coach.ts';
import { importFile } from '../../device/importer.ts';
import { getCoachSettings, saveCoachSettings } from '../../device/store.ts';
import { say } from '../../device/voice.ts';
import { Button, Section, Choice, colors, page, text } from '../../ui/theme.tsx';
import { useStore } from '../../ui/useStore.ts';

const tolerances = [5, 10, 15, 20].map((value) => ({ value, label: `${value} sec` }));
const intervals = [
  { value: 30, label: '30 sec' },
  { value: 60, label: '1 min' },
  { value: 120, label: '2 min' },
  { value: 300, label: '5 min' },
];
const summaries = [
  { value: 1, label: '1 km' },
  { value: 2, label: '2 km' },
  { value: 5, label: '5 km' },
  { value: 0, label: 'Never' },
];

export default function Settings() {
  useStore();
  const settings = getCoachSettings();
  const update = (change: Partial<CoachSettings>) => saveCoachSettings({ ...settings, ...change });

  return (
    <ScrollView
      style={page.screen}
      contentContainerStyle={page.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <Text style={text.title}>Settings</Text>
      <Section>
        <Text style={text.heading}>Voice</Text>
        <Toggle label="Pace advice" value={settings.paceCues} onChange={(paceCues) => update({ paceCues })} />
        <Text style={text.muted}>Speak when pace is off by more than</Text>
        <Choice
          options={tolerances}
          selected={(value) => value === settings.tolerance}
          onSelect={(tolerance) => update({ tolerance })}
        />
        <Text style={text.muted}>Repeat advice at most every</Text>
        <Choice
          options={intervals}
          selected={(value) => value === settings.everySeconds}
          onSelect={(everySeconds) => update({ everySeconds })}
        />
        <Text style={text.muted}>Time and average pace every</Text>
        <Choice
          options={summaries}
          selected={(value) => value === settings.summaryKm}
          onSelect={(summaryKm) => update({ summaryKm })}
        />
        <Button
          label="Test voice"
          quiet
          onPress={() => void say('Too slow. Go 15 seconds per kilometer faster.')}
        />
      </Section>
      <ImportCard />
    </ScrollView>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Text style={text.body}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        onValueChange={onChange}
        trackColor={{ true: colors.good }}
        value={value}
      />
    </View>
  );
}

function ImportCard() {
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState('');

  async function run() {
    setMessage('');
    setProgress(0);
    try {
      const result = await importFile(setProgress);
      if (result) setMessage(`Found ${result.found} runs, ${result.added} new.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setProgress(null);
    }
  }

  return (
    <Section>
      <Text style={text.heading}>Import past runs</Text>
      <Text style={text.muted}>
        Apple Health: open Health, tap your picture, then Export All Health Data, and save it to Files. If the
        import is slow, tap the zip in Files first and choose export.xml.
      </Text>
      <Text style={text.muted}>Strava: choose the zip from your account archive, or activities.csv.</Text>
      <Text style={text.muted}>The same run from two places counts once. Everything stays on this phone.</Text>
      <Button
        label={progress === null ? 'Choose file' : `Reading ${Math.round(progress * 100)}%`}
        disabled={progress !== null}
        onPress={run}
      />
      {message !== '' && (
        <Text accessibilityLiveRegion="polite" style={text.body}>
          {message}
        </Text>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
