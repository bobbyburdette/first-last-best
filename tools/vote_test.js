// Checks the weekly vote: the page at /vote/ and the vote counter (tools/vote-api/worker.js) together, on a throwaway database.
//   NODE_PATH=$(npm root -g) node tools/vote_test.js     Needs Playwright and Node 22. No audio is downloaded.
const fs = require('fs'), path = require('path'), http = require('http'), { DatabaseSync } = require('node:sqlite');
const { chromium, devices } = require(process.env.PW || 'playwright');
const ROOT = path.resolve(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}${d ? ' - ' + d : ''}`); if (!ok) failed++ };
const ballot = JSON.parse(fs.readFileSync(path.join(ROOT, 'vote/ballot.json'))), song = ballot.songs[0], uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// D1 stand-in on SQLite
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync(path.join(__dirname, 'vote-api/schema.sql'), 'utf8'));
const DB = { prepare: q => { const s = sql.prepare(q); let a = []; return { bind(...x) { a = x; return this }, async all() { return { results: s.all(...a) } }, async first() { return s.get(...a) ?? null }, async run() { return s.run(...a) } } } };

// A short silent WAV stands in for every tape
const secs = 60, wav = Buffer.alloc(44 + secs * 8000, 128); wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(secs * 8000, 40);

(async () => {
  let api = true, B = '';
  const src = fs.readFileSync(path.join(__dirname, 'vote-api/worker.js'), 'utf8'), worker = (await import('data:text/javascript,' + encodeURIComponent(src))).default;
  const server = http.createServer(async (req, res) => {
    const u = req.url.split('?')[0];
    if (u.startsWith('/api/')) {
      if (!api) { res.writeHead(500); return res.end('{}') }
      const body = await new Promise(d => { let t = ''; req.on('data', x => t += x).on('end', () => d(t)) });
      const r = await worker.fetch(new Request(B + req.url.slice(4), { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined }), { DB, SALT: 'test', ORIGIN: B, BALLOT: B + '/vote/ballot.json' });
      res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(await r.text());
    }
    let f = path.join(ROOT, decodeURIComponent(u)); if (f.endsWith('/')) f += 'index.html';
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end() }
    let out = fs.readFileSync(f); if (u === '/vote/vote.js' && !req.headers.cookie) out = out.toString().replace("const API=''", "const API='/api'");
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(out);
  });
  await new Promise(r => server.listen(0, r)); B = `http://127.0.0.1:${server.address().port}`;

  const post = (v, ip = '1.1.1.1', origin = B) => worker.fetch(new Request(B + '/vote', { method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': ip }, body: JSON.stringify({ band: 'dead', song: song.id, ...v }) }), { DB, SALT: 'test', ORIGIN: B, BALLOT: B + '/vote/ballot.json' });
  const [x, y] = song.tapes.map(t => t.date);
  let r = await (await post({ pick: x, voter: uid(1) })).json(); check('counter: counts a vote', r.total === 1 && r.picks[x] === 1);
  r = await (await post({ pick: y, voter: uid(1) })).json(); check('counter: voting again changes the vote', r.total === 1 && r.picks[y] === 1 && r.picks[x] === 0);
  check('counter: refuses a show that is not on the ballot', (await post({ pick: '1999-01-01', voter: uid(2) })).status === 400);
  check('counter: refuses another band\'s ballot', (await post({ band: 'phish', pick: x, voter: uid(2) })).status === 400);
  check('counter: refuses other websites', (await post({ pick: x, voter: uid(2) }, '1.1.1.1', 'https://example.com')).status === 403);
  check('counter: refuses a made-up voter id', (await post({ pick: x, voter: 'bob' })).status === 400);
  const many = []; for (let i = 10; i < 17; i++) many.push((await post({ pick: x, voter: uid(i) }, '2.2.2.2')).status);
  check('counter: limits new voters per connection', many.join() === '200,200,200,200,200,429,429');
  const kept = JSON.stringify([sql.prepare('SELECT * FROM votes').all(), sql.prepare('SELECT * FROM limits').all()]); check('counter: stores no IP address', !kept.includes('2.2.2.2') && !kept.includes('1.1.1.1'));
  sql.exec('DELETE FROM votes; DELETE FROM limits');

  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), errors = [];
  const open = async (opt = {}, url = `/vote/?song=${song.id}`) => { const c = await browser.newContext({ ...devices['iPhone 13'], ...opt }); await c.route(/archive\.org|googleapis|gstatic/, q => /archive/.test(q.request().url()) ? q.fulfill({ contentType: 'audio/wav', body: wav }) : q.abort()); const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(B + url); await p.waitForSelector('#vote h1'); return p };
  try {
    const p = await open(), T = i => p.locator('.tape').nth(i);
    check('page: dates are hidden', !/19[6-9]\d/.test(await p.textContent('#vote')));
    check('page: no picking before listening', await T(0).locator('.pick').isDisabled() && await T(1).locator('.pick').isDisabled());
    check('page: fits the first screen', await p.evaluate(() => document.querySelectorAll('.pick')[1].getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth));
    await p.evaluate(() => players.forEach(p => p.a.playbackRate = 4)); // hurry the silent tapes along
    await T(0).locator('.tape-play').click(); await p.waitForFunction(() => players[0].heard >= 15);
    check('page: one tape heard is not enough', await T(0).locator('.pick').isDisabled());
    const at = await p.evaluate(() => players[0].a.currentTime); await T(1).locator('.tape-play').click(); await p.waitForFunction(() => players[1].heard >= 15);
    check('page: one tape at a time, and it keeps its place', await p.evaluate(t => players[0].a.paused && Math.abs(players[0].a.currentTime - t) < 2, at));
    await T(1).locator('.pick').click(); check('page: the winner meets the third tape', /Tape B won/.test(await p.textContent('#vote')) && (await p.locator('.tape-play b').allTextContents()).join() === 'Tape B,Tape C');
    await p.evaluate(() => players[2].a.playbackRate = 4); await T(1).locator('.tape-play').click(); await p.waitForFunction(() => players[2].heard >= 15); const want = await p.evaluate(() => tape(2).date);
    await T(1).locator('.pick').click(); await p.waitForFunction(() => /vote is in/.test(document.querySelector('.box')?.textContent));
    check('page: the vote is counted', sql.prepare('SELECT pick FROM votes').all().map(v => v.pick).join() === want);
    check('page: dates revealed, totals held back', /19[6-9]\d/.test(await p.textContent('#vote')) && !(await p.textContent('#vote')).includes('%'));
    await p.reload(); await p.waitForSelector('.row'); check('page: remembers the vote', (await p.locator('.row.mine').count()) === 1);
    for (let i = 20; i < 32; i++) await post({ pick: x, voter: uid(i) }, '3.3.3.' + i);
    await p.reload(); await p.waitForFunction(() => document.querySelector('.row')?.textContent.includes('%')); check('page: totals after ten votes', /13 votes/.test(await p.textContent('.top')));
    await p.click('#again'); await p.click('#dates'); await T(0).locator('.pick').click(); await T(0).locator('.pick').click(); await p.waitForFunction(() => /vote is in/.test(document.querySelector('.box')?.textContent));
    check('page: changing a vote does not add one', sql.prepare('SELECT COUNT(*) AS n FROM votes').get().n === 13);
    const q = await open(); api = false; await q.click('#dates'); await q.locator('.pick').first().click(); await q.locator('.pick').first().click(); await q.waitForSelector('#retry');
    api = true; await q.click('#retry'); await q.waitForFunction(() => /vote is in/.test(document.querySelector('.box')?.textContent)); check('page: a failed vote can be sent again', sql.prepare('SELECT COUNT(*) AS n FROM votes').get().n === 14);
    const s = await open({ extraHTTPHeaders: { cookie: 'noapi=1' } }); await s.click('#dates'); await s.locator('.pick').first().click(); await s.locator('.pick').first().click();
    check('page: says so when votes are not counted', /isn’t being counted yet/.test(await s.textContent('.box')));
  } catch (e) { check('run', false, e.message.split('\n')[0]) }
  check('no page errors', !errors.length, errors.join(' / ')); await browser.close(); server.close();
  console.log(failed ? `${failed} failed` : 'All checks passed'); process.exit(failed ? 1 : 0);
})();
