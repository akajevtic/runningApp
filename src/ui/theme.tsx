import type { ReactNode } from 'react';
import {
  DynamicColorIOS,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export const palette = {
  light: {
    background: '#ffffff',
    text: '#111111',
    muted: '#63666a',
    line: '#d5d7da',
    good: '#0b7340',
    bad: '#b3261e',
  },
  dark: {
    background: '#000000',
    text: '#f2f2f2',
    muted: '#9a9da1',
    line: '#323437',
    good: '#58c98b',
    bad: '#ff8a80',
  },
};

const adaptive = (name: keyof typeof palette.light) =>
  DynamicColorIOS({ light: palette.light[name], dark: palette.dark[name] });

export const colors = {
  background: adaptive('background'),
  text: adaptive('text'),
  muted: adaptive('muted'),
  line: adaptive('line'),
  good: adaptive('good'),
  bad: adaptive('bad'),
};

export const text = StyleSheet.create({
  title: { color: colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.4 },
  figure: { color: colors.text, fontSize: 64, fontWeight: '600', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  heading: { color: colors.text, fontSize: 18, fontWeight: '600' },
  body: { color: colors.text, fontSize: 17, lineHeight: 23 },
  muted: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  number: { color: colors.text, fontSize: 17, lineHeight: 23, fontVariant: ['tabular-nums'] },
});

export const page = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 48, gap: 24 },
});

export function Section({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.section, style]}>{children}</View>;
}

export function Button({
  label,
  onPress,
  quiet = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        quiet && styles.quiet,
        disabled && { opacity: 0.35 },
        pressed && { opacity: 0.6 },
      ]}
    >
      <Text style={[styles.buttonText, quiet && { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Choice<T extends string | number>({
  options,
  selected,
  onSelect,
  columns = options.length,
}: {
  options: { value: T; label: string }[];
  selected: (value: T) => boolean;
  onSelect: (value: T) => void;
  columns?: number;
}) {
  return (
    <View style={styles.choices}>
      {options.map(({ value, label }) => {
        const on = selected(value);
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(value)}
            style={({ pressed }) => [
              styles.choice,
              { width: `${100 / columns}%` },
              on && { backgroundColor: colors.text },
              pressed && { opacity: 0.6 },
            ]}
          >
            <Text numberOfLines={1} style={[styles.choiceText, on && { color: colors.background }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.stat} adjustsFontSizeToFit numberOfLines={1}>
        {value}
      </Text>
      <Text style={text.muted}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
    paddingTop: 20,
  },
  button: {
    alignItems: 'center',
    backgroundColor: colors.text,
    borderColor: colors.text,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 16,
  },
  quiet: { backgroundColor: colors.background, borderColor: colors.line },
  buttonText: { color: colors.background, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  choices: {
    borderColor: colors.line,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    overflow: 'hidden',
  },
  choice: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  choiceText: { color: colors.text, fontSize: 15, fontVariant: ['tabular-nums'] },
  stat: { color: colors.text, fontSize: 28, fontWeight: '600', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
});
