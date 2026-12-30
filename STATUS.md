# Status

Where the project stands. Read this first in any session; update it before finishing one. This file is public (GitHub Pages serves it), so no traffic numbers, growth plans or personal details here. Those go in `GROWTH.md` in the private archive repo.

_Updated 2026-12-30_

## The pieces

| Piece | Where | Repo |
|---|---|---|
| First Last Best (main project) | firstlastbest.com | `first-last-best` |
| The Vault (sub-project: collection tracker) | thevault.firstlastbest.com | `the-vault` (public), `the-vault-data` (private sync data) |
| Archive (private: data tables, idea backlog, growth notes) | not published | `first-last-best-archive` |

The repos stay separate on purpose: each site deploys from its own `main`. The Vault's track lists link to song and show pages here, so changing song slugs or show URLs breaks links there.

## Live

- **First Last Best:** last site change 2026-12-29. On phones, song and show pages open on the song or show (slim search bar, list behind "All songs"), Play sits right under the tape on every card, and each page's title is its main headline.
- **The Vault:** last change 2026-12-26 (Vintage Dead added to Bootlegs). All labels on the 36 Dead singles checked against deaddisc.
- **Search:** verified with Google by DNS record at IONOS. Bing and others are told about changes by `tools/indexnow.py`.

## In progress

- Tape Deck redesign: Codex is building the replacement for the mockup at `/tape-deck/`. The redesign is in pull request 3 (draft). Claude's playback, data and text-size fixes are in a second pull request that merges into it; details in `tape-deck/README.md`. Neither is live. Next: test on a real iPhone, and the owner decides on the cassette's bolt art.

## Next

1. Search Console (waiting on the owner's screenshots): confirm `sitemap.xml` is submitted, then review the Queries and Pages reports.
2. "Radio" listening mode: a playable tape deck mockup is up at `/tape-deck/` (self-contained page; noindex, not in the menus or sitemap) for the owner to try. Owner confirmed on a real iPhone that music keeps playing when locked (with the moving meter); still to confirm that the next song starts while locked. No deck sound effects: tried and rejected. Next and back buttons confirmed on the iPhone lock screen. An addition, not a replacement; ties in Playlist mode and Mixtapes from the backlog.
3. Official releases on show pages ([issue 1](https://github.com/bobbyburdette/first-last-best/issues/1)).

Longer list of ideas: `BACKLOG.md` in the archive repo.

## Decided

- Two developers, Claude and Codex, with the owner as product owner and creative director. Work happens on branches; nothing merges to `main` without the owner's explicit approval. Details in `DEVELOPMENT.md` (2026-12-30).
- Hosting is GitHub Pages only (Nov 2026).
- No bootleg links or lists on show pages (issue 1).
- JerryBase wins on what counts as a show, unless `data/rulings.json` says otherwise. Never scrape JerryBase.
- The Vault is a sub-project of First Last Best, in its own repo (2026-12-29).
- This file is the master record; chat threads are workspaces that read it and update it (2026-12-29).
- One thread per project: "First Last Best HQ" covers this site, The Vault, growth and social. Unrelated sites get their own thread.
- A big self-contained build can get its own thread named "FLB: <what it is>". When it's done, update this file and archive the thread.
- When the HQ thread gets long or slow, start a new one with the same name and say "read STATUS.md and pick up".
