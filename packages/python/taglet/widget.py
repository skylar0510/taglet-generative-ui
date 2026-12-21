"""Sanitize and normalize <widget> HTML payloads."""

from __future__ import annotations

import re
from typing import Any

MAX_WIDGET_HTML_BYTES = 128 * 1024
MAX_TITLE_CHARS = 80

_EXTERNAL_SCRIPT_RE = re.compile(
    r"<script\b[^>]*\bsrc\s*=[^>]*>[\s\S]*?</script\s*>|<script\b[^>]*\bsrc\s*=[^>]*/?>",
    re.IGNORECASE,
)
_EXTERNAL_STYLE_RE = re.compile(
    r"<link\b[^>]*\brel\s*=\s*(['\"]?)stylesheet\1[^>]*>",
    re.IGNORECASE,
)
_FORBIDDEN_TAG_RE = re.compile(
    r"<(iframe|object|embed|base|meta)\b[^>]*>[\s\S]*?</\1\s*>|<(iframe|object|embed|base|meta)\b[^>]*/?>",
    re.IGNORECASE,
)
_ATTR_TITLE_RE = re.compile(r'\btitle\s*=\s*(?:"([^"]*)"|\'([^\']*)\')', re.IGNORECASE)


def extract_widget_title(attr_text: str) -> str:
    match = _ATTR_TITLE_RE.search(attr_text or "")
    if not match:
        return ""
    raw = match.group(1) if match.group(1) is not None else (match.group(2) or "")
    return raw.strip()[:MAX_TITLE_CHARS]


def sanitize_widget_html(html: str) -> str:
    """Strip external scripts, external stylesheets, and nested frame/object tags.

    Repeats until nothing changes: one pass can be defeated by nesting, e.g.
    ``<me<meta>ta http-equiv="refresh" ...>`` collapses into a real ``<meta>``.
    Every pass only removes text, so the loop always ends.
    """
    current = html or ""
    while True:
        cleaned = _EXTERNAL_SCRIPT_RE.sub("", current)
        cleaned = _EXTERNAL_STYLE_RE.sub("", cleaned)
        cleaned = _FORBIDDEN_TAG_RE.sub("", cleaned)
        if cleaned == current:
            return cleaned.strip()
        current = cleaned


def build_widget_block(
    *,
    widget_id: str,
    title: str,
    html: str | None = None,
    pending: bool = False,
) -> dict[str, Any]:
    block: dict[str, Any] = {
        "type": "widget",
        "widget_id": widget_id,
        "title": title.strip()[:MAX_TITLE_CHARS],
        "pending": pending,
    }
    if not pending and html is not None:
        cleaned = sanitize_widget_html(html)
        if len(cleaned.encode("utf-8")) > MAX_WIDGET_HTML_BYTES:
            # Never slice mid-tag/mid-script: surface an explicit oversized error so clients render fallback UI.
            block["html"] = ""
            block["error"] = "widget_too_large"
            return block
        block["html"] = cleaned
    return block
