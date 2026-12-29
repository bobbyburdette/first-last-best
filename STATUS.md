# Status

Where the project stands. Read this first in any session; update it before finishing one. This file is public (GitHub Pages serves it), so no traffic numbers, growth plans or personal details here. Those go in `GROWTH.md` in the private archive repo.

_Updated 2026-12-29_

## The pieces

| Piece | Where | Repo |
|---|---|---|
| First Last Best (main project) | firstlastbest.com | `first-last-best` |
| The Vault (sub-project: collection tracker) | thevault.firstlastbest.com | `the-vault` (public), `the-vault-data` (private sync data) |
| Archive (private: data tables, idea backlog, growth notes) | not published | `first-last-best-archive` |

The repos stay separate on purpose: each site deploys from its own `main`. The Vault's track lists link to song and show pages here, so changing song slugs or show URLs breaks links there.

## Live

- **First Last Best:** last site change 2026-12-08 (venue names, song history heading, live song count).
- **The Vault:** last change 2026-12-26 (Vintage Dead added to Bootlegs). All labels on the 36 Dead singles checked against deaddisc.
- **Search:** verified with Google by DNS record at IONOS. Bing and others are told about changes by `tools/indexnow.py`.

## In progress

- Nothing half-built in either site.

## Next

1. Search Console: confirm `sitemap.xml` is submitted, then review the Queries and Pages reports.
2. Official releases on show pages ([issue 1](https://github.com/bobbyburdette/first-last-best/issues/1)).

Longer list of ideas: `BACKLOG.md` in the archive repo.

## Decided

- Hosting is GitHub Pages only (Nov 2026).
- No bootleg links or lists on show pages (issue 1).
- JerryBase wins on what counts as a show, unless `data/rulings.json` says otherwise. Never scrape JerryBase.
- The Vault is a sub-project of First Last Best, in its own repo (2026-12-29).
