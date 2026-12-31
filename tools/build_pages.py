"""Write a crawlable page for every song and show, plus sitemap.xml, 404.html and
deck.json (the Tape Deck's picks).

Each page is index.html with its own title, description, structured data and a plain-text
summary of the answer (first, last and best versions), so search engines and AI crawlers that
don't run JavaScript can read it. The app replaces the summary as soon as it loads.

    python3 tools/build_pages.py          # rebuild everything
    python3 tools/build_pages.py --check  # exit 1 if any page is out of date

Run it after any change to index.html, app.js, style.css, songs.json or shows.json.
"""
import argparse
import datetime
import html
import json
import re
import shutil
import sys

import flb
import rulings
from fetch_setlists import OUT as SETLISTS, title_key

SITE = 'https://firstlastbest.com'
TEMPLATE = flb.ROOT / 'index.html'
KIND = {'first': 'First time played live', 'last': 'Last time played', 'best': 'Top-voted version on HeadyVersion'}


def esc(v):
    return html.escape(str(v), quote=True)


def slug(name):
    n = re.sub(r"['’.]", '', name.lower().replace('&', ' and '))
    return re.sub(r'[^a-z0-9]+', '-', n).strip('-')


def dt(d):
    return datetime.date.fromisoformat(d)


def long_date(d):
    x = dt(d)
    return f'{x:%B} {x.day}, {x.year}'


def short_date(d):
    x = dt(d)
    return f'{x.month}/{x.day}/{x:%y}'


def place(p):
    loc = (p.get('venue') or '').split(' - ')
    return p.get('venueName') or loc[0], p.get('city') or ', '.join(loc[1:])


def where(venue, city):
    return f'{venue} in {city}' if city else venue


def song_url(s):
    return f'/song/{slug(s["name"])}/'


def show_url(d):
    return f'/show/{d}/'


def venue_key(v, c):
    city = re.sub(r'[^a-z0-9]', '', (c or '').split(',')[0].lower())
    k = re.sub(r'[^a-z0-9]', '', re.split(r' - |,|\(', v or '')[0].lower().replace('theatre', 'theater'))
    for a, b in ((r'johnfkennedy', 'jfk'), (r'oaklandalamedacounty|alamedacounty', 'oakland'),
                 (r'henryjkaiser(conventioncenter|auditorium)', 'kaiser'), (r'^the', ''), (r'(earlyshow|lateshow)$', '')):
        k = re.sub(a, b, k)
    if city and k != city and k.startswith(city):
        k = k[len(city):]
    return city + '|' + k


# ---------- data ----------

def pick_on(song, k):
    """The pick as it happened: a documented first/last (no tape) counts on its own date."""
    p = song.get(k) or {}
    d = p.get('documented') if k != 'best' else None
    if not d:
        return p
    parts = d['venue'].split(', ')
    return {'date': d['date'], 'venue': ', '.join(parts[:-2]) + ' - ' + ', '.join(parts[-2:]) if len(parts) >= 3 else d['venue']}


def kind(song, k):
    """How a pick is described: a song only ever teased gets 'First tease' / 'Last tease'."""
    if k != 'best' and rulings.song_rule(song['name']).get('label') == 'tease':
        return f'{k.title()} time teased'
    return KIND[k]


def is_longest(song, k):
    """The third card of a song without enough HeadyVersion votes is its longest tape, never called Best."""
    return k == 'best' and (song.get('best') or {}).get('sourceType') == 'longest'


def build_shows(songs):
    by_date = {s['d']: {**s, 'picks': []} for s in flb.load_shows()}
    for song in songs:
        for k in ('first', 'last', 'best'):
            p = pick_on(song, k)
            if not p.get('date') or is_longest(song, k):
                continue
            if p['date'] not in by_date:
                v, c = place(p)
                by_date[p['date']] = {'d': p['date'], 'v': v, 'c': c, 'id': p.get('identifier'), 'picks': []}
            by_date[p['date']]['picks'].append((song, k))
    for song in songs:  # a documented first/last with no tape keeps its show page
        for k in ('first', 'last'):
            d = ((song.get(k) or {}).get('documented') or {})
            if d.get('date') and d['date'] not in by_date:
                v, c = (d['venue'].rsplit(', ', 2)[0], ', '.join(d['venue'].rsplit(', ', 2)[1:])) if d['venue'].count(',') >= 2 else (d['venue'], '')
                by_date[d['date']] = {'d': d['date'], 'v': v, 'c': c, 'id': None, 'picks': []}
    shows = sorted(by_date.values(), key=lambda s: s['d'])
    for s in shows:
        s['picks'].sort(key=lambda x: (['first', 'last', 'best'].index(x[1]), x[0]['name']))
        s['vk'] = venue_key(s['v'], s['c'])
    return shows


# ---------- page content ----------

def show_link(d, text=None):
    return f'<a href="{show_url(d)}">{esc(text or long_date(d))}</a>'


