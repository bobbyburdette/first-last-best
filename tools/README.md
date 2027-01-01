# Data tools

Scripts that maintain `songs.json`, `shows.json` and `tapes.json`. Python 3, standard library only. Run from the repo root. archive.org lookups are cached in `tools/.cache/` (not committed).

| Script | What it does |
|---|---|
| `best_tapes.py` | Plays the best tape of every show: scores each archive.org upload by listener ratings (weighted by how many people rated it), with small nudges for soundboard/matrix, Miller and Betty transfers, and downloads. Switches shows, setlists and First/Last/Best picks only when the winner is clearly better, its tracks line up and it's named for the right day; never moves locked picks or Longest cards. Writes a plan and a listen list. |
| `upgrade_tapes.py` | Moves picks to a better recording of the same show: Miller soundboard > soundboard > matrix > audience. Never a step down; skips length mismatches, monitor mixes and half-aud/half-sbd tapes and lists them for a listen. `--shows` does the same for Shows on this day. |
| `refresh_runnersup.py` | Updates Best vote counts and the two runners-up from HeadyVersion. Reports, but doesn't change, songs whose #1 has moved. |
| `build_tapes.py` | Rebuilds `tapes.json` (tape notes on the cards) from archive.org metadata. |
| `check_audio.py` | Confirms every audio file still plays. |
| `fetch_setlists.py` | Builds `data/setlists.json`: each show's sets from The SetList Program matched to the tracks on its archive.org tape (switching to a better-labeled tape of the same show when needed). Slow the first time; cached after. Run `build_pages.py` after. |
| `add_songs.py` | Adds the songs listed in it to `songs.json`: First and Last from The SetList Program (every spelling of the title), Best from HeadyVersion when the #1 has at least 5 votes, otherwise the longest single-song track on tape, labeled Longest. `--apply` writes. |
| `fetch_credits.py` | Adds who wrote each song and its first release from the Grateful Dead Family Discography (deaddisc.com). Only exact title matches; lists songs it couldn't match. `--apply` writes. |
| `fetch_lyrics_links.py` | Links each song to its lyrics on dead.net (the band's official site), only when that page actually shows lyrics. Lyrics are never copied onto this site. `--apply` writes. |
| `build_archive.py` | Writes the archive: every show, setlist, performance, tape and pick as CSV tables plus one SQLite database, with the source of every fact. `python3 tools/build_archive.py OUT_DIR` for the private copy (vote counts and raw source snapshots), `--public` for the shareable one. See the archive's own README. |
| `jerrybase.py` | Reads the JerryBase files kept in the archive repo (`incoming/jerrybase/`: the "Events by year" CSVs plus `categories.csv`). Public Grateful Dead concerts only, soundchecks left out. Run alone it reports where JerryBase and the site disagree. |
| `merge_jerrybase.py` | Makes JerryBase the setlist source for every show it lists (matched again to the same tape tracks) and adds public concerts the site lacks. Run it after `fetch_setlists.py`, which would otherwise put The SetList Program's setlists back. Never changes First/Last picks. `--apply` writes. |
| `apply_firsts.py` | Settles each song's First and Last using the review decisions kept in the archive repo (`review/`), and makes sure each card has a tape: when the documented show has none, the card plays the nearest show that does and keeps the real date as `documented` (shown as an asterisk and a note). `--apply` writes. |
| `build_pages.py` | Writes a crawlable page for every song (`/song/<slug>/`) and show (`/show/<date>/`), plus `sitemap.xml`, `404.html` and `deck.json` (the Tape Deck's picks), from `index.html`. Run after any change to `index.html`, `app.js`, `style.css`, `songs.json` or `shows.json`. `--check` reports stale pages. |
| `align_picks.py` | Moves First/Last/Best cards to their show's main tape when it sounds as good or better (same performance, cleaner recording). Skips tapes kept after a listen (`listened.json`). |
| `social/make_posts.js` | Makes daily "This day in Dead history" posts for Facebook and Instagram: a 1080×1350 card image and caption per day, plus `posts.csv`, in `tools/social/out/`. `node tools/social/make_posts.js --start 2026-11-01 --days 30` (needs Playwright). |
| `smoke_test.js` | Clicks through the whole site in a headless phone browser (songs, days, shows, setlists, search, old links, no-JavaScript pages) and fails on any broken check, page error or missing file. `node tools/smoke_test.js`. Run it before every push to `main`. |
| `indexnow.py` | After a change is live, tells Bing and other IndexNow engines which pages changed. |

Every script is a dry run unless you pass `--apply` (except `build_tapes.py`, `check_audio.py` and `build_pages.py`, which are safe to run). Writing a data file also bumps its `?v=` cache-busting number in `app.js` and `index.html`.

Typical refresh:

```
python3 tools/refresh_runnersup.py --apply
python3 tools/best_tapes.py --apply
python3 tools/build_tapes.py
python3 tools/check_audio.py
python3 tools/merge_jerrybase.py ../first-last-best-archive --apply   # after any fetch_setlists.py run
python3 tools/build_pages.py
python3 tools/build_archive.py ../first-last-best-archive   # then commit and push that repo
# commit, push, wait for the site to update, then:
python3 tools/indexnow.py
```

## Rulings and what counts

`data/rulings.json` holds decisions made by a person, and `tools/build_pages.py` applies them everywhere: song histories, play counts, First/Last, This Day and show pages. The build stops with an error if a First/Last card disagrees with a song ruling. `apply_firsts.py` never changes a card that has a ruling.

- Without a ruling, JerryBase wins. `merge_jerrybase.py` marks every show JerryBase doesn't list as a public Grateful Dead concert (private sessions, other bands, canceled dates, misdated tapes) with `notConcert`. Those shows stay in the data and the archive, but they aren't counted. A `shows` ruling overrides that (`"counts": true/false`, or `"setlist": "ignore"` for a real show whose tape setlist is wrong).
- A song that only The SetList Program lists for a show, with no tape of it, is shown as unconfirmed and not counted.
- `shows.json` carries the result for the site: `x` means not a concert; `xs` means the setlist isn't counted. `songs.json` `played` is the counted history. Both are kept in sync by `build_pages.py`.

## Weekly vote

`build_ballot.py` writes `vote/ballot.json` from the Best picks and runners-up. `vote_test.js` checks the page and the vote counter together. Setup for the counter: `vote-api/README.md`.
