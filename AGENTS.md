# First Last Best: instructions for coding agents

Read these before doing anything, in this order:

1. `STATUS.md`: what is live, in progress, next and decided.
2. `DEVELOPMENT.md`: who owns what, the workflow, architecture, release steps and known issues.
3. `CLAUDE.md`: project rules. They apply to every agent, not only Claude. If it disagrees with `DEVELOPMENT.md` about workflow, `DEVELOPMENT.md` wins.

The rules that matter most:

- Fetch first. Work on your own branch (`codex/<topic>` or `claude/<topic>`), push early and open a draft pull request.
- **Merging or pushing to `main` deploys the live site.** Only with the owner's explicit approval.
- Never edit files under `song/`, `show/`, `day/` or `this-day/` by hand. `tools/build_pages.py` generates them. Leave regenerated pages and `?v=` bumps out of feature branches; the release does them once.
- Song slugs and show URLs must not change. The Vault links to them.
- Keep existing features working unless the owner asks otherwise. `node tools/smoke_test.js` must pass before a release.
- This repo is public. No keys, traffic numbers, business plans or personal details.
- Never scrape JerryBase, copy lyrics or copy audio from archive.org.
- Update `STATUS.md` when you change or decide something.
