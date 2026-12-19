# Live alpha blockers: frozen day, stuck march, taverns (2026-12-20)

Reported by Nicholas on production build b601c8f: the world stays at day 0, McCray's army stays marching, and
McCray cannot enter taverns because the game considers him marching.

## Causes found in the code

1. **Entering a tavern was a journey.** Going into any building, even in your own town, was a personal journey
   of at least one world day (with food). With the day frozen, nobody ever arrived. Tavern meals, rooms and
   conversations also spent the 3 daily activity turns, which never reset while the day was frozen.
2. **A march only ends when world days pass.** With the clock stopped, a march never arrives. The halt button
   existed on the Military page, but halting left the commander outside the town, and stepping in was again a
   journey that could not complete.
3. **The clock may be switched off on production, and nothing showed why.** Since a0e8429 the clock ran only when
   `RUN_CLOCK=yes`, or on Railway production whose `RAILWAY_PUBLIC_DOMAIN` is exactly the alpha domain. A clean
   local run on a full-size world ticks normally (about 1.5 s and 340 MB per day), so day 0 after hours online means
   the production process either decided the clock is off or every tick fails. Until this release neither was
   visible without dashboard logs.

## Root cause of the frozen day (verified live, 2026-12-19 22:58 UTC)

`/world-clock` on production after deploying 3942527 reports:

```
day 0 · clock.enabled false · reason "RUN_CLOCK=no"
environment production · service iron-oath-broken-crown · publicDomain = the alpha domain
volume true · worldOnVolume true · store sqlite · runClock "no"
```

The alpha service has the Railway variable **`RUN_CLOCK=no`**. An explicit `RUN_CLOCK` always wins over every
other rule (deliberately: it is the operator's off switch), so the clock never started. Every other condition for
the clock to run is met. The fix is a configuration change only Nicholas or Rowan can make: in Railway, service
*iron-oath-broken-crown* (project endearing-benevolence), Variables, **delete `RUN_CLOCK`, or set it to `yes`**.
The service redeploys; within about a minute `/world-clock` should show `enabled: true` and
`lastResult: "ticked to day 1"`, and a day every hour after that. Do not set it on the secondary service.
The code does not override an explicit `RUN_CLOCK=no`, because someone may have set it on purpose.

## What changed

- **Local exploration (owner-approved rule).** Moving between a town and its buildings is immediate: no world
  time, food or turn. Meals, rooms, study and conversations no longer use daily turns. Repetition is limited per
  day where it would be an exploit: meals 2, room 1, library study 1, one catch-up conversation per person.
  Travel between settlements, training, manufacturing, building and recovery keep their time.
- **Movement controls** (Military page and in the settlement view, all immediate): halt the march and make camp
  where the column stands (furthest place reached on its road, never across a border), turn back from a
  journey (stay put, unspent food returned), leave the army in camp and explore, return to the army (immediate in
  the same town), delegate command, and resume the campaign. A commander whose army is standing still and who
  walks into town makes camp there automatically, so soldiers are never left behind.
- **Clock authority** (in order, always reported with its reason): `RUN_CLOCK=yes|no`; `WORLD_CLOCK_SERVICE_ID`
  equal to the service's `RAILWAY_SERVICE_ID`; the world's own record of the service that last ticked it; the
  alpha domain (also `RAILWAY_STATIC_URL`, and `RAILWAY_ENVIRONMENT` as a fallback for the environment name); or
  the production service whose world store is on its Railway volume (`RAILWAY_VOLUME_MOUNT_PATH`). A service
  without the volume (the secondary service, previews) still never ticks. A lease beside the world prevents two
  processes from advancing one world, and is now released after each tick, so a restart is not held off.
  A stale "running" flag can no longer freeze the clock. The world still advances at most one day per check.
- **Diagnostics.** `GET /world-clock` (public, no player data): day, whether the clock is on and why, next day,
  overdue minutes, days advanced, last result and last error. `GET /operator/alpha/diagnostics` (operator secret)
  now adds the clock schedule and the full movement state of House McCray and of any account character named
  McCray: location, march, journey, camp, encounter, soldiers, army, gold, food, active missions and recent
  movement log.
- **One-time repair `2026-12-20-release-frozen-movement`** for character id `mccray` only, recorded in
  `w.repairs` with a full backup beside the world first: if his march or journey has not advanced since it set
  out, it is halted where it began, the army keeps every soldier and holds camp, unspent provisions return, and
  the campaign can be resumed. A march with real progress is left alone. Running again changes nothing.

## For Nicholas and Rowan after the deploy

1. Open `https://iron-oath-broken-crown-production-3ae5b9d1.up.railway.app/world-clock`.
   - `clock.enabled: true` and `lastResult: "ticked to day N"` (within about a minute of the deploy if a day was
     overdue): the clock is running. The next day follows an hour later.
   - `clock.enabled: false`: `clock.reason` says why. The stable fix is to set **`RUN_CLOCK=yes`** on the alpha
     service only (Railway, service *iron-oath-broken-crown*, Variables). Do not set it on the secondary
     service.
   - `lastResult: "tick failed"`: `lastError` holds the first lines of the error; please send it to us. The
     world is never partly advanced: a failed day is rolled back and retried every minute.
   - `lastResult: "lease held by another process"` for more than 10 minutes: two processes share the volume;
     check that only one replica of the alpha service runs.
2. With the operator secret, `GET /operator/alpha/diagnostics` shows McCray's movement and the repair result
   under `repairs["2026-12-20-release-frozen-movement"]`.
3. In the game as McCray: Military shows *Army encamped at …*; World > Current settlement > a tavern > *Go into*
   is immediate; *Return to the army* and *Resume the campaign* work from there.

## The secondary Railway service

GitHub's deployment records show two Railway projects deploying this repository: *endearing-benevolence*
(serves the alpha domain; deploys succeed) and *vigilant-enjoyment*. On every deploy since at least
2026-12-19 01:56 UTC, *vigilant-enjoyment* reports success and then failure about 60 seconds later. It does not
serve the alpha domain. Its purpose is not recorded in the repository, so it has not been changed. Its logs and
variables are only visible on the Railway dashboard (no CLI or token is available to us). The first lines of its
deploy log would show whether it lacks `WORLD_SECRET` (the server refuses to start without it) or something
else. It cannot advance the alpha world: it has no access to the alpha volume, and without the volume or
`RUN_CLOCK=yes` its clock stays off.
