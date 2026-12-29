# First Last Best

**Start here:** read `STATUS.md` before anything else. It says what is live, in progress, next and decided, for this site and its sub-project The Vault (thevault.firstlastbest.com, repo `bobbyburdette/the-vault`). Before finishing a session that changed or decided anything, update it and its date. It is public: traffic numbers, growth plans and personal details go in `GROWTH.md` in the private archive repo instead.

Static site on GitHub Pages (deploys from `main`, custom domain firstlastbest.com). Hosting is GitHub Pages only: the old Netlify copy was deleted and unlinked from this repo (Nov 2026), so Netlify credit emails are not about this site. No build system: `index.html`, `app.js`, `style.css` and JSON data files are served as-is.

- Every song and show has a real page (`/song/<slug>/`, `/show/<YYYY-MM-DD>/`, `/this-day/`) generated from `index.html` by `tools/build_pages.py`. After changing `index.html`, `app.js`, `style.css`, `songs.json` or `shows.json`, bump the `?v=` cache-busting numbers and run `python3 tools/build_pages.py`, then commit the regenerated pages with the change. Never edit files under `song/` or `show/` by hand. Show setlists come from `data/setlists.json` (built by `tools/fetch_setlists.py`).
- Asset paths in `index.html` and data fetches in `app.js` must stay root-absolute (`/app.js`, `/songs.json`) because pages live in subfolders.
- Before pushing to `main`, run `node tools/smoke_test.js` (needs Playwright) and fix anything it flags.
- Data tools and the refresh routine are documented in `tools/README.md`.
- After shipping a data change, refresh the private archive repo (bobbyburdette/first-last-best-archive): `python3 tools/build_archive.py <its clone>`, then commit and push it. Never publish it as is; the public copy is `--public`.
