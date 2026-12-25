# Decisions

Rules that are true right now. When one changes, replace it.

## The timer

- The clock is wall time from Start to the last split. It never pauses, not even for a reload or a crash.
- Undo removes the last split and the clock carries on as if it never happened.
- Two splits closer than 0.7 seconds count as a double tap, and the second is ignored.

## PBs

- With no finished run yet, you race the recipe's target times. They are estimates that nobody has cooked.
- After that you race your fastest finished run of that dinner. Only runs that started earlier count.
- "The same dinner" means the same recipe id and the same step ids in the same order. Change those and its PBs start over. Rewording a step is safe.
- A run keeps a full copy of its recipe, so old clips survive recipe edits.

## Recipes and seeds

- Recipes ship with the repo. You download it and it gives you a dinner. There is no adding or customizing recipes in the app for now.
- The same seed always rolls the same dinner, as long as the recipe list stays the same. Adding, removing or reordering recipes changes what old seeds roll.
- Steps are things you can finish and split on. No thermometer or hand-washing steps.

## The clip

- One minute at most: 3 seconds of intro, up to 51 of cooking, 6 of ending. A run shorter than 51 seconds plays at normal speed.
- It looks bad on purpose: 12 pictures a second, squashed and saved as an awful JPEG.
- Two looks: Splits, and So over / so back. The other ten mockups in the README are not in the app.

## Storage

- Nothing leaves the computer. No server, no upload, no tracking.
