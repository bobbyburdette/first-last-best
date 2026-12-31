# Development handoff

How First Last Best is built and how two developers (Claude and Codex) work on it without stepping on each other. This file changes rarely. **What's live, in progress and next is in `STATUS.md`; read that first, every session.**

This repo is public and GitHub Pages serves every file in it, including this one. No traffic numbers, business plans, personal details or keys. Those go in the private archive repo.

_Written 2026-12-30. In force once the owner merges it._

## Notes for Codex (2026-12-31)

Two changes to song pages went live today, in pull requests 13 and 14. Fetch `main` before you touch `app.js` or `style.css`, because both changed. The live versions are `app.js?v=216` and `style.css?v=138`.

**What's there now**

- **Phones (650 px and narrower):** the three tapes stack on one screen. Tap one to play it. A bar shows its length next to the others. Notes, Play Full Show and links are behind Details.
- **Wider screens:** the cards stay open. The owner saw a mockup of the stacked version for desktop and preferred scrolling with everything visible, so don't collapse them.
- **First / Last / Best buttons in the player:** on every width while one of the song's tapes is playing. On wider screens they also show before anything plays, as "Hear Dark Star" plus the buttons. They're hidden on show and day pages.
- **Slimmer top on song and show pages, wider screens:** the logo is 340 px wide and the site headline is hidden. The owner asked that the logo not get too small. The home and This Day pages keep the full version.

**How it works**

- `shelfPlay(s, k)` in `app.js` plays a tape from where the listener left it. Places are kept in `shelfPos` until the page is closed. "Play Song" on a card always starts from the beginning.
- `syncShelf()` draws the buttons and sets two classes on `.player`: `has-shelf` (this song is playing) and `shelf-ready` (nothing is playing yet). Style from those classes.
- `card()` makes the same HTML at every width. On wide screens `.shelf` and `.tape-body` are `display: contents`, so they have no box to style there.
- The third button says "Longest" on songs without a Best, so leave room for the longer word.
- `tools/smoke_test.js` covers the phone stack and the desktop buttons.

**Your comparison panel (pull request 12)**

The owner looked at the draft and chose this approach instead, so please don't build further on it. It was aimed at the same goal, and it edits the same parts of `app.js` and `style.css`. The owner decides whether to close it.

**Not settled yet**

- The phone version hasn't been confirmed on a real iPhone. All testing so far was in Chromium, not Safari.
- Some tapes take 5 to 10 seconds to start. Two versions of the page were equally uneven, so it looks like archive.org's response time. Claude has suggested loading the likely next tape early. Not approved or started.
- Claude has suggested one featured song with its three tapes at the top of the home page on phones. Not approved or started. Check with the owner before designing it, so we don't both do it.

A visual review of the phone stack and the desktop player is welcome. Send changes as a draft pull request, with a mockup for the owner first.

## Who does what

| | Leads | Reviews |
|---|---|---|
| Site architecture, build tools, data, recordings, playback, archive | Claude | Codex |
| Visual design, Tape Deck, cassette and J-card art, tape collections, mobile app | Codex | Claude |
| Priorities, design approval, every merge to `main` | Owner | |

Files that belong to one lead. The other can propose changes in a pull request:

- **Claude:** `songs.json`, `shows.json`, `tapes.json`, `data/`, `tools/`, and everything generated
- **Codex:** `tape-deck/` and its own art files
- **Shared, so say so first:** `index.html`, `app.js`, `style.css`, `STATUS.md`, this file

## Workflow

1. Fetch, then read `STATUS.md` and the open pull requests.
2. Branch from the latest `main`: `claude/<topic>` or `codex/<topic>`. Push early, even if unfinished. Work that isn't on GitHub can't be planned around.
3. Open a draft pull request. List the files you expect to touch and what you need from the other developer. That is the conflict warning.
4. Keep it to one topic. Don't commit regenerated pages or `?v=` bumps on a feature branch (see Release).
5. The other developer reviews. The owner approves. **Merging to `main` is deploying**: there is no staging site.
6. Update `STATUS.md` in the same pull request.

Never force-push or commit to the other developer's branch.

## Architecture

Static site on GitHub Pages at firstlastbest.com. No framework, bundler, server, database or accounts.

