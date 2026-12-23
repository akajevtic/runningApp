# Running

A personal running app for iPhone: set a distance, pace or time, get voice guidance while you run, and follow a plan built from your own runs.

- Set a distance, pace or time. Any two give the third.
- The voice speaks only when your pace is off, says by how much, gives time and average pace every 5 km and leads intervals, also with the screen locked.
- The plan is built from your goal, the days you can run and your past runs. It adapts to missed runs, breaks and how hard runs felt.
- Time, pace and distance stay on the lock screen and in the Dynamic Island during a run.
- Import old runs from an Apple Health export or a Strava archive. The same run from both counts once.

Next: racing your own past runs and race predictions. See the [design](docs/design.md) (in Serbian).

Runs stay on the phone. Never commit exported health or Strava files: routes show where you live.

## Develop

```
npm install
npm test
npm run typecheck
```

## Install on an iPhone from Windows

1. Open the latest **iPhone app** run under the repository's Actions tab, download `Running-ipa` and unzip it to get `Running.ipa`.
2. Set up [SideStore](https://docs.sidestore.io/docs/installation/prerequisites) once, using a cable and iloader.
3. Send `Running.ipa` to the phone and open it with SideStore.

With a free Apple account the app works for 7 days at a time. SideStore can renew it on the phone.