def track_secs(sl, rows, i, keys):
    """Length of the song's tape track, only when that track holds this song alone (not shared with a segue)."""
    idx = rows[i][1]
    if idx < 0 or not sl.get('id') or idx >= len(sl.get('tracks', [])):
        return 0
    if i + 1 < len(rows) and rows[i + 1][1] == -1:
        return 0
    tr = sl['tracks'][idx]
    if title_key(tr[1]) not in keys or sum(title_key(r[0]) in keys for r in rows) > 1:  # a sandwich's track holds more
        return 0
    try:
        parts = [int(float(x)) for x in str(tr[2]).split(':')]
    except (ValueError, IndexError):
        return 0
    return sum(v * 60 ** n for n, v in enumerate(reversed(parts)))


def song_plays(song, setlists):
    """Every show in the setlist data where the song was played: [[date, on tape (1/0), track seconds (0 if
    unknown), shows since the last time (0 the first time)], ...], plus the songs that most often came next.
    Sequences are left out (their parts have their own pages)."""
    if song.get('kind') == 'sequence':
        return None
    keys = {title_key(n) for n in [song['name'], *song.get('aliases', [])]}
    rule = rulings.song_rule(song['name'])
    plays, after, last = [], {}, None
    # Shows that don't count (not a public Grateful Dead concert, or a ruling) are left out entirely; a song only
    # The SetList Program lists, with no tape, is kept as 'u' (unconfirmed) and not counted. JerryBase wins.
    for n, (date, sl) in enumerate(sorted(rulings.counted_setlists(setlists).items())):
        rows = [r for _, rs in sl['sets'] for r in rs]
        hit = next((i for i, r in enumerate(rows) if title_key(r[0]) in keys), None)
        if hit is None:
            continue
        if date in rule.get('jams', []):  # a ruling: only a jam inside other songs that night; shown, not counted
            plays.append([date, 0, 0, 0, 'j'])
            continue
        if (rule.get('first') and date < rule['first']) or (rule.get('last') and date > rule['last']):
            continue
        if rulings.play_status(sl, rows[hit], title_key(rows[hit][0])):
            plays.append([date, 0, 0, 0, 'u'])
            continue
        plays.append([date, int(rows[hit][1] >= 0 and bool(sl.get('id'))), track_secs(sl, rows, hit, keys),
                      0 if last is None else n - last] + (['t'] if rule.get('label') == 'tease' else []))
        last = n
        if hit + 1 < len(rows) and title_key(rows[hit + 1][0]) not in keys:
            after[rows[hit + 1][0]] = after.get(rows[hit + 1][0], 0) + 1
    if not plays:
        return None
    # Until a person settles where sources disagree, the song's First and Last stay in its history too
    have = {p[0] for p in plays}
    for k in ('first', 'last'):
        pk = song.get(k) or {}
        u = pk.get('unconfirmed') or {}
        if u.get('date') and u['date'] not in have:
            plays.append([u['date'], 0, 0, 0, 'u'])
            have.add(u['date'])
        doc = pk.get('documented') or {}
        for d, taped in ((pk.get('date'), bool(pk.get('audio'))), (doc.get('date'), False)):
            if d and d not in have:
                # a First/Last only The SetList Program has, with no tape, is unconfirmed like any other such date
                unconfirmed = not taped and 'setlists.net' in (doc.get('url') or pk.get('source') or '') and d == (doc.get('date') or pk.get('date'))
                plays.append([d, int(taped), 0, 0] + (['u'] if unconfirmed else []))
                have.add(d)
    plays.sort()
    return {'plays': plays, 'next': sorted(after.items(), key=lambda x: -x[1])[:3]}


def day_played(setlists, songs):
    """For each MM-DD: the songs with a page that were played on that date in any year, most often first."""
    by_key = {}
    for s in songs:
        if s.get('kind') != 'sequence':
            for n in [s['name'], *s.get('aliases', [])]:
                by_key.setdefault(title_key(n), s['name'])
    out = {}
    for date, sl in rulings.counted_setlists(setlists).items():
        seen = {by_key[k] for _, rs in sl['sets'] for r in rs
                if (k := title_key(r[0])) in by_key and not rulings.play_status(sl, r, k)
                and date not in rulings.song_rule(by_key[k]).get('jams', [])}
        for name in seen:
            out.setdefault(date[5:], {}).setdefault(name, []).append(date[:4])
    return {md: sorted(([n, sorted(ys)] for n, ys in v.items()), key=lambda x: (-len(x[1]), x[0])) for md, v in out.items()}


def counted(data):
    return [p for p in data['plays'] if len(p) < 5]


