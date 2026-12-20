"""Parse and validate <option> JSON blocks."""

from __future__ import annotations

import json
from typing import Any

MAX_QUESTION_CHARS = 200
MAX_CHOICE_CHARS = 80
MIN_CHOICES = 2
MAX_CHOICES = 4


def parse_option_payload(raw_json: str) -> dict[str, Any] | None:
    """Return normalized option block dict, or None when payload is invalid."""
    try:
        data = json.loads(raw_json)
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict):
        return None
    raw_choices = data.get("choices")
    if not isinstance(raw_choices, list):
        return None
    choices: list[str] = []
    for item in raw_choices:
        if not isinstance(item, str):
            return None
        cleaned = item.strip()
        if not cleaned or len(cleaned) > MAX_CHOICE_CHARS:
            return None
        choices.append(cleaned)
    if not (MIN_CHOICES <= len(choices) <= MAX_CHOICES):
        return None
    raw_question = data.get("question")
    question = ""
    if raw_question is not None:
        if not isinstance(raw_question, str):
            return None
        question = raw_question.strip()[:MAX_QUESTION_CHARS]
    return {
        "type": "option",
        "question": question,
        "choices": choices,
        "state": "open",
    }
