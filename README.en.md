# Taglet (`taglet-generative-ui`)

[简体中文](README.md) | **English**

> A lightweight, fork-friendly chat UI kit that lets any LLM emit `<option>` (choice cards), `<action>` (follow-up pills & confirm cards), and `<widget>` (sandboxed HTML mini-apps) inside normal Markdown replies — ready for custom **React / PWA** and **SwiftUI** chat frontends.

<p align="center">
  <img src="assets/showcase.png" alt="Taglet Light and Dark Mode Showcase" width="820" />
</p>

## What Is This & What Does It Save You From Building?

When building your own AI chat frontend (a personal agent, an AI companion, or a custom chat tool), plain text isn't always the best interface — yet adopting a heavy agent framework or inventing a custom UI DSL is often overkill.

**Taglet** packages a pragmatic three-tier UI layer that you can **drop in as-is** or **fork and restyle** to match your own app:

| Tier | Tag | Surface | Typical Uses |
|---|---|---|---|
| **L1 · Option** | `<option>` | JSON → Native choice card | 2–4 clear choices so the user doesn't have to type (picking a direction, pace, or preference) |
| **L2 · Action** | `<action>` | JSON → Pill / Confirm card | One-tap follow-up / predicted reply pills (`type: "prompt"`) or confirmation before running an action (`type: "confirm"`) |
| **L3 · Widget** | `<widget>` | Sandboxed HTML/JS mini-page | Interactive explanations & teaching visuals, mini-games, multi-field forms, habit trackers, calculators, order/filter cards |

Because **`<widget>` is essentially an embedded mini web page right inside the chat**, it shines in **teaching and visual explanation scenarios** (much like ChatGPT's interactive UI): instead of explaining a concept with a wall of text, the AI can render a live interactive example with sliders, step-by-step diagrams, or playable demos directly in the reply.

What's already wired up under the hood:
- **Batch & streaming parsers (Python + JS)**: Zero external dependencies; ignores tags inside fenced code blocks, shields unclosed `<option>`/`<action>` tags while streaming so raw JSON doesn't flicker, and shows a live skeleton while a `<widget>` streams in.
- **Sandboxed widget runtime & bridge**: Widgets run in a two-layer sandbox: an offline CSP (`connect-src 'none'`), plus an outer shell whose `frame-src 'none'` stops a widget from navigating itself to an outside page; on iOS / macOS, network-blocking rules, a navigation allowlist and a non-persistent data store. Also user-gesture checks, `window.Taglet` bridge (`sendPrompt`, `callAction`, `sendImage`, `copyText`, `setState`), plus text-summary fallback and Retry on runtime errors.
- **Optional cross-device state sync**: Local storage by default, plus an optional SQLite store with optimistic locking (`state_revision`) if you sync widget state between Web and SwiftUI.
- **Easy to restyle**: Ships with a clean light/dark default theme as a starting point, while keeping CSS variables and components decoupled so you can replace the look freely.

## Repository Layout

| Module | Path | Description |
|---|---|---|
| **Spec & Prompts** | [`spec/`](spec/) | Tag grammar, bridge & sync contract, plus scenario-first [`SYSTEM_PROMPT.md`](spec/SYSTEM_PROMPT.md) / [`SYSTEM_PROMPT.zh-CN.md`](spec/SYSTEM_PROMPT.zh-CN.md) |
| **Python** | [`packages/python`](packages/python/) | Streaming/batch tag parser, HTML sanitizer, and optional SQLite state store |
| **Web / React** | [`packages/web`](packages/web/) | Precompiled ESM + `.d.ts` parser & sandbox core (`@taglet/web/core`), React components, and default stylesheet |
| **SwiftUI** | [`packages/swift`](packages/swift/) | SwiftPM package (`TagletKit` + `TagletUI`) for iOS 17+ / macOS 14+ |
| **Playground** | [`examples/playground`](examples/playground/index.html) | Zero-build HTML playground with all 3 tiers + live `parseMessage` preview |

## How to Use

### 1. Add & Adapt the System Prompt
Open [`spec/SYSTEM_PROMPT.md`](spec/SYSTEM_PROMPT.md) (or [`spec/SYSTEM_PROMPT.zh-CN.md`](spec/SYSTEM_PROMPT.zh-CN.md) for Chinese):
- The first half is a **concise, general-purpose template** ready to copy-paste as-is;
- The second half includes **optional scenario add-ons** (interactive teaching visuals, Personal Agent tool workflows like ordering food or reminders, and companion mini-games) that you can mix in as needed.

### 2. Parse Model Output (Python or JS)

Python:
```python
from taglet import parse_message

blocks = parse_message(assistant_text)
# Ordered blocks: {"type": "text" | "option" | "action" | "widget", ...}
```

JavaScript / TypeScript (works directly in the browser or Node, no Python backend required):
```js
import { parseMessage, StreamParser } from "@taglet/web/core";

const blocks = parseMessage(assistantText, { messageId: "msg-1" });
```

### 3. Render in React / PWA
```jsx
import { TagletProvider, TagletBlocks, parseMessage } from "@taglet/web";
import "@taglet/web/styles.css"; // Optional — copy or replace with your own stylesheet

const blocks = parseMessage(message.text, { messageId: message.id });

<TagletProvider
  dark={isDark}
  onSendPrompt={(text, detail) => chat.send(text, { hiddenDetail: detail })}
  onActionConfirm={(action) => handleConfirmAction(action)}
  onCallAction={(name, payload) => handleWidgetAction(name, payload)}
>
  <TagletBlocks
    blocks={blocks}
    messageId={message.id}
    renderText={(text) => <Markdown>{text}</Markdown>}
    onSelectOption={(_block, _index, choice) => chat.send(choice)}
  />
</TagletProvider>
```

Pass your chat message's own id as `messageId`: widget and follow-up pill state is scoped by it. Without it, Taglet falls back to a hash of the message text (with a development warning), so two messages with identical text share state.

### 4. Render in SwiftUI
Add `packages/swift` via Swift Package Manager (`TagletKit` + `TagletUI`) and pass your parsed blocks into `TagletWidgetView`, `TagletActionGroup`, `TagletActionCard`, or `TagletOptionCard`. Customize colors via `.environment(\.tagletStyle, ...)` or fork the views directly.

### 5. Try the Interactive Playground
Serve the repo root over a local HTTP server (required for ES modules):
```bash
python3 -m http.server 8765
# Open http://localhost:8765/examples/playground/
```

## Security Boundary

- A widget can't reach the network or navigate away, but the text it sends with `sendPrompt` and the name and payload of `callAction` are written by the model. Allowlist `callAction` names, re-validate `payload` on the host, and ask the user again before anything that spends money or sends something out.
- `WidgetCard` wires the isolation up for you. If you mount the iframe yourself, use `buildSandboxedWidget()` for its `srcdoc` and check senders with `isWidgetMessageSource(e.source, iframe.contentWindow)` (see `examples/playground`); never mount the result of `buildWidgetDocument()` directly in the host page.

## Running Tests

```bash
# Python (stdlib unittest, zero external dependencies)
PYTHONPATH=packages/python python3 -m unittest discover -s packages/python/tests -v

# Web (Node 20+ native test runner)
node --test packages/web/tests/*.test.js

# Swift (builds TagletKit + TagletUI and runs XCTest)
swift test --package-path packages/swift
```

## License

MIT © Taglet Contributors
