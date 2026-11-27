# Freebie Hub offer list

This repository publishes everything the Freebie Hub app downloads, on free GitHub Pages:

| Address | What it is |
| --- | --- |
| `https://manyeeeeee.github.io/freebie-hub-offers/offers.json` | Hand-checked offers plus online events |
| `.../events/EG.json` (one per country) | In-person events for that country |
| `.../privacy/` | Privacy policy (English and Arabic), linked from the app and Google Play |

## Editing the list

1. Open `offers.yml` on GitHub and press the pencil icon.
2. Copy an existing offer, change it, and press **Commit changes**.
3. GitHub checks every offer (the **Actions** tab). A green tick means it is published; the app picks it up
   within about 3 hours. A red X means something needs fixing: open the run and read the plain-English list.
   Nothing is published until it passes.

The top of `offers.yml` explains every field.

## What happens automatically

- **Every 6 hours** (`publish.yml`): new tech conferences (confs.tech, dev.events), cybersecurity competitions
  (CTFtime) and Google Developer Group events in Egypt (DevFests and more) are added, and anything that has
  ended is hidden. If a source is down, its events from the last successful run are kept. When the organiser's
  date for an event differs from `offers.yml`, the run's Summary page lists it so you can check.
- **Every Monday** (`links.yml`): every link in `offers.yml` is opened. If some look broken, have ended, or have
  not been checked for 3 months, one issue titled "Offers to check" lists them.
- **Pull requests** (`check.yml`): a proposed change is checked without publishing anything.

To follow more GDG chapters, add them to `CHAPTERS` in `scripts/sources/gdg.mjs`.

## Reports and suggestions

The app's "Report a problem" and "Suggest a freebie" buttons open the issue forms in this repository
(or an email, if a support address is set in the app's `src/config.ts`).

## One-time setup

1. Create this repository on GitHub as **public** (GitHub Pages is free for public repositories), named
   `freebie-hub-offers`, and push this folder to it.
2. **Settings > Pages > Build and deployment > Source: GitHub Actions.**
3. **Actions > Check and publish > Run workflow** once. After about a minute the addresses above work.
4. Recommended: **Settings > Branches > Add rule** for `main` with "Require a pull request" off but
   "Require status checks" on, and keep two-factor sign-in on your GitHub account: anyone who can push here
   can change what the app shows (they still cannot run code in the app or open non-https links).

## Working on your computer (optional)

```
npm ci
npm test                      tests for the checks
node scripts/build.mjs        full build into site/ (downloads automatic events)
node scripts/build.mjs --offline
node scripts/check-links.mjs  link report
```

After a build, the app's built-in copy can be refreshed from the app folder with
`node tools/update-snapshot.mjs ../freebie-hub-offers/site`.
