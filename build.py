#!/usr/bin/env python3
"""Builds the page GitHub Pages serves (index.html, hub.js) from src/. Run: python3 build.py
Inlines the logo pieces and stamps the version. No data and no secrets go through here."""
import base64, json, os, re, urllib.parse
HERE = os.path.dirname(os.path.abspath(__file__))
p = lambda *a: os.path.join(HERE, *a)
VERSION = open(p('VERSION')).read().strip()
src = open(p('src', 'index.src.html')).read()
parts = json.load(open(p('assets', 'parts.json')))
logo_uri = 'data:image/jpeg;base64,' + base64.b64encode(open(p('assets', 'real-logo-crop.jpg'), 'rb').read()).decode()
mask = re.sub(r'#[0-9a-fA-F]{6}', '#000', open(p('assets', 'sage-grove-mark.svg')).read()).replace(' role="img" aria-label="Sage Grove"', '').replace(' opacity=".45"', '')
mark_uri = 'url("data:image/svg+xml,' + urllib.parse.quote(mask, safe="/:=,' ()").replace('"', "'") + '")'
tones = {'#5d7a64': .9, '#6f8f72': .95, '#93ad90': .7, '#b7c9ae': .45}
sprig = parts['sprigLight']
for hexv, op in tones.items():
    sprig = sprig.replace('fill="%s"' % hexv, 'fill="currentColor" opacity="%s"' % op).replace('stroke="%s"' % hexv, 'stroke="currentColor"')
out = src.replace('/*__MARK_URI__*/', mark_uri).replace('__LOGO_URI__', logo_uri).replace('<!--__SPRIG__-->', sprig).replace('__APP_VERSION__', VERSION)
left = re.findall(r'__[A-Z_]+__', out)
assert not left, left
open(p('index.html'), 'w').write(out)
open(p('hub.js'), 'w').write(open(p('src', 'hub.js')).read().replace('__APP_VERSION__', VERSION))
json.dump({'version': VERSION}, open(p('version.json'), 'w'))
print('built', VERSION, len(out))
