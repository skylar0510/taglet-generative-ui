# taglet-ui (Python)

Zero-dependency Python parser, HTML sanitizer, and cross-device SQLite state store for Taglet (`<option>`, `<action>`, `<widget>`).

## Usage

```python
from taglet import parse_message, StreamParser, SQLiteWidgetStateStore

blocks = parse_message(assistant_text, message_id="msg-1")
```

## Tests

```bash
PYTHONPATH=. python3 -m unittest discover -s tests -v
```
