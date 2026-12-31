// Click through the whole site in a headless phone browser and report anything broken.
//
//   node tools/smoke_test.js
//
// Serves the repo locally (with 404.html for unknown paths, like GitHub Pages), blocks archive.org so no
// audio downloads, and exits 1 on a failed check, a page error or a missing local file. Needs Playwright
// (npm i -g playwright, or set PW to its path). Run it before every push to main.
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium, devices } = require(process.env.PW || 'playwright');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.xml': 'application/xml', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end(fs.readFileSync(path.join(ROOT, '404.html'))); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!ok) failed++; };

server.listen(0, async () => {
  const B = `http://127.0.0.1:${server.address().port}`, errors = [], missing = [];
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://archive.org/**', r => r.abort());
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => errors.push(e.message));
  p.on('response', r => { if (r.url().startsWith(B) && r.status() >= 400 && !/\/(song|show|day)\/nope/.test(r.url())) missing.push(r.status() + ' ' + r.url()); });
  const at = () => new URL(p.url()).pathname, h2 = () => p.textContent('#detail .detail-title'), wait = (ms = 900) => p.waitForTimeout(ms);
  const go = async url => { await p.goto(B + url); await wait(1500); };

  try {
    await go('/'); check('home opens a song', (await h2()).length > 0 && at() === '/');
    check('home on a phone: a featured song and its three tapes on the first screen', await p.evaluate(() => document.querySelectorAll('.shelf-hit').length === 3 && document.querySelector('.tape.best .shelf').getBoundingClientRect().bottom <= innerHeight && document.querySelector('.feat').offsetHeight > 0));
    const feat = () => p.textContent('.feat h2 span'), f1 = await feat(); await p.click('.feat button'); await wait(300);
    const f2 = await feat(); check('home: Another song', f2 !== f1 && at() === '/');
    check('home: every featured song has three tapes', await p.evaluate(() => FEATURED.every(n => { const s = songs.find(x => x.name === n); return s && ['first', 'last', 'best'].every(k => playable(s[k])) && new Set(['first', 'last', 'best'].map(k => s[k].date)).size === 3 })));
    await p.click('.feat a'); await wait(); check('home: song name opens its page', (await h2()) === f2 && at().startsWith('/song/'));
    await p.goBack(); await wait(); check('home: back to the same featured song', (await feat()) === f2 && at() === '/');
    await p.fill('#search', 'pittsburgh'); await wait(500); check('home: search results come into view', await p.evaluate(() => { const r = document.querySelector('.show-button').getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight / 2 }));
    await p.fill('#search', ''); await wait(200);
    await p.click('.home-day'); await wait(); check('home: this day', at() === '/this-day/');
    await go('/song/dark-star/'); check('song page', (await h2()) === 'Dark Star' && at() === '/song/dark-star/');
    check('song page on a phone starts with the song', await p.evaluate(() => document.querySelector('#detail .detail-title').getBoundingClientRect().top < 300 && !document.querySelector('#songs').offsetHeight));
    check('one headline: the song', await p.evaluate(() => [...document.querySelectorAll('h1')].map(e => e.textContent).join() === 'Dark Star'));
    await p.click('#list-toggle'); await p.click('.song-button[data-song="Bertha"]'); await wait();
    check('pick a song from the list', (await h2()) === 'Bertha' && at() === '/song/bertha/');
    await p.click('#this-day'); await wait(); check('this day', at() === '/this-day/');
    await p.goBack(); await wait(); check('back from this day', (await h2()) === 'Bertha');

    await go('/day/10-31/'); check('day page', (await h2()) === 'October 31' && (await p.locator('.day-show').count()) > 5);
    await p.waitForSelector('#day-played'); check('songs played on this day', (await p.locator('.dp-chip:visible').count()) === 18 && (await p.locator('#dp-more').count()) === 1);
    await p.click('[data-day-step="1"]'); await wait(); check('next day', at() === '/day/11-01/');
    await p.fill('#day-pick', '2024-02-29'); await p.dispatchEvent('#day-pick', 'change'); await wait();
    check('pick a day (Feb 29)', at() === '/day/02-29/' && (await h2()) === 'February 29');


    await go('/song/dark-star/'); await p.waitForSelector('#plays:not([hidden])');
    check('every time they played it', (await p.locator('.py').count()) > 10 && (await p.locator('.py-chip.is-bust').count()) > 0);
    await p.click('#history-jump'); await wait(800);
    check('History jumps to every time they played it', await p.evaluate(() => Math.abs(document.querySelector('#plays').getBoundingClientRect().top) < 120));
    await p.click('.plays-long'); await wait(1200); check('longest tape track opens its show', at() === '/show/1973-12-06/');

    await go('/show/1977-05-08/');
    check('show page', (await p.locator('.tk-a-venue').textContent()).includes('Barton Hall'));
    await p.waitForSelector('.sl-row'); check('setlist with sets', (await p.locator('.sl-set').count()) >= 2);
    await p.locator('.sl-play', { hasText: 'Fire On The Mountain' }).click(); await wait(500);
    check('tap a setlist song plays it', (await p.locator('.sl-row.is-playing .sl-name').allTextContents()).some(t => t.includes('Fire')));
    await go('/show/1976-10-09/'); await p.waitForSelector('.sl-row');
    check('multi-tape setlist', (await p.locator('.sl-src').count()) > 0 && (await p.locator('.sl-row.is-missing').count()) === 0);

    await go('/song/dark-star/'); await p.click('.tape.best .shelf-more'); await p.locator('.tape.best [data-play-show]').click(); await wait(1200);
    check('Play Full Show goes to the show page', at() === '/show/1972-08-27/' && (await p.textContent('#now-type')) === 'FULL SHOW · 8.27.72'
      && (await p.getAttribute('#now-type', 'href')) === '/show/1972-08-27/');
    await p.goBack(); await wait(); check('back from show', (await h2()) === 'Dark Star');

    await go('/'); await p.fill('#search', '7/7/89'); await wait(600); await p.press('#search', 'Enter'); await wait();
    check('search by date', at() === '/show/1989-07-07/');
    await p.fill('#search', 'pittsburgh'); await wait(600); check('search by city', (await p.locator('.show-button').count()) > 5);

    await go('/song/dark-star/');
    check('tape shelf: all three tapes fit on the first screen', await p.evaluate(() => document.querySelectorAll('.shelf-hit').length === 3 && document.querySelector('.tape.best .shelf').getBoundingClientRect().bottom < innerHeight));
    await p.click('.tape.last .shelf-hit'); await wait(300);
    check('tape shelf: tap a tape, switch in the player', (await p.locator('.shelf-switch button:visible').count()) === 3 && (await p.getAttribute('.shelf-switch .last', 'aria-pressed')) === 'true');
    await p.click('.shelf-switch .first'); await wait(300);
    check('tape shelf: switch to another tape', (await p.getAttribute('.shelf-switch .first', 'aria-pressed')) === 'true' && (await p.getAttribute('#audio', 'src')).includes('gd68-01-17'));

    await go('/song/slipknot/'); check('song with a Longest card', (await h2()) === 'Slipknot!' && (await p.textContent('.tape.best .tape-band-title')).includes('The Longest'));
    await go('/song/bertha/'); check('song credits and lyrics link', (await p.textContent('.song-credits')).includes('Robert Hunter') && (await p.getAttribute('a[aria-label="Lyrics on dead.net"]', 'href')) === 'https://www.dead.net/song/bertha');

    await go('/#Bertha'); check('old #song link', at() === '/song/bertha/');
    await go('/#show-1989-07-07'); check('old #show link', at() === '/show/1989-07-07/');
    await go('/#this-day'); check('old #this-day link', at() === '/this-day/');
    await go('/song/nope/'); check('unknown page falls back home', at() === '/');

    const wide = await browser.newContext({ viewport: { width: 1280, height: 800 } }), w = await wide.newPage();
    w.on('pageerror', e => errors.push(e.message));
    await wide.route('https://archive.org/**', r => r.abort()); await wide.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await w.goto(B + '/song/dark-star/'); await w.waitForTimeout(1500);
    check('desktop: cards stay open, first one in view', (await w.locator('.tape .tape-actions [data-play]:visible').count()) === 3 && (await w.locator('.shelf-hit:visible').count()) === 0
      && await w.evaluate(() => document.querySelector('.tape.first').getBoundingClientRect().top < 420));
    check('desktop: switch shows before anything plays', (await w.locator('.shelf-switch button:visible').count()) === 3 && (await w.locator('.shelf-switch [aria-pressed=true]').count()) === 0);
    await w.goto(B + '/show/1977-05-08/'); await w.waitForTimeout(1500);
    check('desktop: no switch on a show page', (await w.locator('.shelf-switch button:visible').count()) === 0);
    await w.goto(B + '/song/dark-star/'); await w.waitForTimeout(1500);
    await w.locator('.tape.best .tape-actions [data-play]').click(); await w.waitForTimeout(300); await w.click('.shelf-switch .first'); await w.waitForTimeout(300);
    check('desktop: switch tapes from the player', (await w.getAttribute('.shelf-switch .first', 'aria-pressed')) === 'true' && (await w.getAttribute('#audio', 'src')).includes('gd68-01-17'));

    const nojs = await browser.newContext({ javaScriptEnabled: false }), q = await nojs.newPage();
    await q.goto(B + '/song/dark-star/');
    check('readable without JavaScript', (await q.textContent('#detail')).includes('first played Dark Star'));
    await q.goto(B + '/day/10-31/'); check('day page readable without JavaScript', (await q.textContent('#detail')).includes('12 shows'));
  } catch (e) { check('run', false, e.message.split('\n')[0]); }

  check('no page errors', !errors.length, errors.slice(0, 3).join(' / '));
  check('no missing files', !missing.length, missing.slice(0, 3).join(' / '));
  await browser.close(); server.close();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
});
