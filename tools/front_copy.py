"""Inline formatting for the pitch's JSON scalars.

The template owns the block elements. Scalars allow the small set of inline
spans used by the pitch, including its fixed links. The apply engine escapes
plain edits before storing them, and preserves spans through its formatting
gate. The renderer also escapes text outside those spans.
"""

import html
import re

PAGE_KEY = "front.html"
REL_PATH = "data/copy/front.json"
TEMPLATE_PATH = "tools/front-page.template.html"

_LINKS = (
    "brochure.html", "cost-per-credit.html", "firms.html", "/platform/skills/",
    "/platform/modules/m1.html", "/platform/getting-started/",
    "/platform/demo/student/start-week/index.html", "/platform/demo/faculty/plan-course/index.html",
    "/platform/about/code-license.html", "/platform/about/content-license.html",
    "https://creativecommons.org/licenses/by/4.0/",
)
_HREF = "|".join(map(re.escape, _LINKS))
_SPAN = re.compile(
    r"<b>([^<>]+)</b>|<span class=\"em\">([^<>]+)</span>|"
    rf'<a href="(?:{_HREF})">([^<>]+)</a>|(<br>)'
)
_ENTITY = re.compile(r"(&amp;|&lt;|&gt;|&nbsp;|&quot;|&#x27;)")


def escape_text(text):
    # Quoted attribute-like prose must survive the annotation strip pass.
    return html.escape(text, quote=False).replace('"', "&quot;")


def _decode_text(raw):
    return _ENTITY.sub(lambda match: html.unescape(match[0]), raw)


def _render_text(raw):
    return "".join(part if _ENTITY.fullmatch(part) else escape_text(part)
                   for part in _ENTITY.split(raw))


def tokenize(raw):
    """Return text tokens and protected spans for the shared apply algorithm."""
    tokens = []
    last = 0
    for match in _SPAN.finditer(raw):
        if match.start() > last:
            tokens.append(("text", _decode_text(raw[last:match.start()])))
        label = next((group for group in match.groups()[:3] if group is not None), "")
        tokens.append(("span", match[0], _decode_text(label)))
        last = match.end()
    if last < len(raw):
        tokens.append(("text", _decode_text(raw[last:])))
    return tokens


def plain_text(raw):
    return "".join(token[-1] for token in tokenize(raw))


def render(raw):
    parts = []
    last = 0
    for match in _SPAN.finditer(raw):
        parts.append(_render_text(raw[last:match.start()]))
        # Span attributes are fixed by the grammar. Render its label as text.
        if match[4]:
            parts.append(match[0])
        else:
            start = match[0].index(">") + 1
            end = match[0].rindex("<")
            parts.extend((match[0][:start], _render_text(match[0][start:end]), match[0][end:]))
        last = match.end()
    parts.append(_render_text(raw[last:]))
    return "".join(parts)
