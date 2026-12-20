"""Parse and validate <action> JSON blocks (follow-up prompts & confirmable actions)."""

from __future__ import annotations

import json
from typing import Any

MAX_TITLE_CHARS = 80
MAX_DETAIL_CHARS = 4000
MAX_NOTE_CHARS = 200
MAX_TAG_CHARS = 40


def parse_action_payload(raw_json: str, *, action_id: str) -> dict[str, Any] | None:
    """Return normalized action block dict, or None when payload is invalid."""
    try:
        data = json.loads(raw_json)
    except (ValueError, TypeError):
        return None
    if not isinstance(data, dict):
        return None
    kind = str(data.get("type") or data.get("kind") or "confirm").strip().lower()
    if not kind or len(kind) > 32:
        return None
    raw_title = data.get("title") or data.get("prompt")
    if not isinstance(raw_title, str):
        return None
    title = raw_title.strip()
    if not title or len(title) > MAX_TITLE_CHARS:
        return None

    block: dict[str, Any] = {
        "type": "action",
        "action_id": action_id,
        "kind": kind,
        "title": title,
        "state": "pending",
    }
    if kind == "prompt":
        prompt = str(data.get("prompt") or title).strip()[:MAX_TITLE_CHARS]
        block["prompt"] = prompt
        detail = data.get("detail")
        if isinstance(detail, str) and detail.strip():
            block["detail"] = detail.strip()[:MAX_DETAIL_CHARS]
    else:
        for field, limit in (("due_at", 40), ("tag", MAX_TAG_CHARS), ("note", MAX_NOTE_CHARS)):
            val = data.get(field)
            if isinstance(val, str) and val.strip():
                block[field] = val.strip()[:limit]
        if isinstance(data.get("payload"), dict):
            block["payload"] = data["payload"]
    return block
