"""Docs switches for the handbook (academy/content/switches.json, read by the Academy too).

A switched part is written ahead of a feature that is still off for everyone. While its
switch is off, its chapter fragment is left out of both editions and its Academy articles
don't count as missing. The release that turns the feature on flips the switch and
regenerates the PDF (docs/release-checklist.md). Plain Python, no dependencies, so the
vitest suite can check it (src/lib/docsSwitches.test.ts).
"""
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
CONTENT = os.path.normpath(os.path.join(HERE, '..', '..', 'academy', 'content'))

# switch -> the chapter fragment (<lang>/<chapter>.html) placed right after `after`,
# and the Academy file (academy/content/<academy>.ts) that holds its English articles.
PARTS = {
    # first: live-v2's chapter stays right after Music when both are on
    'scores': {'chapter': 'ch-scores', 'after': 'ch-music', 'academy': 'scores'},
    'live-v2': {'chapter': 'ch-live-v2', 'after': 'ch-music', 'academy': 'liveV2'},
    'plans': {'chapter': 'ch-plans', 'after': 'ch-basics', 'academy': 'plans'},
}


def switches(path=None):
    with open(path or os.path.join(CONTENT, 'switches.json'), encoding='utf-8') as f:
        return json.load(f)


def chapters(base, sw):
    """The handbook's parts [(part number, [chapter ids])] with every switched-on chapter in place."""
    out = []
    for pnum, ids in base:
        ids = list(ids)
        for key, part in PARTS.items():
            if sw.get(key) and part['after'] in ids:
                ids.insert(ids.index(part['after']) + 1, part['chapter'])
        out.append((pnum, ids))
    return out


def article_titles(src):
    """{id: title} of the English articles in an Academy .ts file's articles list."""
    return {
        aid: title.replace("\\'", "'").replace('\\"', '"')
        for aid, q, title in re.findall(r'^\s+id: [\'"]([a-z0-9-]+)[\'"],\n\s+title: ([\'"])(.*?)\2,$', src, flags=re.M)
    }


def switched_articles(sw):
    """{id: English title} of the switched parts that are on."""
    arts = {}
    for key, part in PARTS.items():
        if sw.get(key):
            with open(os.path.join(CONTENT, part['academy'] + '.ts'), encoding='utf-8') as f:
                arts.update(article_titles(f.read()))
    return arts


if __name__ == '__main__':  # python3 switches.py [on|off [switch]]: what the build would include
    import sys
    sw = switches()
    if len(sys.argv) > 1:  # every switch on or off; with a name, only that one on (the others off)
        only = sys.argv[2] if len(sys.argv) > 2 else None
        sw = {k: sys.argv[1] == 'on' and (only is None or k == only) for k in PARTS}
    base = [('III', ['ch-basics', 'ch-gigs', 'ch-business', 'ch-together', 'ch-music', 'ch-people'])]
    print(json.dumps({'chapters': chapters(base, sw), 'articles': sorted(switched_articles(sw))}))
