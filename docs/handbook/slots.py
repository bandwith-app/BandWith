"""The {placeholders} of the app's labels, as a reader of the handbook sees them.

"Actions for {name}" keeps its placeholder in the chapters; in the PDF it is a soft slot with a
word or an example number, never the braces. The words are the Academy's (academy/content/slots.json): the edition's
own language in its text, English inside a label, which the handbook quotes in English. What is
in <code> stays as typed. Plain Python, no dependencies, so the vitest suite can check it
(scripts/handbook-slots.test.ts).

usage: python3 docs/handbook/slots.py it < chapter.html
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
WORDS = os.path.normpath(os.path.join(HERE, '..', '..', 'academy', 'content', 'slots.json'))
SLOT = re.compile(r'\{([a-zA-Z]+)\}')


def fill(html, lang):
    with open(WORDS, encoding='utf-8') as f:
        words = json.load(f)

    def slots(text, code):
        return SLOT.sub(lambda m: f'<span class="ph">{words[m.group(1)][code]}</span>', text)

    def part(m):
        text = m.group(0)
        if text.startswith('<code'):
            return text
        return slots(text, 'en' if text.startswith('<b') else lang)

    return re.sub(r'<code\b.*?</code>|<b class="ui">.*?</b>|\{[a-zA-Z]+\}', part, html, flags=re.S)


if __name__ == '__main__':
    sys.stdout.buffer.write(fill(sys.stdin.buffer.read().decode('utf-8'), sys.argv[1]).encode('utf-8'))
