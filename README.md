# Running

A personal running app for iPhone: set a distance, pace or time, get voice guidance while you run, and follow a plan built from your own runs.

**Status:** Phase 0. A one-screen test app that checks GPS and voice with the screen locked. See the [design](docs/design.md) (in Serbian).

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
