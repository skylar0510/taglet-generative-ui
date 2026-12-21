"""Taglet — Zero-DSL generative chat UI parser, sanitizer, and state store."""

from .action import parse_action_payload
from .option import parse_option_payload
from .parser import StreamParser, content_message_id, parse_message
from .state import SQLiteWidgetStateStore, StateConflictError
from .widget import build_widget_block, extract_widget_title, sanitize_widget_html

__all__ = [
    "StreamParser",
    "parse_message",
    "content_message_id",
    "parse_option_payload",
    "parse_action_payload",
    "build_widget_block",
    "extract_widget_title",
    "sanitize_widget_html",
    "SQLiteWidgetStateStore",
    "StateConflictError",
]