def plays_html(name, data):
    by_year = {}
    for d, *_ in counted(data):
        by_year.setdefault(d[:4], []).append(d)
    unconfirmed = [p[0] for p in data['plays'] if len(p) > 4 and p[4] == 'u']
    jams = [p[0] for p in data['plays'] if len(p) > 4 and p[4] == 'j']
    teases = [p[0] for p in data['plays'] if len(p) > 4 and p[4] == 't']
    if teases:
        return (f'<h3>Every time they teased it</h3><p>{esc(name)} was never played as a full song. The band teased it '
                f'{len(teases)} times, from {teases[0][:4]} to {teases[-1][:4]}; teases don’t count as plays: '
                + ', '.join(show_link(d, short_date(d)) for d in teases) + '.</p>')
    if not by_year:
        return ''
    top = max(by_year.items(), key=lambda kv: len(kv[1]))
    n = len(counted(data))
    first_y, last_y = counted(data)[0][0][:4], counted(data)[-1][0][:4]
    out = [f'<h3>Every {esc(name)}</h3><p class="plays-sub">{n} {"show" if n == 1 else "shows"}, '
           f'{first_y if first_y == last_y else first_y + " to " + last_y}</p>'
           f'<p>In the setlists on this site, the Grateful Dead played {esc(name)} '
           f'{n} {"time" if n == 1 else "times"}, from {counted(data)[0][0][:4]} to {counted(data)[-1][0][:4]}. '
           f'They played it most in {top[0]} ({len(top[1])} {"time" if len(top[1]) == 1 else "times"}).</p>']
    out += [f'<p><strong>{y}</strong> ({len(ds)}): ' + ', '.join(show_link(d, short_date(d)) for d in ds) + '</p>'
            for y, ds in by_year.items()]
    if unconfirmed:
        out.append('<p>Unconfirmed, not counted: ' + ', '.join(short_date(d) for d in unconfirmed)
                   + '. Only The SetList Program lists these, and no tape has them.</p>')
    if jams:
        out.append(f'<p>Also played as a jam inside other songs {len(jams)} {"time" if len(jams) == 1 else "times"}, not counted: '
                   + ', '.join(show_link(d, short_date(d)) for d in jams) + '.</p>')
    return ''.join(out)


def song_page(song, plays=None):
    name = song['name']
    f, l, b = (song.get(k) or {} for k in ('first', 'last', 'best'))
    lines, desc = [], []
    fd = f.get('documented')
    if fd:
        desc.append(f'first played {short_date(fd["date"])} at {fd["venue"].split(", ")[0]}')
        v, c = place(f)
        lines.append(('First time played', f'The Grateful Dead first played {esc(name)} live on {show_link(fd["date"])} at '
                      f'{esc(fd["venue"])}, per {esc(fd.get("source", "the setlist sources"))}. No surviving tape of that show has it; the '
                      f'earliest surviving tape is {show_link(f["date"])} at {esc(where(v, c))}.'))
    elif f.get('date'):
        v, c = place(f)
        lines.append(('First time played', f'The Grateful Dead first played {esc(name)} live on '
                      f'{show_link(f["date"])} at {esc(where(v, c))}.'))
        desc.append(f'first played {short_date(f["date"])} at {v}')
    else:
        lines.append(('First time played', 'There is no verified date for the first live performance.'))
    ld_ = l.get('documented')
    if ld_:
        v, c = place(l)
        lines.append(('Last time played', f'The last time they played it was {show_link(ld_["date"])} at {esc(ld_["venue"])}, '
                      f'per {esc(ld_.get("source", "the setlist sources"))}. No surviving tape of that show has it; the latest '
                      f'surviving tape is {show_link(l["date"])} at {esc(where(v, c))}.'))
        desc.append(f'last played {short_date(ld_["date"])}')
    elif l.get('date'):
        v, c = place(l)
        lines.append(('Last time played', f'The last time they played it was {show_link(l["date"])} '
                      f'at {esc(where(v, c))}.'))
        desc.append(f'last played {short_date(l["date"])}')
    else:
        lines.append(('Last time played', 'There is no verified date for the last live performance.'))
    for k, (head, word) in {'first': ('First time played', 'earlier'), 'last': ('Last time played', 'later')}.items():
        u = (song.get(k) or {}).get('unconfirmed')
        if u:
            i = next(i for i, (h, _) in enumerate(lines) if h == head)
            lines[i] = (head, lines[i][1] + f' The SetList Program lists an {word} performance, {short_date(u["date"])} at '
                        f'{esc(u["venue"])}, but no tape has it and JerryBase doesn’t list it, so it isn’t counted.')
    if rulings.song_rule(name).get('label') == 'tease':
        lines = [(h.replace(' time played', ' tease'), x.replace('first played', 'first teased').replace(
                  'last time they played it', 'last time they teased it') + (' They never played it as a full song, and teases '
                  'don’t count as plays.' if h.startswith('Last') else '')) if h in ('First time played', 'Last time played') else (h, x)
                 for h, x in lines]
        desc = [x.replace('first played', 'first teased').replace('last played', 'last teased') for x in desc]
    if b.get('date') and is_longest(song, 'best'):
        v, c = place(b)
        lines.append(('Longest version', f'There aren’t enough HeadyVersion votes yet to name a fan favorite. '
                      f'The longest version on tape is {show_link(b["date"])} at {esc(where(v, c))} ({esc(b.get("duration", ""))}).'))
        desc.append(f'longest version from {short_date(b["date"])}')
    elif b.get('date'):
        v, c = place(b)
        votes = f', with {b["votes"]} votes' if b.get('votes') else ''
        when = f' (as of {dt(b["checkedAt"]):%B %Y})' if b.get('checkedAt') else ''
        text = (f'The top-voted version on HeadyVersion is {show_link(b["date"])} at '
                f'{esc(where(v, c))}{votes}{when}.')
        runners = [r for r in b.get('runnersUp') or [] if r.get('date')]
        if runners:
            text += ' Next in the voting: ' + ' and '.join(
                f'{show_link(r["date"], short_date(r["date"]))} ({r["votes"]} votes)' for r in runners) + '.'
        lines.append(('Best version', text))
        desc.append(f'fan-favorite version from {short_date(b["date"])}')
    cr = song.get('credits') or {}
    if cr.get('writers'):
        rel = cr.get('release', '')
        lines.insert(0, ('Who wrote it', f'{esc(name)} was written by {esc(cr["writers"].replace(" / ", ", "))}.'
                         + (f' It was first released on {esc(rel)}.' if rel else '')))
    if song.get('lyrics'):
        lines.append(('Lyrics', f'Read the lyrics to {esc(name)} on <a href="{esc(song["lyrics"])}">dead.net</a>, the band’s official site.'))
    n = len(counted(plays)) if plays else 0
    count = (f' In the setlists on this site, they played it {n} {"time" if n == 1 else "times"}, '
             f'{counted(plays)[0][0][:4]} to {counted(plays)[-1][0][:4]}.') if n else ''
    body = (f'<div class="seo-summary"><p class="song-kicker">THE GRATEFUL DEAD</p><h1 class="detail-title">{esc(name)}</h1>'
            f'<p>The first, last and best live versions of {esc(name)} by the Grateful Dead, '
            f'with free recordings from the Internet Archive.{count}</p>'
            + ''.join(f'<h3>{h}</h3><p>{t}</p>' for h, t in lines) + (plays_html(name, plays) if plays else '') + '</div>')
    description = f'{name} by the Grateful Dead: ' + ', '.join(desc) + '. Stream all three free.'
    ld = {'@context': 'https://schema.org', '@type': 'MusicComposition', 'name': name,
          'url': SITE + song_url(song), 'description': description}
    if cr.get('writers'):
        ld['composer'] = [{'@type': 'Person', 'name': w.strip()} for w in cr['writers'].split('/')
                          if w.strip() and w.strip() not in ('Traditional', 'Grateful Dead')]
    if f.get('date'):
        v, c = place(f)
        ld['firstPerformance'] = event_ld(f['date'], v, c)
    return {'path': song_url(song), 'title': f'{name}: First, Last & Best Grateful Dead Versions',
            'description': description, 'body': body, 'ld': ld, 'files': {'plays.json': plays} if plays else {}}


