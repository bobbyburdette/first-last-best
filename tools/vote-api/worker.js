// Counts the weekly "best version" votes. Cloudflare Worker with a D1 database (binding DB). Setup: README.md here.
//   POST /vote     {band, song, pick, voter}   one vote per browser per song; voting again changes it
//   GET  /results  ?band=&song=                {total, picks: {"1981-03-14": 12, ...}}
// Keeps no names, emails or IP addresses. To slow ballot stuffing it keeps a scrambled, one-day code per connection and song.
const BALLOT = 'https://firstlastbest.com/vote/ballot.json';
const NEW_VOTERS_PER_DAY = 5; // per connection and song; people on the same wifi share one

let ballot = null, ballotAt = 0;
async function getBallot(env) {
  if (!ballot || Date.now() - ballotAt > 300000) {
    const r = await fetch(env.BALLOT || BALLOT);
    if (!r.ok) throw Error('ballot unavailable');
    ballot = await r.json(); ballotAt = Date.now();
  }
  return ballot;
}
const sha = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');

async function results(env, band, song) {
  const { results: rows } = await env.DB.prepare('SELECT pick, COUNT(*) AS n FROM votes WHERE band = ? AND song = ? GROUP BY pick').bind(band, song.id).all();
  const picks = Object.fromEntries(song.tapes.map(t => [t.date, 0]));
  for (const r of rows) if (r.pick in picks) picks[r.pick] = r.n;
  return { total: Object.values(picks).reduce((a, b) => a + b, 0), picks };
}

export default {
  async fetch(req, env) {
    const origin = env.ORIGIN || 'https://firstlastbest.com';
    const reply = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' } });
    if (req.method === 'OPTIONS') return reply(null, 204);
    try {
      const url = new URL(req.url), find = async (band, id) => (await getBallot(env)).songs.find(s => s.band === band && s.id === id);
      if (req.method === 'GET' && url.pathname === '/results') {
        const band = url.searchParams.get('band'), song = await find(band, url.searchParams.get('song'));
        return song ? reply(await results(env, band, song)) : reply({ error: 'unknown song' }, 404);
      }
      if (req.method === 'POST' && url.pathname === '/vote') {
        if (req.headers.get('Origin') !== origin) return reply({ error: 'wrong site' }, 403);
        const text = await req.text(); let v = null;
        try { v = text.length < 1000 ? JSON.parse(text) : null } catch {}
        if (!v || typeof v.voter !== 'string' || !/^[0-9a-f-]{36}$/.test(v.voter)) return reply({ error: 'bad vote' }, 400);
        const song = await find(v.band, v.song);
        if (!song || !song.tapes.some(t => t.date === v.pick)) return reply({ error: 'not on the ballot' }, 400);
        const day = new Date().toISOString().slice(0, 10);
        const voted = await env.DB.prepare('SELECT 1 AS x FROM votes WHERE band = ? AND song = ? AND voter = ?').bind(v.band, song.id, v.voter).first();
        if (!voted) {
          if (!env.SALT) throw Error('SALT is not set');
          const code = await sha([env.SALT, day, v.band, song.id, req.headers.get('CF-Connecting-IP') || ''].join('|'));
          await env.DB.prepare('DELETE FROM limits WHERE day < ?').bind(day).run();
          const row = await env.DB.prepare('INSERT INTO limits (code, day, n) VALUES (?, ?, 1) ON CONFLICT (code) DO UPDATE SET n = n + 1 RETURNING n').bind(code, day).first();
          if (row.n > NEW_VOTERS_PER_DAY) return reply({ error: 'too many votes from this connection today' }, 429);
        }
        await env.DB.prepare('INSERT INTO votes (band, song, voter, pick, day) VALUES (?, ?, ?, ?, ?) ON CONFLICT (band, song, voter) DO UPDATE SET pick = excluded.pick, day = excluded.day')
          .bind(v.band, song.id, v.voter, v.pick, day).run();
        return reply(await results(env, v.band, song));
      }
      return reply({ error: 'not found' }, 404);
    } catch (e) { console.error(e); return reply({ error: 'vote counter problem' }, 500) }
  },
};
