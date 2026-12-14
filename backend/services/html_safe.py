"""Assainissement du résumé de cours (HTML produit par l'IA).

Même principe que sanitizeSummary côté mobile : tout est échappé, puis seules
des balises de mise en forme sont rétablies, sans aucun attribut.
"""
import re

SUMMARY_TAGS = frozenset({
    "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr", "ul", "ol", "li", "strong", "b", "em", "i", "u",
    "blockquote", "table", "thead", "tbody", "tr", "th", "td",
})

_BARE_AMP = re.compile(r"&(?![a-zA-Z]+;|#\d+;|#x[\da-fA-F]+;)")
_SCRIPT_STYLE = re.compile(r"&lt;(script|style)\b[\s\S]*?&lt;/\1\s*&gt;", re.I)
_TAG = re.compile(r"&lt;(/?)([a-z][a-z0-9]*)\b(?:(?!&gt;)[\s\S])*?&gt;", re.I)


def sanitize_summary(html) -> str:
    s = _BARE_AMP.sub("&amp;", str(html or "")).replace("<", "&lt;").replace(">", "&gt;")
    s = _SCRIPT_STYLE.sub("", s)
    return _TAG.sub(lambda m: f"<{m.group(1)}{m.group(2).lower()}>" if m.group(2).lower() in SUMMARY_TAGS else "", s)
