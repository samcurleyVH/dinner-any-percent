# dinner any%

Pick a dinner, buy the groceries, record it, get a one-minute cursed speedrun clip for Twitter.

![The two overlays: a plain split timer, and one where the whole screen reacts to every split](docs/looks.png)

(Cartoon stand-in kitchen. Yours will be worse.)

    npm install
    npm run dev

Open http://localhost:5199 in Chrome. Always that exact address, because runs are saved under it.

1. Pick a recipe or hit Random recipe. Copy the grocery list.
2. Record. Space starts the clock and hits each split, U undoes.
3. After the last split, show the plate to the camera for 6 seconds. The clip makes itself.
4. Toggle the overlay (Splits / So over, so back), Save clip, copy a tweet.

`npm run smoke` cooks a fake dinner in a hidden Chrome and checks that the run and the clip come out. Your saved runs are left alone.

The app saves two small pictures a second while you cook, so a crash or reload loses nothing: reopen the run from the home page.

- `src/core/recipes` 24 dinners. Target times are estimates that nobody has cooked yet.
- `src/core/run.ts` timer, splits, PBs. `src/clip` the two looks, sound, and video export.
- `src/ui` the four screens. `src/integrations` the camera, and storage in Chrome.

## The ones that lost

Fake screenshots from picking the overlay. Numbers 1 and 11 won and are in the app. The rest are not.

![Mockups of all 12 overlay ideas, from a 2011 streamer layout to a spreadsheet](docs/all-12-looks.jpg)
