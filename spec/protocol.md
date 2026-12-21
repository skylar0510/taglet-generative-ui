# Taglet Protocol Specification (v0.1)

Taglet embeds lightweight UI blocks directly inside standard LLM Markdown responses using three XML-like tags: `<option>`, `<action>`, and `<widget>`.

Tags inside fenced Markdown code blocks (` ``` ` or `~~~`) are ignored by the parser. During streaming (`streaming=true`), unclosed `<option>` and `<action>` tags at the tail are shielded from raw JSON flicker, while an unclosed `<widget>` emits a `pending: true` skeleton block with its `title`.

## 1. `<option>` (Single Choice Card)

```xml
<option>{"question":"Which plan do you prefer?","choices":["Option A","Option B","Option C"]}</option>
```

- `question`: optional string (≤ 200 chars).
- `choices`: required array of 2–4 non-empty strings (each ≤ 80 chars).
- At most 1 per assistant message. Invalid JSON falls back to plain text.

## 2. `<action>` (Follow-up Pills & Confirm Cards)

Parsers accept up to **4** `<action>` blocks per assistant message (the recommended system prompt guides models to emit 1–2 unless more are needed).

### Follow-up Prompt Pill (`type: "prompt"`)
```xml
<action>{"type":"prompt","title":"Compare the two plans","detail":"Focus on latency and cost"}</action>
```
- Consecutive `prompt` actions render as a horizontal wrapping row of glass pills.
- Tapping one sends `title` (plus optional `detail` injected into model context without cluttering the chat bubble) and marks the group as resolved.

### Confirmable Action Card (`type: "confirm"` or custom type)
```xml
<action>{"type":"confirm","title":"Submit design review on Thu","due_at":"2026-05-15T14:00","tag":"Product","payload":{"kind":"task"}}</action>
```
- `title`: required string (≤ 80 chars).
- `due_at`, `tag`, `note`, `payload`: optional metadata passed to the host `onActionConfirm(action)` callback.
- Supports state transitions: `pending` → `added` / `done` / `expired`.

## 3. `<widget>` (Sandboxed Interactive HTML)

```xml
<widget title="Weekly Habit Tracker">
  <div class="tl-stack">
    <div class="tl-card">...</div>
    <button class="tl-btn" onclick="window.Taglet.sendPrompt('Logged today!')">Send</button>
  </div>
</widget>
```

- At most 2 widgets per assistant message; maximum HTML payload is 128 KiB UTF-8 (oversized widgets emit `html: ""` and `error: "widget_too_large"` instead of truncating HTML).
- Host strips `<script src>`, `<link rel="stylesheet">`, `<iframe>`, `<object>`, `<embed>`, `<base>`, `<meta>` and enforces `connect-src 'none'` CSP (with optional host-configured `allowedImageSources`).
- Web hosts run the widget document in a nested `sandbox="allow-scripts"` frame inside a sandbox shell whose CSP has `frame-src 'none'; child-src 'none'`, so the widget cannot navigate itself to an outside page. Hosts accept bridge messages only when `event.source.parent` is that shell; if the nested frame loads a second document anyway, the shell removes it and posts `{ tl_shell: 1, event: "navigated" }`.
- Native (WKWebView) hosts allow only the initial `about:blank` main-frame load (plus in-page anchors), accept bridge messages only from that frame, block the network with a content rule list, and use a non-persistent data store.
- Widget and action ids are `<messageId>-w-<n>` / `<messageId>-act-<n>`. Hosts should pass the chat message's own id; without one, parsers fall back to `m-<64-bit FNV-1a of the UTF-8 text, 16 hex>` (identical in the JS and Python parsers).
- Host injects `window.Taglet` (with optional compatibility alias):
  - `getState()` / `setState(patch)` / `saveState(json)` (JSON ≤ 4 KiB)
  - `sendPrompt(displayText, detail?)` (user-gesture gated, one submission lock)
  - `sendImage(dataUrl, caption?)` (PNG/JPEG/WebP data URL ≤ 6 MiB, user-gesture gated)
  - `copyText(text)` (user-gesture gated)
  - `callAction(name, payload)` (user-gesture gated host extension hook)
  - `resize(height)` (auto-measured via `ResizeObserver` / `MutationObserver`)
- Host injects zero-specificity theme CSS (`--tl-*` tokens, `.tl-*` helpers, `:where(button)` defaults) that adapts to light and neutral-charcoal dark mode without overriding widget-authored styles.

## 4. Optional Remote State Sync HTTP Contract

For cross-device persistence (e.g., Web ↔ SwiftUI), `createRemoteStateStore(localStore, api, { endpoint })` and `SQLiteStateStore` use optimistic concurrency control via `state_revision`:

- **`GET <endpoint(widget_id)>`** → `200 OK`:
  ```json
  {
    "widget_id": "msg-1-w-1",
    "state": { "cups": 4 },
    "submitted": false,
    "selected_label": null,
    "state_revision": 2
  }
  ```
- **`PATCH <endpoint(widget_id)>`** request body:
  ```json
  {
    "state": { "cups": 5 },
    "submitted": true,
    "selected_label": "Logged 5 cups",
    "expected_revision": 2
  }
  ```
- **`200 OK`** returns the updated record with incremented `state_revision`.
- **`409 Conflict`** returns `{ "current": { ...latest record... } }` so clients can reconcile and retry once with the latest `expected_revision`.
