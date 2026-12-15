"""Sklada strone VelTik: zrodlo/*.html + teksty.txt -> site/ (polski) i site/<jezyk>/.
Zmiany robic w zrodlo/, style.css, intro.js i app.js, potem: py -I buduj.py"""
import re, sys, hashlib, html
from pathlib import Path
B = Path(__file__).parent; Z, S = B/'zrodlo', B/'site'
DOMENA = ''  # np. https://veltik.pl ; gdy wpisana, strony dostaja oznaczenia jezykow dla wyszukiwarek
JEZ = dict(pl='Polski', en='English', de='Deutsch', fr='Français', es='Español', it='Italiano', cs='Čeština', uk='Українська', ru='Русский', nl='Nederlands', pt='Português', sk='Slovenčina', ro='Română', hu='Magyar')
STALE = set('VelTik|DPD|DHL|InPost|UPS|Allegro|Amazon|Shopify|eBay|Etsy|AliExpress|WooCommerce|Temu|OLX|Empik|Zalando|Kaufland|TikTok|FedEx|GLS|Poczta Polska|ORLEN Paczka|© 2026 VelTik'.split('|')) | set(JEZ.values()) | {k.upper() for k in JEZ}
T = {}
for n, b in enumerate((B/'teksty.txt').read_text('utf8').strip().split('\n\n'), 1):
    l = b.split('\n')
    if len(l) != len(JEZ): sys.exit(f'teksty.txt, blok {n}: {len(l)} linii zamiast {len(JEZ)}: {l[0]}')
    T[l[0]] = dict(zip(JEZ, l))
brak, uzyte = set(), set()
NB = '\u00a0'; SAM = dict(pl='aiouwz', cs='aikosuvz', uk='авзіуояє', ru='авикосуя', sk='aikosuvz')  # jednoliterowe slowa nie zostaja same na koncu linii
def sklej(t, j):
    if j == 'fr': return re.sub(r' ([?!:;»])', NB + r'\1', t).replace('« ', '«' + NB)
    return re.sub(rf'(?i)(?<!\S)([{SAM[j]}]) (?=\S)', r'\1' + NB, t) if j in SAM else t
def tl(t, j):
    s = t.strip()
    if not re.search(r'[^\W\d_]', s) or s in STALE: return t
    if s.startswith('VelTik · '): return t.replace(s, 'VelTik · ' + tl(s[9:], j))
    if s not in T: brak.add(s); return t
    uzyte.add(s); return t.replace(s, T[s][j])
def strona(p, j):
    h = p.read_text('utf8')
    while m := re.search(r'\{\{(\w+)\}\}', h):
        k = m[1]
        if k == 'kod': w = j.upper()
        elif k == 'jezyki': w = ''.join(f'<li><a lang="{c}" hreflang="{c}" href="{"" if j == "pl" else "../"}{"" if c == "pl" else c + "/"}{p.name}"{" aria-current=true" if c == j else ""}>{n}</a></li>' for c, n in JEZ.items())
        else: w = (Z/f'_{k}.html').read_text('utf8').strip()
        h = h[:m.start()] + w + h[m.end():]
    h = h.replace(f'<a href="{p.name}">', f'<a href="{p.name}" aria-current="page">', 1)
    cz = re.split(r'(<(?:script|style)[^>]*>.*?</(?:script|style)>|<[^>]+>)', h, flags=re.S)
    for i, c in enumerate(cz):
        if i % 2 == 0: cz[i] = sklej(tl(c, j), j)
        elif not c.startswith('<script'):
            cz[i] = re.sub(r'\b(aria-label|alt|data-bylo)="([^"]+)"', lambda m: f'{m[1]}="{tl(m[2], j)}"', c)
            if 'name="description"' in c: cz[i] = re.sub(r'content="([^"]+)"', lambda m: f'content="{tl(m[1], j)}"', c)
    h = ''.join(cz).replace('<html lang="pl">', f'<html lang="{j}">')
    for f in ('style.css', 'intro.js', 'app.js'): h = h.replace(f + '?v=@', f + '?v=' + hashlib.md5((S/f).read_bytes()).hexdigest()[:6])
    if DOMENA:
        u = lambda c: f'{DOMENA}/{"" if c == "pl" else c + "/"}{"" if p.name == "index.html" else p.name}'
        h = h.replace('</head>', f'<link rel="canonical" href="{u(j)}">\n' + ''.join(f'<link rel="alternate" hreflang="{c}" href="{u(c)}">\n' for c in JEZ) + '</head>')
    if j != 'pl': h = re.sub(r'(href|src)="(fonts/|loga/|style\.css|intro\.js|app\.js)', r'\1="../\2', h)
    o = S if j == 'pl' else S/j; o.mkdir(exist_ok=True); (o/p.name).write_text(h, 'utf8', newline='\n')
for p in Z.glob('[!_]*.html'):
    for j in JEZ: strona(p, j)
print('brak tlumaczen:', *sorted(brak), sep='\n  ') if brak else print('OK', len(T), 'tekstow x', len(JEZ))
if z := set(T) - uzyte: print('nieuzywane:', *z, sep='\n  ')
sys.exit(bool(brak))