def event_ld(d, v, c):
    loc = {'@type': 'Place', 'name': v}
    if c:
        loc['address'] = {'@type': 'PostalAddress', 'addressLocality': c}
    band = {'@type': 'MusicGroup', 'name': 'Grateful Dead', 'url': 'https://www.dead.net/'}
    # Past concerts: no ticket offers (inventing one would be false data); Google lists that as a non-critical warning.
    return {'@type': 'MusicEvent', 'name': f'Grateful Dead at {v}', 'startDate': d, 'endDate': d,
            'eventStatus': 'https://schema.org/EventScheduled',
            'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode',
            'location': loc, 'performer': band, 'organizer': band, 'image': f'{SITE}/og-image.jpg'}


def setlist_html(sl, song_by_key):
    out = []
    for name, rows in sl['sets']:
        parts = []
        for i, (title, _, seg) in enumerate(rows):
            song = song_by_key.get(title_key(title))
            parts.append((f'<a href="{song_url(song)}">{esc(title)}</a>' if song else esc(title))
                         + ((' &gt; ' if seg else ', ') if i + 1 < len(rows) else ''))
        out.append(f'<p>{"<strong>" + esc(name) + ":</strong> " if name else ""}{"".join(parts)}</p>')
    return '<h3>Setlist</h3>' + ''.join(out)


