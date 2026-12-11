# Guide screenshots

`scripts/guides/` drives the real app and the real guided tour in a headless browser and saves a screenshot of every tour step, for every role, on a scratch database with fictional data. The PDF build reads the output; it does not run the app itself.

## Prerequisites

- Node 24 (global `fetch` and `WebSocket`) and the repo's installed `node_modules` (`tsx` runs the app and reads the tour data). No other installs, no new dependencies.
- Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) or Edge. Set `GUIDE_BROWSER` to another executable if needed.
- Port 3101 free. The scratch server never uses 3000 or 3100, never reads `.env*` and never touches `data/` or production.

## Commands

Run from the repo root.

```
node scripts/guides/capture.mjs med-onc                 # one persona, every tour that applies to the role
node scripts/guides/capture.mjs med-onc --tour welcome  # one tour only (merged into the existing manifest)
node scripts/guides/capture.mjs all                     # every persona, then the scenes
node scripts/guides/capture.mjs scenes                  # sign-in, register, recover-admin, pending-access, temp-password, account-dialog
```

Personas: `med-onc`, `surg-onc`, `rad-onc`, `radiology`, `pathology`, `coordinator`, `chair`, `admin` (`personas` runs all of them without the scenes).

`capture.mjs` starts the scratch server and builds the fixture itself, and stops the server when it finishes. Options: `--base http://localhost:3101`, `--keep-server` (leave the server running for the next command).

Individual pieces:

```
node scripts/guides/serve.mjs --fresh   # scratch server in the foreground (Ctrl+C stops it); --stop stops one left by --keep-server
node scripts/guides/fixture.mjs         # builds the cast and data against a running scratch server (safe to repeat)
```

The PDF build is a separate step and is not part of these scripts.

## What the fixture builds

Fictional, de-identified data (MRN and initials only), created through the real REST API:

- Accounts: `med-onc` (lead on open cases), `chair` (non-administrator chair), `admin` (master administrator with no clinical role), `new-user` (self-registered, waiting for approval), `new-user-temp` (administrator-created, temporary password). `surg-onc`, `rad-onc`, `radiology`, `pathology` and `coordinator` are the seeded Nair, Chen, Vance, Lindholm and Brooks.
- Cases: four Thoracic and two Neuro cases on top of the seed (one still in Intake), one archived case, a saved consensus draft.
- Meetings: a Thoracic board that is live and chaired by `chair` (3 agenda cases, radiology presenter, votes from four specialties) and a Neuro board scheduled one week ahead. The seeded legacy live meeting is marked Completed so there is a single live board.
- An active information banner.

## Output (`docs/guides/.work/`, git-ignored)

| Path | Content |
| --- | --- |
| `shots/<persona>/<tourId>/<stepId>.jpg` | One screenshot per step, 1440x900 at 1.5x, Clinical Light, tour layer hidden |
| `shots/<persona>/manifest.json` | `PersonaManifest` (see `types.ts`): step text, status `ok` or `missing`, file, highlighted-control rect in viewport CSS px |
| `shots/scenes/<scene>.jpg`, `shots/scenes/manifest.json` | `SceneShot[]` for the six non-tour screens |
| `coverage.md` | Per persona: tours run, steps ok and missing (tour/step/title), tours with 0 steps, stalled tours, console errors |
| `cast.json` | Persona to `{id, email, fullName, password?}`. Holds generated passwords: never commit or share it |
| `fixture.json`, `server.log`, `guides.sqlite` | Record ids, server output, scratch database |

## When something fails

1. Open `coverage.md`. A `missing` step means the engine could not find its control within 12 s for that role (the shot is still taken); `stalled` means the tour stopped advancing; the console-error list shows page errors tagged with the persona and tour. The Vite HMR websocket failures (port 24678) are expected because HMR is off, and are left out of the list.
2. `docs/guides/.work/server.log` has the scratch server output.
3. "cast.json is missing" or "database already holds the fixture": delete `docs/guides/.work/guides.sqlite*` and run again (a server started by `capture.mjs` always begins on a fresh database).
4. The first page load on a cold dev server compiles the app and can take a minute.
5. A leftover server or browser: `node scripts/guides/serve.mjs --stop`, or end the `node`/`chrome` processes listening on 3101.
6. Tours are read from `src/lib/tours` on every run, so new tours and steps need no change to these scripts.
