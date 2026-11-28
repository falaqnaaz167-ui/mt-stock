#!/usr/bin/env python3
"""Builds MT-STOCK.html: the whole app in one file that opens without any server."""
import base64, pathlib
root = pathlib.Path(__file__).parent
read = lambda n: (root / n).read_text(encoding='utf-8')
html = read('index.html')
icon = 'data:image/png;base64,' + base64.b64encode((root / 'icons/icon-192.png').read_bytes()).decode()
html = html.replace('<link rel="manifest" href="manifest.webmanifest">\n', '').replace('href="icons/icon-192.png"', f'href="{icon}"')
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>\n' + read('styles.css') + '</style>')
for name in ['core.js', 'db.js', 'export.js', 'app.js']:
    code = read(name).replace('</script', '<\\/script')
    pre = 'window.MT_STANDALONE=true;\n' if name == 'core.js' else ''
    html = html.replace(f'<script src="{name}"></script>', f'<script>\n{pre}{code}</script>')
(root / 'MT-STOCK.html').write_text(html, encoding='utf-8')
print('MT-STOCK.html', len(html), 'characters')