def show_page(show, prev, nxt, same_venue, sl, song_by_key, alt=None):
    d, v, c = show['d'], show['v'], show['c']
    picks = show['picks']
    if picks:
        items = ''.join(f'<li><a href="{song_url(s)}">{esc(s["name"])}</a>: {kind(s, k)}</li>' for s, k in picks)
        part = f'<h3>First, Last and Best from this show</h3><ul>{items}</ul>'
        names = [s.get('short') or s['name'] for s, _ in picks]
        tail = names[0] if len(names) == 1 else ', '.join(names[:3]) + (f' and {len(names) - 3} more' if len(names) > 3 else '')
        description = (f'Grateful Dead at {where(v, c)} on {long_date(d)}. '
                       f'First, Last or Best versions from this show: {tail}. Stream the full show free.')
    else:
        part = '<p>None of the First, Last or Best versions on this site come from this show.</p>'
        description = f"Stream the Grateful Dead's {long_date(d)} show at {where(v, c)}, free from the Internet Archive."
    rec = (f'<p>Full recording: <a href="https://archive.org/details/{esc(show["id"])}">Internet Archive</a>.</p>'
           if show.get('id') else '')
    also = (f'<h3>More shows at {esc(v)}</h3><p>' + ', '.join(show_link(x['d'], short_date(x['d'])) for x in same_venue) + '</p>'
            if same_venue else '')
    nav = ' · '.join(x for x in (prev and f'Previous show: {show_link(prev["d"])}', nxt and f'Next show: {show_link(nxt["d"])}') if x)
    played = [t for _, rows in (sl or {}).get('sets', []) for t, _, _ in rows]
    if played:
        opener = ', '.join(played[:3])
        description = (f'Grateful Dead setlist for {long_date(d)} at {where(v, c)}, opening with {opener}. '
                       + (f'Best versions: {", ".join([(s.get("short") or s["name"]) for s, k in picks if k == "best"][:3])}. ' if any(k == 'best' for _, k in picks) else '')
                       + ('Play every song free from the tape.' if show.get('id') else 'No tape of this show is known to survive.'))
    elif not show.get('id'):
        description = f'The Grateful Dead played {where(v, c)} on {long_date(d)}. No setlist or tape of this show is known.'
    credit = {'jerrybase': f'<p>Setlist from <a href="{esc(((sl or {}).get("jerrybase") or ["https://jerrybase.com/"])[0])}">JerryBase</a>.</p>',
              'setlistprogram': '<p>Setlist from <a href="https://www.setlists.net/">The SetList Program</a>.</p>'}.get((sl or {}).get('source'), '')
    lead = (f'<p>Not counted as a Grateful Dead concert: {esc(show["x"])} It stays here because a tape is filed '
            f'under this date.</p>' if show.get('x') else
            f'<p>The Grateful Dead played {esc(where(v, c))} on {dt(d):%A}, {esc(long_date(d))}.</p>'
            + (f'<p>The setlist below isn’t counted: {esc(show["xs"])}</p>' if show.get('xs') else ''))
    body = (f'<div class="seo-summary"><p class="song-kicker">GRATEFUL DEAD CONCERT</p><h1 class="detail-title">{esc(long_date(d))}</h1>'
            f'{lead}'
            f'{setlist_html(sl, song_by_key) + credit if played else ""}{part}{rec}{also}<p>{nav}</p></div>')
    ld = {'@context': 'https://schema.org', **event_ld(d, v, c), 'url': SITE + show_url(d), 'description': description}
    if played:
        ld['workPerformed'] = [{'@type': 'MusicComposition', 'name': t} for t in dict.fromkeys(played)]
    title = f'Grateful Dead {short_date(d)}{" Setlist" if played else ""} · {where(v, c)}'
    return {'path': show_url(d), 'song_list': False, 'title': title, 'description': description, 'body': body, 'ld': ld,
            'files': {**({'setlist.json': sl} if sl else {}), **({'tapes.json': alt} if alt else {})}}


def day_page(md, shows, songs, played=()):
    """One page per calendar day: every show played on that date in any year, and the songs first played,
    last played or at their best on it."""
    day = datetime.date(2024, int(md[:2]), int(md[3:]))  # 2024 is a leap year, so Feb 29 gets a page
    name = f'{day:%B} {day.day}'
    on = [s for s in shows if s['d'][5:] == md and not s.get('x')]
    picks = sorted(((song, k, pick_on(song, k)['date']) for song in songs for k in ('first', 'last', 'best')
                    if (pick_on(song, k).get('date') or '')[5:] == md and not is_longest(song, k)), key=lambda x: (x[2], x[0]['name']))
    parts = [f'<div class="seo-summary"><p class="song-kicker">DEAD HISTORY</p><h1 class="detail-title">{esc(name)}</h1>']
    if on:
        parts.append(f'<p>The Grateful Dead played {len(on)} {"show" if len(on) == 1 else "shows"} on {name}, '
                     f'from {on[0]["d"][:4]} to {on[-1]["d"][:4]}. '
                     + ('Every one is' if all(x.get('id') for x in on) else f'{sum(bool(x.get("id")) for x in on)} are')
                     + ' free to stream from the Internet Archive.</p>'
                     '<h3>Shows on this date</h3><ul>'
                     + ''.join(f'<li>{show_link(s["d"], s["d"][:4])}: {esc(where(s["v"], s["c"]))}</li>' for s in on) + '</ul>')
    else:
        parts.append(f'<p>The Grateful Dead never played a show on {name} that survives on tape.</p>')
    if picks:
        parts.append('<h3>First, Last and Best on this date</h3><ul>'
                     + ''.join(f'<li><a href="{song_url(song)}">{esc(song["name"])}</a>: {kind(song, k)}, {d[:4]}</li>' for song, k, d in picks)
                     + '</ul>')
    if played:
        by_name = {s['name']: s for s in songs}
        parts.append('<h3>Songs played on this date</h3><p>'
                     + ', '.join(f'<a href="{song_url(by_name[n])}">{esc(n)}</a> ({", ".join(ys)})' for n, ys in played) + '</p>')
    prev, nxt = day - datetime.timedelta(days=1), day + datetime.timedelta(days=1)
    parts.append(f'<p><a href="/day/{prev:%m-%d}/">{prev:%B} {prev.day}</a> · <a href="/day/{nxt:%m-%d}/">{nxt:%B} {nxt.day}</a></p></div>')
    years = f' ({on[0]["d"][:4]}–{on[-1]["d"][:4]})' if len(on) > 1 else ''
    description = (f'Every Grateful Dead show played on {name}{years}, with setlists you can play song by song'
                   + (', plus the songs first played, last played or at their best on this date.' if picks else '.'))
    return {'path': f'/day/{md}/', 'title': f'Grateful Dead on {name}: Every Show & Setlist | First Last Best',
            'description': description, 'body': ''.join(parts), 'files': {'played.json': list(played)},
            'ld': {'@context': 'https://schema.org', '@type': 'WebPage', 'name': f'Grateful Dead on {name}',
                   'url': f'{SITE}/day/{md}/', 'description': description}}


