import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FONT_RULE = re.compile(r'@font-face\s*\{[^{}]*\}', re.I)
OPPO_PAYLOAD = re.compile(r'(<script[^>]*\bid="oppoTTF"[^>]*>)[^<]*(</script>)', re.I)


def local_only(html):
    html = FONT_RULE.sub(lambda m: '' if re.search(r'\burl\s*\(', m[0], re.I) else m[0], html)
    html = OPPO_PAYLOAD.sub(r'\1\2', html)
    loader = (ROOT / 'local-fonts.js').read_text().replace(
        'LOCAL_PRODUCT_FONT_NAMES', (ROOT / 'local-font-names.json').read_text().strip()
    )
    marker = '<meta charset="utf-8">'
    assert html.count(marker) == 1
    html = html.replace(marker, marker + '<script>window.__PITU_LOCAL_FONTS__=true;\n' + loader + '</script>', 1)
    if re.search(r'data:(?:font/|application/(?:x-font|font-))', html, re.I):
        raise ValueError('The local-font build contains an embedded font')
    return html
