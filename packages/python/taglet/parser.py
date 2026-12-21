"""Unified parser for <option>, <action>, and <widget> blocks (batch & streaming)."""

from __future__ import annotations

import re
import warnings
from typing import Any

from .action import parse_action_payload
from .option import parse_option_payload
from .widget import build_widget_block, extract_widget_title

MAX_OPTIONS_PER_MESSAGE = 1
MAX_ACTIONS_PER_MESSAGE = 4
MAX_WIDGETS_PER_MESSAGE = 2

_FENCE_RE = re.compile(r"(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(?:\n\2[ \t]*(?=\n|$)|$)")
# Allow quoted attribute values containing '>' (e.g., title="A > B").
_ATTRS = r'(?:"[^"]*"|\'[^\']*\'|[^>"\'])*'
_TAG_RE = re.compile(
    rf"<(?P<tag>option|action|widget)(?P<attrs>{_ATTRS})>(?P<body>[\s\S]*?)</(?P=tag)\s*>",
    re.IGNORECASE,
)
_OPEN_TAG_RE = re.compile(
    rf"<(?P<tag>option|action|widget)(?P<attrs>{_ATTRS})(?:>[\s\S]*|$)$",
    re.IGNORECASE,
)


_FNV64_OFFSET = 0xCBF29CE484222325
_FNV64_PRIME = 0x100000001B3
_FNV64_MASK = 0xFFFFFFFFFFFFFFFF


def content_message_id(text: str) -> str:
    """Stable fallback message id derived from content.

    64-bit FNV-1a over UTF-8, as ``m-<16 hex>``. ``@taglet/web`` computes the same
    value (``contentMessageId``), so server- and client-side parsing agree.
    """
    value = _FNV64_OFFSET
    for byte in str(text or "").encode("utf-8"):
        value ^= byte
        value = (value * _FNV64_PRIME) & _FNV64_MASK
    return f"m-{value:016x}"


def _resolve_message_id(message_id: str | int | None, source: str) -> str:
    if message_id is not None and str(message_id).strip():
        return str(message_id)
    warnings.warn(
        "taglet.parse_message: no message_id given. Falling back to a content hash, "
        "so two messages with identical text will share widget and action state. "
        "Pass your chat message's own id as message_id.",
        stacklevel=3,
    )
    return content_message_id(source)


def _fence_spans(text: str) -> list[tuple[int, int]]:
    return [(m.start(), m.end()) for m in _FENCE_RE.finditer(text)]


def _in_spans(pos: int, spans: list[tuple[int, int]]) -> bool:
    return any(start <= pos < end for start, end in spans)


def parse_message(
    text: str,
    *,
    message_id: str | int | None = None,
    streaming: bool = False,
) -> list[dict[str, Any]]:
    """Split assistant Markdown into ordered text / option / action / widget blocks.

    Tags inside fenced code blocks (``` or ~~~) are preserved as literal text.
    When ``streaming=True``:
    - an unclosed ``<widget title="...">`` emits a ``pending: True`` placeholder block;
    - an unclosed ``<option>`` or ``<action>`` at the tail is shielded from raw text flicker.

    Pass the chat message's own id as ``message_id``: widget and action ids, and
    therefore their saved state, are scoped by it. Without one, the id falls back
    to a hash of the text (with a warning).
    """
    source = str(text or "")
    if not source:
        return []
    message_id = _resolve_message_id(message_id, source)
    fences = _fence_spans(source)
    blocks: list[dict[str, Any]] = []
    cursor = 0
    counts = {"option": 0, "action": 0, "widget": 0}

    def emit_text(chunk: str) -> None:
        if chunk.strip():
            blocks.append({"type": "text", "text": chunk.strip()})

    for match in _TAG_RE.finditer(source):
        if _in_spans(match.start(), fences):
            continue
        tag = match.group("tag").lower()
        body = match.group("body")
        parsed: dict[str, Any] | None = None

        if tag == "option" and counts["option"] < MAX_OPTIONS_PER_MESSAGE:
            parsed = parse_option_payload(body)
        elif tag == "action" and counts["action"] < MAX_ACTIONS_PER_MESSAGE:
            parsed = parse_action_payload(
                body,
                action_id=f"{message_id}-act-{counts['action'] + 1}",
            )
        elif tag == "widget" and counts["widget"] < MAX_WIDGETS_PER_MESSAGE:
            title = extract_widget_title(match.group("attrs"))
            parsed = build_widget_block(
                widget_id=f"{message_id}-w-{counts['widget'] + 1}",
                title=title,
                html=body,
                pending=False,
            )

        if parsed is None:
            continue

        emit_text(source[cursor : match.start()])
        counts[tag] += 1
        blocks.append(parsed)
        cursor = match.end()

    tail = source[cursor:]
    if streaming and tail:
        tail_fences = _fence_spans(tail)
        open_match = _OPEN_TAG_RE.search(tail)
        if open_match and not _in_spans(open_match.start(), tail_fences):
            open_tag = open_match.group("tag").lower()
            emit_text(tail[: open_match.start()])
            if open_tag == "widget" and counts["widget"] < MAX_WIDGETS_PER_MESSAGE:
                blocks.append(
                    build_widget_block(
                        widget_id=f"{message_id}-w-{counts['widget'] + 1}",
                        title=extract_widget_title(open_match.group("attrs")),
                        pending=True,
                    )
                )
            # For unclosed <option> / <action>, shield partial JSON until closing tag arrives.
            return blocks

    emit_text(tail)
    return blocks


class StreamParser:
    """Incremental helper around ``parse_message`` for SSE / streaming chat loops."""

    def __init__(self, *, message_id: str | int | None = None) -> None:
        self.message_id = message_id
        self._buffer: list[str] = []

    def feed(self, delta: str) -> list[dict[str, Any]]:
        if delta:
            self._buffer.append(delta)
        return parse_message("".join(self._buffer), message_id=self.message_id, streaming=True)

    def finish(self) -> list[dict[str, Any]]:
        return parse_message("".join(self._buffer), message_id=self.message_id, streaming=False)
