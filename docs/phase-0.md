# Phase 0: Phone Proof

**Goal:** A one-screen iPhone app that proves GPS and voice work with the screen locked, and shows what Apple Health access gives us.

**Architecture:** Pure logic in `src/core` (no phone imports, tested with Node). Phone access in `src/device`. One screen in `App.tsx`. GitHub Actions builds an IPA with a placeholder signature; a sideloading tool re-signs it.

**Tech Stack:** Expo SDK 58, React Native 0.88, TypeScript, expo-location/next, expo-speech, expo-audio, expo-sqlite, @kingstinct/react-native-healthkit.

**Spec:** `docs/design.md`

## Global Constraints

- App text and voice are English. Units are kilometers.
- Runs stay on the phone. The shared report contains no coordinates.
- No accounts and no server.
- Build needs Xcode 26.4 or later (Expo SDK 58), so CI pins `macos-26` with Xcode 26.6.

## Review Focus

- Standing still (traffic light): iOS stops sending positions. This must not count as lost GPS.
- GPS jitter while standing: distance must not grow.
- Lost GPS while moving: the gap is counted and reported.
- iOS restarts the app mid-run: the run continues with its earlier points.
- Health permission missing: a readable message, not a crash.

## Task 1: Track math

**Files:** `src/core/track.ts`, `src/core/track.test.ts`

**Produces:** `Fix`, `Track`, `emptyTrack`, `addFix(track, fix): Track`, `formatPace(meters, seconds): string`, `formatClock(seconds): string`, `minuteCue(meters, seconds): string`

- [ ] Tests: 1 km straight line is within 1%; jitter adds 0 m; poor accuracy, out-of-order points and jumps are ignored; a moving gap over 10 s counts as lost; a still gap does not; pace and cue text.
- [ ] Implement, then run `npm test`.

## Task 2: Recording and voice

**Files:** `src/device/recorder.ts`, `src/device/voice.ts`

**Produces:** `startRun()`, `stopRun()`, `getRun(): RunState | null`, `resumeIfNeeded()`, `say(text)`, `voiceStats`

- [ ] Define the location task at module scope. Save every position to SQLite before using it.
- [ ] Speak once per minute. Lower music only while speaking.
- [ ] Rebuild an unfinished run from SQLite at launch.

## Task 3: Health check and screen

**Files:** `src/device/health.ts`, `App.tsx`

**Produces:** `readRecentRuns(): Promise<HealthRun[]>`

- [ ] Show start/stop, distance, time, lost GPS, positions received while locked, voice result, Health runs with source and heart rate, and a share button.

## Task 4: iPhone build

**Files:** `app.json`, `.github/workflows/ios.yml`, `README.md`

- [ ] Declare `location` and `audio` background modes and the HealthKit entitlement.
- [ ] CI: test, typecheck, prebuild, build, sign with a placeholder that carries the entitlements, upload `Running.ipa`.
- [ ] Verify the generated config with `npx expo config --type introspect` and the bundle with `npx expo export -p ios`.

## Phone checklist (needs the user)

- [ ] 40+ minutes outside, screen locked, music on. Lost GPS is 0 and voice was heard every minute.
- [ ] Distance is within 3% of Strava or the watch.
- [ ] Health section shows runs, or the expected permission message.
- [ ] The app still opens after a SideStore refresh.
