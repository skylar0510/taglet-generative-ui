"""Cross-device SQLite state store for Taglet widgets and actions with optimistic locking."""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

MAX_STATE_BYTES = 4096

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS taglet_states (
    namespace TEXT NOT NULL DEFAULT 'default',
    widget_id TEXT NOT NULL,
    message_id TEXT,
    state_json TEXT,
    submitted INTEGER NOT NULL DEFAULT 0,
    selected_label TEXT,
    state_revision INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (namespace, widget_id)
);
"""


class StateConflictError(Exception):
    """Raised when ``expected_revision`` does not match the stored ``state_revision``."""

    def __init__(self, current: dict[str, Any]) -> None:
        super().__init__("state_revision conflict")
        self.current = current


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class SQLiteWidgetStateStore:
    def __init__(self, db_path: str | Path) -> None:
        self.db_path = str(db_path)
        self._is_memory = self.db_path == ":memory:"
        self._lock = threading.Lock()
        self._memory_conn: sqlite3.Connection | None = None
        if self._is_memory:
            self._memory_conn = sqlite3.connect(":memory:", check_same_thread=False)
            self._memory_conn.row_factory = sqlite3.Row
        self._init_schema()

    def close(self) -> None:
        if self._memory_conn is not None:
            self._memory_conn.close()
            self._memory_conn = None

    def __enter__(self) -> "SQLiteWidgetStateStore":
        return self

    def __exit__(self, *_args: Any) -> None:
        self.close()

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        if self._is_memory:
            with self._lock:
                if self._memory_conn is None:
                    raise RuntimeError("SQLiteWidgetStateStore is closed")
                yield self._memory_conn
            return
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connection() as conn:
            conn.executescript(SCHEMA_SQL)
            conn.commit()

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
        raw = row["state_json"]
        parsed = json.loads(raw) if isinstance(raw, str) else None
        return {
            "widget_id": row["widget_id"],
            "message_id": row["message_id"],
            "state": parsed,
            "state_json": raw,
            "submitted": bool(row["submitted"]),
            "selected_label": row["selected_label"],
            "state_revision": int(row["state_revision"]),
            "updated_at": row["updated_at"],
        }

    def get(self, widget_id: str, *, namespace: str = "default") -> dict[str, Any] | None:
        with self._connection() as conn:
            row = conn.execute(
                "SELECT * FROM taglet_states WHERE namespace = ? AND widget_id = ?",
                (namespace, widget_id),
            ).fetchone()
        return self._row_to_dict(row) if row else None

    def patch(
        self,
        widget_id: str,
        *,
        namespace: str = "default",
        state: Any = None,
        submitted: bool | None = None,
        selected_label: str | None = None,
        message_id: str | int | None = None,
        expected_revision: int | None = None,
    ) -> dict[str, Any]:
        state_json: str | None = None
        if state is not None:
            state_json = state if isinstance(state, str) else json.dumps(state, ensure_ascii=False)
            if len(state_json.encode("utf-8")) > MAX_STATE_BYTES:
                raise ValueError(f"state exceeds {MAX_STATE_BYTES} bytes")
            json.loads(state_json)

        now = _utc_now()
        with self._connection() as conn:
            try:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute(
                    "SELECT * FROM taglet_states WHERE namespace = ? AND widget_id = ?",
                    (namespace, widget_id),
                ).fetchone()
                if row is None:
                    if expected_revision is not None and expected_revision != 0:
                        raise StateConflictError(
                            {
                                "widget_id": widget_id,
                                "state": None,
                                "state_json": None,
                                "submitted": False,
                                "selected_label": None,
                                "state_revision": 0,
                            }
                        )
                    conn.execute(
                        """INSERT INTO taglet_states
                           (namespace, widget_id, message_id, state_json, submitted, selected_label, state_revision, updated_at)
                           VALUES (?, ?, ?, ?, ?, ?, 1, ?)""",
                        (
                            namespace,
                            widget_id,
                            None if message_id is None else str(message_id),
                            state_json,
                            1 if submitted else 0,
                            selected_label,
                            now,
                        ),
                    )
                else:
                    current = self._row_to_dict(row)
                    if expected_revision is not None and int(expected_revision) != current["state_revision"]:
                        raise StateConflictError(current)
                    next_state = state_json if state is not None else row["state_json"]
                    next_submitted = (1 if submitted else 0) if submitted is not None else int(row["submitted"])
                    next_label = selected_label if selected_label is not None else row["selected_label"]
                    next_msg = str(message_id) if message_id is not None else row["message_id"]
                    conn.execute(
                        """UPDATE taglet_states
                           SET message_id = ?, state_json = ?, submitted = ?, selected_label = ?,
                               state_revision = state_revision + 1, updated_at = ?
                           WHERE namespace = ? AND widget_id = ?""",
                        (next_msg, next_state, next_submitted, next_label, now, namespace, widget_id),
                    )
                updated = conn.execute(
                    "SELECT * FROM taglet_states WHERE namespace = ? AND widget_id = ?",
                    (namespace, widget_id),
                ).fetchone()
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        return self._row_to_dict(updated)
