import tempfile
import unittest
from pathlib import Path

from taglet import (
    SQLiteWidgetStateStore,
    StateConflictError,
    StreamParser,
    parse_message,
    sanitize_widget_html,
)


class TagletParserTests(unittest.TestCase):
    def test_parses_all_three_tiers_in_order(self):
        text = (
            'Here is a quick tracker:\n'
            '<widget title="A > B Habits"><div class="tl-card">Hi</div><script src="https://evil.test/x.js"></script></widget>\n'
            '<action>{"type":"prompt","title":"Compare plans","detail":"Focus on speed"}</action>\n'
            '<action>{"type":"confirm","title":"Book meeting","due_at":"2026-05-15T14:00","tag":"Work"}</action>\n'
            '<option>{"question":"Pick one","choices":["A","B"]}</option>'
        )
        blocks = parse_message(text, message_id=42)
        self.assertEqual([b["type"] for b in blocks], ["text", "widget", "action", "action", "option"])
        self.assertEqual(blocks[1]["title"], "A > B Habits")
        self.assertNotIn("evil.test", blocks[1]["html"])
        self.assertEqual(blocks[2]["kind"], "prompt")
        self.assertEqual(blocks[2]["detail"], "Focus on speed")
        self.assertEqual(blocks[3]["kind"], "confirm")
        self.assertEqual(blocks[3]["tag"], "Work")
        self.assertEqual(blocks[4]["choices"], ["A", "B"])

    def test_ignores_tags_inside_fenced_code_blocks(self):
        text = 'Example:\n```xml\n<option>{"choices":["X","Y"]}</option>\n```\nDone.'
        blocks = parse_message(text)
        self.assertEqual(len(blocks), 1)
        self.assertEqual(blocks[0]["type"], "text")

    def test_streaming_shields_unclosed_option_action_and_emits_pending_widget(self):
        stream = StreamParser(message_id="s1")
        mid1 = stream.feed('Thinking...\n<option>{"question":"Pick')
        self.assertEqual(mid1, [{"type": "text", "text": "Thinking..."}])

        mid2 = stream.feed(' one","choices":["A","B"]}</option>\n<widget title="Weather"><div class="tl-card">')
        self.assertEqual([b["type"] for b in mid2], ["text", "option", "widget"])
        self.assertTrue(mid2[2]["pending"])
        self.assertEqual(mid2[2]["title"], "Weather")

        done = stream.feed("Sunny</div></widget>")
        self.assertFalse(done[2]["pending"])
        self.assertIn("Sunny", done[2]["html"])

    def test_oversized_widget_returns_explicit_error_without_corrupting_html(self):
        huge = "<div>" + ("x" * (130 * 1024)) + "</div>"
        blocks = parse_message(f'<widget title="Big">{huge}</widget>')
        self.assertEqual(blocks[0]["error"], "widget_too_large")
        self.assertEqual(blocks[0]["html"], "")

    def test_sanitizer_strips_external_resources_and_frames(self):
        raw = '<link rel="stylesheet" href="https://a.test/x.css"><iframe src="https://b.test"></iframe><button>OK</button>'
        cleaned = sanitize_widget_html(raw)
        self.assertEqual(cleaned, "<button>OK</button>")


class SQLiteStateStoreTests(unittest.TestCase):
    def test_memory_db_persists_across_calls_and_handles_conflict(self):
        with SQLiteWidgetStateStore(":memory:") as store:
            v1 = store.patch("w-1", state={"count": 1}, message_id="m1")
            self.assertEqual(v1["state_revision"], 1)
            self.assertEqual(store.get("w-1")["state"], {"count": 1})

            v2 = store.patch("w-1", state={"count": 2}, submitted=True, expected_revision=1)
            self.assertEqual(v2["state_revision"], 2)
            self.assertTrue(v2["submitted"])

            with self.assertRaises(StateConflictError) as ctx:
                store.patch("w-1", state={"count": 3}, expected_revision=1)
            self.assertEqual(ctx.exception.current["state_revision"], 2)

    def test_file_db_closes_connections_cleanly(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = SQLiteWidgetStateStore(Path(tmp) / "state.sqlite3")
            v1 = store.patch("w-2", state={"ok": True})
            self.assertEqual(v1["state_revision"], 1)
            self.assertEqual(store.get("w-2")["state"], {"ok": True})


if __name__ == "__main__":
    unittest.main()
