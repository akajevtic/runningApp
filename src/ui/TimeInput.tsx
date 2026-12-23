import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, text } from './theme.tsx';

export type Part = { key: string; unit: string; decimal?: boolean };

export const timeParts: Part[] = [
  { key: 'h', unit: 'h' },
  { key: 'm', unit: 'min' },
  { key: 's', unit: 'sec' },
];
export const paceParts: Part[] = timeParts.slice(1);
export const kmParts: Part[] = [{ key: 'km', unit: 'km', decimal: true }];

export type Draft = Record<string, string>;

export const readNumber = (value: string | undefined) => Number((value ?? '').replace(',', '.')) || 0;

export function readSeconds(draft: Draft): number | null {
  const total = readNumber(draft.h) * 3600 + readNumber(draft.m) * 60 + readNumber(draft.s);
  return total > 0 ? total : null;
}

export function toDraft(seconds: number | null, hours: boolean): Draft {
  if (seconds === null) return {};
  const s = Math.round(seconds);
  const two = (n: number) => String(n).padStart(2, '0');
  if (!hours) return { m: String(Math.floor(s / 60)), s: two(s % 60) };
  return { h: String(Math.floor(s / 3600)), m: two(Math.floor((s % 3600) / 60)), s: two(s % 60) };
}

export function PartsInput({
  label,
  parts,
  draft,
  computed = false,
  onChange,
}: {
  label: string;
  parts: Part[];
  draft: Draft;
  computed?: boolean;
  onChange: (draft: Draft) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={text.muted}>
        {label}
        {computed ? ' (calculated)' : ''}
      </Text>
      <View style={styles.row}>
        {parts.map((part) => (
          <View key={part.key} style={styles.part}>
            <TextInput
              accessibilityLabel={`${label}, ${part.unit}`}
              keyboardType={part.decimal ? 'decimal-pad' : 'number-pad'}
              maxLength={part.decimal ? 6 : 2}
              onChangeText={(value) => onChange({ ...draft, [part.key]: value.replace(/[^\d.,]/g, '') })}
              placeholder="0"
              placeholderTextColor={colors.line}
              selectTextOnFocus
              style={[styles.input, computed && { color: colors.muted }]}
              value={draft[part.key] ?? ''}
            />
            <Text style={text.muted}>{part.unit}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 20 },
  part: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  input: {
    flex: 1,
    minWidth: 0,
    borderBottomColor: colors.line,
    borderBottomWidth: 1,
    color: colors.text,
    fontSize: 28,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minHeight: 50,
    padding: 0,
  },
});