# ---------- template ----------

def song_list_html(songs):
    rows = sorted(songs, key=lambda s: s['name'])
    return ''.join(f'<a class="song-button" href="{song_url(s)}"><span class="num">{i:02d}</span>'
                   f'<span class="song-name">{esc(s.get("short") if s.get("kind") == "sequence" else s["name"])}</span></a>'
                   for i, s in enumerate(rows, 1))


NAV = r'<nav id="songs" aria-label="Song collection">.*?</nav>'
NAV_EMPTY = '<nav id="songs" aria-label="Song collection"><p>Loading songs…</p></nav>'


def sub(text, pattern, repl):
    new, n = re.subn(pattern, lambda m: repl, text, count=1, flags=re.S)
    if n != 1:
        raise SystemExit(f'template pattern not found: {pattern}')
    return new


def render(template, page):
    t = template
    url = SITE + page['path']
    t = sub(t, r'<title>.*?</title>', f'<title>{esc(page["title"])}</title>')
    t = sub(t, r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{esc(page["description"])}">')
    t = sub(t, r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url}">')
    t = sub(t, r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{esc(page["title"])}">')
    t = sub(t, r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{esc(page["description"])}">')
    t = sub(t, r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{url}">')
    ld = json.dumps(page['ld'], ensure_ascii=False).replace('</', '<\\/')
    t = sub(t, r'<script type="application/ld\+json">.*?</script>', f'<script type="application/ld+json">{ld}</script>')
    t = re.sub(r'(<section class="song-detail" id="detail" aria-live="polite">).*?(</section></div>)',
               lambda m: m.group(1) + page['body'] + m.group(2), t, count=1, flags=re.S)
    if page['path'] != '/':  # the page's own title is its headline, not the site's line
        t = sub(t, r'<h1 class="site-line">(.*?)</h1>', '<p class="site-line">' + re.search(r'<h1 class="site-line">(.*?)</h1>', t).group(1) + '</p>')
    if page['path'] != '/':  # phones open on the song or show (style.css .is-page), not the home page's featured song
        t = sub(t, r'<body class="is-home">', '<body class="is-page">' if re.match(r'/(song|show)/', page['path']) else '<body>')
    if not page.get('song_list', True):
        t = sub(t, NAV, NAV_EMPTY)
    return t.replace('<!doctype html>', '<!doctype html><!-- Generated by tools/build_pages.py from index.html. Do not edit. -->', 1)


def write(path, text, changed):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_text() != text:
        path.write_text(text)
        changed.append(path)


def deck_json(songs, shows):
    """Every First, Last and Best pick with a tape, for the Tape Deck (/deck.json, one pick per line).
    `parts` are the tape's files in play order. `documented` is the real first/last date when that show has no
    tape and the pick plays the nearest show that does."""
    by_date, prefix, rows = {s['d']: s for s in shows}, 'https://archive.org/download/', []
    for song in songs:
        for k in ('first', 'last', 'best'):
            p = song.get(k) or {}
            show = by_date.get(p.get('date'), {})
            tracks = p.get('tracks') or ([{'url': p['audio'], 'duration': p.get('duration')}] if p.get('audio') else [])
            parts = [{'path': t['url'].removeprefix(prefix), 'seconds': deck_seconds(t.get('duration') or (p.get('duration') if len(tracks) == 1 else None))}
                     for t in tracks]
            if not parts or show.get('x') or not all(x['seconds'] for x in parts):
                continue
            rows.append({'song': song.get('short') or song['name'], 'slug': slug(song['name']),
                         'kind': 'longest' if k == 'best' and p.get('sourceType') != 'headyversion' else k,
                         'date': p['date'], 'venue': show.get('v') or p.get('venueName') or p['venue'].split(' - ')[0],
                         'city': show.get('c') or p.get('city') or '', 'seconds': sum(x['seconds'] for x in parts), 'parts': parts,
                         **({'documented': p['documented']['date']} if k != 'best' and (p.get('documented') or {}).get('date') else {})})
    return '[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in rows) + '\n]\n'


def deck_seconds(text):
    total = 0
    for x in str(text or 0).split(':'):
        total = total * 60 + int(float(x))
    return total


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--check', action='store_true', help='report stale pages without writing')
    args = ap.parse_args()

    songs = flb.load_songs()
    setlists = json.loads(SETLISTS.read_text()) if SETLISTS.exists() else {}
    plays_by = {s['name']: song_plays(s, setlists) for s in songs}
    for s in songs:  # a song ruling must match the song's First/Last card
        for k, d in rulings.song_rule(s['name']).items():
            if k in ('first', 'last') and pick_on(s, k).get('date') != d:
                raise SystemExit(f"{s['name']}: the {k} card says {pick_on(s, k).get('date')}, data/rulings.json says {d}")
    raw_shows = flb.load_shows()
    # One name per venue (data/venues.json), so a show page never says "Washington DC, DC" and a venue
    # isn't spelled three ways; applied to the data file itself so search, This Day and the archive agree
    vfile = flb.ROOT / 'data' / 'venues.json'
    V = json.loads(vfile.read_text()) if vfile.exists() else {}
    renamed = 0
    for sh in raw_shows:
        c = V.get('cities', {}).get(sh.get('c'), sh.get('c'))
        v, c = V.get('names', {}).get(f"{sh.get('v')}|{c}", (sh.get('v'), c))
        if (v, c) != (sh.get('v'), sh.get('c')):
            renamed += 1
            sh['v'], sh['c'] = v, c
    if renamed and args.check:
        raise SystemExit(f'{renamed} shows in shows.json need their venue names from data/venues.json; run build_pages.py')
    # x: not a Grateful Dead concert (left out of This Day and every count); xs: a real show whose setlist (read
    # from a tape filed under the wrong date) isn't counted
    ignore = {d for d, r in rulings.R.get('shows', {}).items() if r.get('setlist') == 'ignore' and 'counts' not in r}
    marks = {d: rulings.show_status(d, e)[1] for d, e in setlists.items() if not rulings.show_status(d, e)[0]}
    marks.update({d: r['reason'] for d, r in rulings.R.get('shows', {}).items() if r.get('counts') is False})
    xs = {d: marks.pop(d) for d in ignore if d in marks and not setlists.get(d, {}).get('notConcert')}
    if (renamed or any(s.get('x') != marks.get(s['d']) or s.get('xs') != xs.get(s['d']) for s in raw_shows)) and not args.check:
        for s in raw_shows:
            s.pop('x', None)
            s.pop('xs', None)
            if s['d'] in marks:
                s['x'] = marks[s['d']]
            if s['d'] in xs:
                s['xs'] = xs[s['d']]
        flb.save_shows(raw_shows)
        flb.bump_data_version('shows.json')
        print(f'Marked {sum(s["d"] in marks for s in raw_shows)} shows in shows.json as not counted.'
              + (f' Renamed the venue of {renamed}.' if renamed else ''))
    # The play count the site shows is our own history count (the shows in "Every time they played it")
    def tally(s):
        data = plays_by[s['name']] or {'plays': []}
        t = sum(1 for p in data['plays'] if len(p) > 4 and p[4] == 't')
        return {'played': len(counted(data)) or None, 'teased': t or None}
    # Song cards and runners-up carry their own venue text; give them the same one name per venue
    moved = 0
    for song in songs:
        for k in ('first', 'last', 'best'):
            for pk in [song.get(k) or {}] + list((song.get(k) or {}).get('runnersUp') or []):
                if not (pk.get('venue') or pk.get('venueName')):
                    continue
                v0, c0 = place(pk)
                c = V.get('cities', {}).get(c0, c0)
                v, c = V.get('names', {}).get(f'{v0}|{c}', (v0, c))
                if (v, c) != (v0, c0):
                    moved += 1
                    pk['venue'], pk['venueName'], pk['city'] = f'{v} - {c}', v, c
    if moved and not args.check:
        flb.save_songs(songs)
        flb.bump_data_version('songs.json')
        print(f'Renamed the venue on {moved} song cards in songs.json.')
    elif moved:
        raise SystemExit(f'{moved} song cards need their venue names from data/venues.json; run build_pages.py')
    stale = [s for s in songs if s.get('kind') != 'sequence'
             and any(s.get(k) != v for k, v in tally(s).items())]
    if stale and not args.check:
        for s in stale:
            for k, v in tally(s).items():
                if v is None:
                    s.pop(k, None)
                else:
                    s[k] = v
        flb.save_songs(songs)
        flb.bump_data_version('songs.json')
        print(f'Updated the play count of {len(stale)} songs in songs.json.')
    elif stale:
        print(f'{len(stale)} songs have a stale play count in songs.json.')
    template = TEMPLATE.read_text()
    template = sub(template, NAV, '<nav id="songs" aria-label="Song collection">' + song_list_html(songs) + '</nav>')
    template = sub(template, r'<p class="scope-note">[^<]*?Dead tunes\.', f'<p class="scope-note">{len(songs)} Dead tunes.')
    n_seq = sum(s.get('kind') == 'sequence' for s in songs)
    template = sub(template, r'<h3>Which songs are here</h3><p>[^<]*?songs, plus [^<]*?live sequences:',
                   f'<h3>Which songs are here</h3><p>{len(songs) - n_seq} songs, plus {n_seq} classic live sequences:')
    if not re.search(r'<section class="song-detail" id="detail" aria-live="polite">.*?</section></div>', template, re.S):
        raise SystemExit('template: #detail section not found')

    shows = build_shows(songs)
    song_by_key = {title_key(n): s for s in songs if s.get('kind') != 'sequence' for n in [s['name'], *s.get('aliases', [])]}
    by_venue = {}
    for s in shows:
        by_venue.setdefault(s['vk'], []).append(s)

    pages = [song_page(s, plays_by[s['name']]) for s in songs]
    alt_path = flb.ROOT / 'data' / 'alt_tapes.json'  # every tape of a show, for the tape switcher (tools/best_tapes.py)
    alt = json.loads(alt_path.read_text()) if alt_path.exists() else {}
    real = [s for s in shows if not s.get('x')]  # previous/next show links skip what isn't a concert
    at = {s['d']: i for i, s in enumerate(real)}
    for s in shows:
        same = [x for x in by_venue[s['vk']] if x is not s and not x.get('x')]
        i = at.get(s['d'], next((k for k, x in enumerate(real) if x['d'] > s['d']), len(real)))
        prev = real[i - 1] if i else None
        nxt = real[i + 1 if s['d'] in at else i] if (i + 1 if s['d'] in at else i) < len(real) else None
        pages.append(show_page(s, prev, nxt, same, setlists.get(s['d']), song_by_key, alt.get(s['d'])))
    d0 = datetime.date(2024, 1, 1)
    played = day_played(setlists, songs)
    pages += [day_page(md, shows, songs, played.get(md, [])) for md in (f'{d0 + datetime.timedelta(days=i):%m-%d}' for i in range(366))]
    pages.append({'path': '/this-day/', 'title': 'This Day in Grateful Dead History | First Last Best',
                  'description': 'Grateful Dead songs first played, last played or at their best on this date, plus every show played on this day.',
                  'body': '<div class="seo-summary"><p class="song-kicker">THIS DAY IN DEAD HISTORY</p><h1 class="detail-title">This day in Dead history</h1>'
                          '<p>Songs the Grateful Dead first played, last played or played best on today’s date, in any year, '
                          'plus every show they played on this day.</p></div>',
                  'ld': {'@context': 'https://schema.org', '@type': 'WebPage', 'name': 'This Day in Grateful Dead History',
                         'url': SITE + '/this-day/'}})

    expected, changed = {}, []
    expected[flb.ROOT / 'index.html'] = template
    for p in pages:
        expected[flb.ROOT / p['path'].strip('/') / 'index.html'] = render(template, p)
        for fname, obj in p.get('files', {}).items():
            expected[flb.ROOT / p['path'].strip('/') / fname] = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    nf = render(template, {**pages[-1], 'path': '/', 'title': 'Page not found | First Last Best'})
    expected[flb.ROOT / '404.html'] = nf.replace('<link rel="canonical"', '<meta name="robots" content="noindex"><link rel="canonical"', 1)
    expected[flb.ROOT / 'deck.json'] = deck_json(songs, shows)
    urls = ['/', '/this-day/'] + [p['path'] for p in pages if p['path'] != '/this-day/']
    expected[flb.ROOT / 'sitemap.xml'] = ('<?xml version="1.0" encoding="UTF-8"?>\n'
                                         '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
                                         + ''.join(f'  <url><loc>{SITE}{u}</loc></url>\n' for u in urls) + '</urlset>\n')

    stale_dirs = []
    for d in ('song', 'show', 'day'):
        root = flb.ROOT / d
        if root.exists():
            stale_dirs += [x for x in root.iterdir() if x / 'index.html' not in expected]
            # a page's data file the page no longer has (e.g. a song history that is now empty)
            stale_dirs += [f for x in root.iterdir() if x / 'index.html' in expected
                           for f in x.glob('*.json') if f not in expected]

    if args.check:
        bad = [p for p, t in expected.items() if not p.exists() or p.read_text() != t]
        for p in bad + stale_dirs:
            print('stale:', p.relative_to(flb.ROOT))
        print(f'{len(bad) + len(stale_dirs)} stale of {len(expected)} files')
        sys.exit(1 if bad or stale_dirs else 0)

    for x in stale_dirs:
        shutil.rmtree(x) if x.is_dir() else x.unlink()
    for p, t in expected.items():
        write(p, t, changed)
    print(f'{len(pages)} pages ({len(songs)} songs, {len(shows)} shows), {len(changed)} files written, '
          f'{len(stale_dirs)} removed')


if __name__ == '__main__':
    main()
