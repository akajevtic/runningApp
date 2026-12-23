import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { resumeIfNeeded } from '../device/recorder.ts';
import { palette } from '../ui/theme.tsx';
import { showError } from '../ui/workout.tsx';

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const base = dark ? DarkTheme : DefaultTheme;
  const { background, text, line } = dark ? palette.dark : palette.light;
  const theme = {
    ...base,
    colors: { ...base.colors, background, card: background, primary: text, text, border: line },
  };
  useEffect(() => {
    resumeIfNeeded().catch(showError);
  }, []);

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="run"
          options={{ headerShown: false, presentation: 'fullScreenModal', gestureEnabled: false }}
        />
        <Stack.Screen name="custom" options={{ title: 'Custom run', presentation: 'modal' }} />
        <Stack.Screen name="goal" options={{ title: 'Your goal', presentation: 'modal' }} />
        <Stack.Screen name="workout/[date]" options={{ title: 'Workout' }} />
        <Stack.Screen name="history/[id]" options={{ title: 'Run' }} />
      </Stack>
    </ThemeProvider>
  );
}
