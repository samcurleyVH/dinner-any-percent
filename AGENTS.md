# Working in this repo

Read `ARCHITECTURE.md` for how it fits together and `docs/decisions.md` for the product rules.

## Prove it before opening a PR

    npm ci
    npm run check    # lint, tests (0 skipped), types, build
    npm run smoke    # cooks a fake dinner in a real Chrome

CI runs `check` on every PR. `smoke` is local only. If it exits 2, that Chrome can't make the clip (seen with Chromium on Linux), so say in the PR that the export was not checked.

If you changed something you can see or hear, also run `npm run dev`, look at it in Chrome, and say what you checked.

## Hard rules

- Never change the port (5199), the IndexedDB name or stores, or the localStorage keys. Saved runs would vanish, and there is no backup.
- Never edit what is inside a saved run. Old runs must keep opening after any change.
- A PR is either a refactor or a behavior change, never both.
- Never skip or weaken a test to get to green. Turning off a lint rule takes a one-line reason.
- This repo is public. No secrets, no personal details, no links to private repos.

## Branches and PRs

- Branch `feat/<issue#>-<short-name>` off `main` and open the PR back into `main`. No issue, no number.
- Never push to `main` and never merge. The owner reads and merges every PR.
- In the PR say what changed, what was out of scope, and what you ran, with the real result.
- Bugs and ideas you spot along the way go in a list at the end of the PR. The owner picks which become issues.

## Where things go

- Logic that needs no browser: `src/core/`. Storage and devices: `src/integrations/`.
- Product rules that are true today: `docs/decisions.md`. Replace old ones, don't keep a history.
- A plan that spans several PRs: `docs/plans/<name>.md`. The last PR deletes it.
- Bugs, ideas and cleanup: GitHub Issues. No TODO files.

## Style

- Flat and boring. No wrapper layers or settings for things that have one use.
- Plain, short English in the UI and in comments. A comment says why, not what.
