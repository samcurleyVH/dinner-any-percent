# Architecture

A local-only web app. You pick a dinner, record yourself cooking it against a split timer, and get a clip of about a minute.
There is no server, no account, no deploy and no secret. Everything lives in one Chrome profile, under `http://localhost:5199`.

## Folders and zones

🔴 breaks silently (wrong times, lost runs), so read it line by line. 🟡 normal review. 🟢 quick look.

| Where | Zone | What it does |
| --- | --- | --- |
| `src/core/` | 🔴 | Pure logic, no I/O. `run.ts`: the clock, splits, undo, PBs, and `viewAt`, everything on screen at one moment. `clip-timing.ts`: how a run fits in a minute. `recipes/`: the 24 dinners, and which seed rolls which |
| `src/integrations/` | 🔴 | The outside world. `db.ts` holds the only copy of the runs and footage, in IndexedDB. `camera.ts` runs the camera |
| `src/clip/` | 🟡 | Draws the two looks, makes the sound, exports the MP4 |
| `src/ui/` | 🟡 | The four screens and the tweet lines |
| `docs/`, `README.md` | 🟢 | Words and pictures |

`src/core/boundaries.test.ts` fails if anything in `core/` imports from outside it or touches the browser.

## How a dinner becomes a clip

1. **Home** (`ui/Home.tsx`) lists the recipes. Random recipe rolls a seed, and `recipeForSeed` turns that seed into a dinner.
2. **Recipe** (`ui/RecipeScreen.tsx`) shows the groceries. Record calls `createRun`, which copies the whole recipe into the run, and saves it.
3. **Record** (`ui/RecordScreen.tsx`) runs two loops:
   - 12 times a second it draws the live overlay: `viewAt` → `drawLook` → `crunch`.
   - 2 times a second it saves a small JPEG: `snap` → `saveFrame`.

   Every split goes `split` → `saveRun`. After the last one it films the plate for 6 more seconds.
4. **Clip** (`ui/ClipScreen.tsx`) calls `renderClip`, which replays the saved JPEGs through the same `viewAt` and `drawLook`, adds the sound, and returns an MP4.

The live overlay and the clip share `viewAt` and `drawLook`. Change one and you change both.

## Entry points

- `src/main.tsx` starts the app. `src/ui/App.tsx` holds the runs in memory and picks the screen from the URL hash: `#/recipe/<id>/<seed?>`, `#/record/<run>`, `#/clip/<run>`.

## What is saved, and where

| Data | Home |
| --- | --- |
| Runs | IndexedDB `dinner-speedrun-clips`, store `runs`, by run id |
| Footage | same database, store `frames`, by `[run id, ms]` |
| Chosen look, chosen camera, ticked groceries | localStorage `look`, `camera`, `groceries/<recipe id>` |

Finished clips are not saved. They are made again each time the clip screen opens.
