# Vote counter

The site is static, so the weekly vote at `/vote/` needs this small Cloudflare Worker and database to count picks.
Until it's set up, `API` in `vote/vote.js` is empty: the page works, but each pick is saved only on the visitor's device and the page says so.

Setup, once, in the owner's Cloudflare account:

1. `npx wrangler d1 create flb-vote`, then put the id it prints in `wrangler.toml`.
2. `npx wrangler d1 execute flb-vote --remote --file schema.sql`
3. `npx wrangler deploy`
4. `npx wrangler secret put SALT`, with a long random value. Never commit it.
5. Put the Worker's address in `API` in `vote/vote.js`, and allow it in any content policy.

What it stores: band, song, pick, day, and a random id made by the browser. No names, emails or IP addresses. To slow ballot stuffing, it also keeps a scrambled code per connection and song for one day, made with `SALT`.

Test it, along with the page: `NODE_PATH=$(npm root -g) node tools/vote_test.js`
