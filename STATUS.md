# Status

Where the project stands. Read this first in any session; update it before finishing one. This file is public (GitHub Pages serves it), so no traffic numbers, growth plans or personal details here. Those go in `GROWTH.md` in the private archive repo.

_Updated 2027-01-01_

## The pieces

| Piece | Where | Repo |
|---|---|---|
| First Last Best (main project) | firstlastbest.com | `first-last-best` |
| The Vault (sub-project: collection tracker) | thevault.firstlastbest.com | `the-vault` (public), `the-vault-data` (private sync data) |
| Archive (private: data tables, idea backlog, growth notes) | not published | `first-last-best-archive` |

The repos stay separate on purpose: each site deploys from its own `main`. The Vault's track lists link to song and show pages here, so changing song slugs or show URLs breaks links there.

## Live

- **First Last Best:** last site change 2026-12-31: clearer documented dates and unavailable tapes on phones, plus earlier Play controls and a smaller player on mid-width desktop screens (pull request 16). Also on 2026-12-31: the tape shelf on phones, and the First / Last / Best switch and slimmer top on desktop (see In progress). Before that, 2026-12-30: the "Play all three" button was removed from song pages. "Debut Date" and the years on song pages now use the documented show, not the oldest tape. On phones, song and show pages open on the song or show (slim search bar, list behind "All songs"), Play sits right under the tape on every card, and each page's title is its main headline.
- **The Vault:** last change 2026-12-26 (Vintage Dead added to Bootlegs). All labels on the 36 Dead singles checked against deaddisc.
- **Search:** verified with Google by DNS record at IONOS. Bing and others are told about changes by `tools/indexnow.py`.

## In progress

- Best vote (published 2027-01-01 in pull request 18 so the owner can test it; not linked from the site): an unlisted page, `/vote/`, where visitors hear two tapes of one song without dates and pick the better one, then the winner meets a third. One song a week from `vote/ballot.json` (26 Dead songs, built by `tools/build_ballot.py`; the owner still has to approve the list). Votes are not counted until the owner sets up the vote counter in `tools/vote-api/`. Best picks on the site don't change. Phish would be added as a second band in the same tool.
- Codex: read "Notes for Codex" in `DEVELOPMENT.md` before changing song pages or the player.
- Desktop switch (published 2026-12-31 in pull request 14): on screens wider than a phone, the cards stay open by the owner's choice. The player gets the First / Last / Best switch, shown before anything plays, and song and show pages get a smaller logo and no site headline so the first card is in view.
- Tape shelf (published 2026-12-31 in pull request 13 so the owner can test it on a real iPhone; undo it if they don't like it): on phones, song pages show the three tapes stacked on one screen. Tap one to play it, a bar shows its length next to the others, and First / Last / Best buttons in the player switch between them and remember each tape's place. Notes, full show and links are behind Details. Wider screens are covered by the desktop switch above. Code: "tape shelf" in `app.js` and `style.css`. It takes the place of Codex's comparison panel (`codex/song-comparison`), which the owner decided against.
- To check: four songs whose "Longest" pick is shorter than their own first or last tape (Good Time Blues, Been All Around This World, You Ain't Woman Enough, Silver Threads And Golden Needles).
- Tape Deck redesign (Codex's design, Claude's playback and data): merged to `main` on 2026-12-30 in pull requests 3 and 4, for the unlisted page `/tape-deck/`. Details in `tape-deck/README.md`. The owner confirmed on a real iPhone that the lock screen works, the next song starts while locked, and it recovers from lost signal. Pull request 9 (merged 2026-12-30) removed the VU meters and added the Select-O-Matic nameplate; the owner confirmed the lock screen and nameplate on a real iPhone. Next: Codex handles the cassette's bolt art before the page is shared.
- GitHub Pages publishing stalled on 2026-12-30: jobs sat in the queue without starting. If a merge doesn't show up on the site, check the newest "pages build and deployment" run.

## Next

1. Search Console (waiting on the owner's screenshots): confirm `sitemap.xml` is submitted, then review the Queries and Pages reports.
2. "Radio" listening mode: the Tape Deck at `/tape-deck/` (noindex, not in the menus or sitemap). On the first mockup, the owner confirmed on a real iPhone that music keeps playing when locked (with the moving meter). No deck sound effects: tried and rejected. Next and back buttons confirmed on the iPhone lock screen. An addition, not a replacement; ties in Playlist mode and Mixtapes from the backlog.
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
