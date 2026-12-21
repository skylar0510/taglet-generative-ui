# `@taglet/web`

Zero-DSL generative chat UI components (`<option>`, `<action>`, and sandboxed HTML `<widget>`) plus a zero-dependency JS/TS parser (`@taglet/web/core`) for React / PWA chat frontends.

## Exports

- `@taglet/web` — React components (`TagletProvider`, `TagletBlocks`, `OptionCard`, `ActionCard`, `WidgetCard`) + all core exports.
- `@taglet/web/core` — Framework-agnostic `parseMessage`, `StreamParser`, `contentMessageId`, `buildSandboxedWidget` (what `WidgetCard` mounts), `buildWidgetShell`, `isWidgetMessageSource`, `buildWidgetDocument`, `widgetCSP`, `widgetThemeCSS`, `createLocalStateStore`, `createRemoteStateStore`, and `widgetRequest`.
- `@taglet/web/styles.css` — Optional default light & dark stylesheet.

## Quick Example

```jsx
import { TagletProvider, TagletBlocks, parseMessage } from "@taglet/web";
import "@taglet/web/styles.css";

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
