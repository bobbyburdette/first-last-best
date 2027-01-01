#!/usr/bin/env python3
"""Write vote/ballot.json: the songs up for the weekly "best version" vote, in order, each with its three tapes.

The tapes are the song's Best pick and its two runners-up in songs.json. Rerun after changing ORDER or those picks.
A song that already has votes should keep its tapes: votes are stored by show date.
Another band gets its own entries with its own "band" value; the page and the vote counter already keep bands apart.
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from build_pages import slug  # noqa: E402

START = '2027-01-04T05:00:00Z'  # a Monday, midnight Eastern; the song changes every 7 days and starts over at the end
ORDER = ['Althea', 'Eyes Of The World', 'Wharf Rat', 'Shakedown Street', 'Peggy-O', 'Sugaree', 'Estimated Prophet',
         'Brokedown Palace', 'Morning Dew', "He's Gone", 'The Music Never Stopped', 'Bird Song', 'Jack Straw',
         "Uncle John's Band", 'Stella Blue', 'Row Jimmy', 'Dark Star', 'Loser', 'Deal', 'Bertha', 'Comes A Time',
         "Truckin'", 'St. Stephen', 'Looks Like Rain', 'So Many Roads', 'Sugar Magnolia']


def seconds(text):
    n = 0
    for part in str(text).split(':'):
        n = n * 60 + float(part)
    return round(n)


def main():
    songs = {s['name']: s for s in json.loads((ROOT / 'songs.json').read_text())}
    out = []
    for name in ORDER:
        song, tapes = songs[name], []
        best = song['best']
        for p in [best, *best['runnersUp'][:2]]:
            page = ROOT / 'show' / p['date'] / 'index.html'
            if not p.get('audio') or p.get('tracks') or not page.exists():
                sys.exit(f'{name} {p["date"]}: needs one playable track and a show page')
            tapes.append({'date': p['date'], 'venue': p['venue'], 'audio': p['audio'], 'secs': seconds(p['duration'])})
        if len({t['date'] for t in tapes}) != 3:
            sys.exit(f'{name}: needs three different shows')
        out.append({'band': 'dead', 'id': slug(name), 'name': name, 'page': f'/song/{slug(name)}/', 'tapes': tapes})
    (ROOT / 'vote').mkdir(exist_ok=True)
    (ROOT / 'vote/ballot.json').write_text(json.dumps({'start': START, 'songs': out}, ensure_ascii=False, indent=1) + '\n')
    print(f'{len(out)} songs on the ballot')


if __name__ == '__main__':
    main()