| File | What it is |
|---|---|
| `index.html` | Home page, and the template for every generated page |
| `app.js` | All behavior: routing, search, cards, player, show pages |
| `style.css` | All styles. Design tokens are at the top |
| `songs.json` | 230 songs with First, Last and Best picks |
| `shows.json` | 2,340 shows: `d` date, `v` venue, `c` city, `id` archive.org tape, `t` tape type, `x`/`xs` not counted |
| `tapes.json` | Tape notes shown on cards |
| `data/` | Setlists (4 MB), alternate tapes, venue names, and `rulings.json` (decisions made by a person) |
| `song/`, `show/`, `day/`, `this-day/`, `sitemap.xml`, `404.html` | **Generated. Never edit by hand** |
| `tape-deck/` | The Tape Deck page. Unlisted. How it works and what changed: `tape-deck/README.md` |
| `deck.json` | **Generated.** Every pick with a tape, for the Tape Deck |
| `tools/` | Python 3 (standard library only) and the browser test. See `tools/README.md` |

Outside services: archive.org (audio and tape details), Google Fonts, GoatCounter (visit counts).

Related repos: `first-last-best-archive` (private: data tables, ideas, growth notes) and `the-vault` (public: collection tracker at thevault.firstlastbest.com). The Vault links to song and show pages here, so **song slugs and show URLs must not change**. The Vault app also commits to its own `main` while the owner uses it, so always pull first.

## Release

Done once, by whoever is releasing, after the owner approves:

1. Merge the latest `main` into the branch.
2. Bump the `?v=` numbers for any changed `app.js`, `style.css` or JSON file (helpers in `tools/flb.py`).
3. `python3 tools/build_pages.py` (about 30 seconds). This can rewrite thousands of pages, which is why only a release commits them. `--check` lists stale ones.
4. `NODE_PATH=$(npm root -g) node tools/smoke_test.js` (needs Playwright). It must pass.
5. Merge to `main`. It's live in about a minute. Check it on the real site.
6. `python3 tools/indexnow.py` to tell Bing. If data changed, rebuild the private archive too.

To undo a release, revert the commit on `main`. Asset paths and data fetches must stay root-absolute (`/app.js`) because pages live in subfolders.

## Data

| Source | Used for | Rule |
|---|---|---|
| JerryBase | What counts as a show, setlists | Never scrape. Files are downloaded by hand into the archive repo. Credit and link |
| The SetList Program | Setlists, song dates | |
| archive.org | Audio, tape details, ratings | Stream only, never copy audio |
| HeadyVersion | Best picks and votes | Vote counts stay out of any public data export |
| deaddisc.com, dead.net | Credits, lyrics links | Never copy lyrics |

JerryBase wins unless `data/rulings.json` says otherwise. Use the scripts in `tools/`, which are mostly dry runs until you pass `--apply`. The refresh order is in `tools/README.md`. Hand edits to picks get overwritten or break the build.

## Known issues

- **Lock screen on the main player:** `app.js` sets next and back when the page loads. In the Tape Deck, that approach showed 10-second skips on iPhone. Not yet checked on the main site.
- **Smoke test fails now and then** with a missing `plays.json`. The test opens a random song, and 8 of the 230 (sequences, plus Funiculi Funicula) have no such file. The page copes; the test should too.
- **No staging site.** Unfinished work can only be seen locally or at an unlisted address on the live site.
- **Not confirmed on a real iPhone:** the next song starting by itself while the phone is locked.

## Before integrating the new Tape Deck

What the current one does, and what was learned on a real iPhone:

1. **Claim next and back when sound starts** (the audio element's `playing` event), not on page load. This change got next and back onto the lock screen.
2. **Leave play, pause and scrubbing to iPhone.** Don't register handlers for them, or for the 10-second skips.
3. **Don't route the music through Web Audio** for meters or EQ. It risks silence when the phone locks, and depends on archive.org's permission headers, which are unverified. The meter is decoration on purpose.
4. **When the page is hidden, skip animations between songs.** Start the next song immediately, or iPhone may stop the audio.
5. **Use one audio element** and change its `src`.
6. **Audio URLs are already encoded.** Encoding them again broke 31 tapes.
7. **Some picks have several tracks.** Play every part before moving on. Skip a tape that fails to load.
8. **Lock screen text:** song as the title, date and venue as the artist. The venue gets cut off at about 30 characters.
9. **No deck sound effects.** Tried, and the owner rejected them.
10. **Tapes are C-90:** two sides of 45 minutes, filled using real track lengths.

The picks come from `/deck.json`. Its fields are described in `tape-deck/README.md`.

Suggested integration:

- Keep it a separate page. It shouldn't need changes to `app.js`, `style.css` or `index.html` beyond one link.
- Keep the address `/tape-deck/`, and keep it `noindex` until launch.
- If it saves tapes on the device, prefix storage keys with `flb-deck-`. The main site already uses `flb-`.
- Check at 360, 390 and 1280 pixels wide, with reduced motion on, by keyboard, and on a real iPhone with the screen locked.
