# Dinner Speedrun

Roll a random dinner, cook it against the clock, and turn the timelapse into a speedrun-style video. Everything stays on this Mac.

## Start

    npm run dev

Then open http://localhost:5199 in Chrome. Always use that exact address, because saved runs belong to it.

## Make a video

1. Roll a dinner, get the ingredients, confirm any safety temperature.
2. Start filming with the laptop screen in the shot, then start the run. The screen turns green at the start and pink at the finish; keep filming until the pink has shown.
3. Tap the big button or press space at each split. `U` undoes. At a temperature check, Enter passes and space means "Not yet".
4. On the results page choose Edit video, pick the timelapse, check the two marks, and export. The video goes to Downloads.

Runs live in Chrome's storage. Use Settings to back them up to a file.

## Code

- `src/core` timing, comparisons, video sync. `types.ts` is the shared contract.
- `src/recipes` the 24 dinners, seeds, templates, safety checks.
- `src/overlay` the overlay, used by both the preview and the export.
- `src/ui`, `src/store` screens and storage.
- `src/studio` video import, line-up, preview, export.
- `research` the findings behind the design.

`npm test` runs the tests. Target times are estimates that nobody has cooked yet.
