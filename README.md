# Taglet（`taglet-generative-ui`）

**简体中文** | [English](README.en.md)

> 一套轻量、可自由魔改的聊天交互 UI 插件包：让大模型在普通对话里按需输出 `<option>`（单选卡）、`<action>`（追问胶囊 / 确认卡）和 `<widget>`（沙盒 HTML 小组件），可直接接入自建的 **React / PWA** 或 **SwiftUI** 聊天前端。

<p align="center">
  <img src="assets/showcase.png" alt="Taglet 浅色与深色模式效果预览" width="820" />
</p>

## 这是什么，能帮你省下什么？

很多人在自己搭 AI 聊天前端（无论是私人助手、AI 伴侣还是工具型对话应用）时，都会遇到同一个需求：有些回复光靠纯文字不够顺手，但又不想引入一整套重型 Agent 框架或让模型去学复杂的私有语法。

这个仓库把一套已经跑通的三层交互组件拆了出来，你可以**直接当依赖引入**，也可以**直接 Fork 走改成自己的视觉风格**：

| 层级 | 标签 | 形态 | 常见用法 |
|---|---|---|---|
| **L1 · 选项** | `<option>` | JSON → 原生单选卡 | 2–4 个明确选项，帮用户少打字（如选话题、选节奏、做偏好确认） |
| **L2 · 动作** | `<action>` | JSON → 胶囊 / 确认卡 | 快捷追问/预测接话按钮（`type: "prompt"`），或执行操作前的确认卡（`type: "confirm"`） |
| **L3 · 小组件** | `<widget>` | 沙盒 HTML/JS 小网页 | 教学可视化演示、交互式举例、互动小游戏、多字段表单、习惯打卡、计算器、点单/筛选卡片 |

其中 **`<widget>` 本质上是一段嵌在聊天气泡里的轻量网页**——除了表单和打卡，它特别适合**教学讲解与交互式举例**（类似智能生成式 UI：与其靠大段文字解释概念，不如让 AI 直接画一个可拖动参数、可点击演示的小图解或交互实验，边看边玩）。

仓库里已经帮你处理好这些比较琐碎的底层细节：
- **协议解析与流式防闪烁**：Python 和 JS 两端都有零依赖解析器，自动忽略代码块里的示例标签；流式输出时不会把半截 JSON 闪到屏幕上，`<widget>` 生成期间会先显示加载骨架屏。
- **小组件安全隔离与桥接**：小组件跑在两层沙盒里：CSP 禁止联网，外层壳页面的 `frame-src 'none'` 拦住小组件把自己跳到外部网页；iOS / macOS 端另有网络拦截规则、导航白名单和非持久化存储。另有手势校验、`window.Taglet` 桥接（`sendPrompt` / `callAction` / `sendImage` / `copyText` / `setState`），以及运行出错时的纯文本降级与重试。
- **跨端状态同步（可选）**：默认使用本地存储；如果你同时有 Web 和 iOS/macOS 客户端，也可以接上仓库里的 SQLite 乐观锁存储（`state_revision`）同步组件状态。
- **样式可完全替换**：自带一套克制的浅色/深色默认主题作为起点，但组件结构和 CSS 变量都尽量解耦，方便你按自己的前端风格重新设计。

## 目录结构

| 模块 | 路径 | 说明 |
|---|---|---|
| **协议与提示词** | [`spec/`](spec/) | 标签协议说明，以及按「场景优先」整理的 [`SYSTEM_PROMPT.zh-CN.md`](spec/SYSTEM_PROMPT.zh-CN.md) / [`SYSTEM_PROMPT.md`](spec/SYSTEM_PROMPT.md) |
| **Python** | [`packages/python`](packages/python/) | 批处理/流式解析器、HTML 清洗器与可选的 SQLite 状态存储 |
| **Web / React** | [`packages/web`](packages/web/) | 预编译 ESM + `.d.ts` 解析与沙盒核心（`@taglet/web/core`）、React 组件与默认样式 |
| **SwiftUI** | [`packages/swift`](packages/swift/) | 适用于 iOS 17+ / macOS 14+ 的 SwiftPM 包（`TagletKit` + `TagletUI`） |
| **演练场** | [`examples/playground`](examples/playground/index.html) | 无需构建即可本地打开的三层交互 + 实时解析演示页 |

## 如何使用

### 1. 给模型加上系统提示词
打开 [`spec/SYSTEM_PROMPT.zh-CN.md`](spec/SYSTEM_PROMPT.zh-CN.md)（英文见 [`spec/SYSTEM_PROMPT.md`](spec/SYSTEM_PROMPT.md)）：
- 文件前半部分是一份**精简、通用、可直接复制**的基础提示词；
- 后半部分附带了**可选增强场景示例**（教学可视化演示、Personal Agent 对接外卖/日程等工具接口、日常陪伴与小游戏），你可以按自己的应用方向按需拼接或删改。

### 2. 解析模型回复（后端 Python 或前端 JS 均可）

Python：
```python
from taglet import parse_message

blocks = parse_message(assistant_text)
# 返回有序块列表：{"type": "text" | "option" | "action" | "widget", ...}
```

JavaScript / TypeScript（纯前端即可解析，不强制依赖 Python 后端）：
```js
import { parseMessage, StreamParser } from "@taglet/web/core";

const blocks = parseMessage(assistantText, { messageId: "msg-1" });
```

### 3. 接入 React / PWA
```jsx
import { TagletProvider, TagletBlocks, parseMessage } from "@taglet/web";
import "@taglet/web/styles.css"; // 如果你想完全自己写样式，可以不引入或直接拷贝修改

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

`messageId` 请传聊天消息自己的 id：小组件和追问胶囊的状态都按它区分。不传时会退回用消息内容的哈希（开发模式下会打一条警告），内容完全相同的两条消息会共用状态。

### 4. 接入 SwiftUI
通过 Swift Package Manager 引入 `packages/swift`（`TagletKit` + `TagletUI`），将解析后的块传入 `TagletWidgetView`、`TagletActionGroup`、`TagletActionCard` 或 `TagletOptionCard`，可通过 `.environment(\.tagletStyle, ...)` 调整配色，或直接 Fork 修改视图。

### 5. 本地打开 Playground 看看效果
由于页面直接加载 ES Module，在仓库根目录起一个本地静态服务即可：
```bash
python3 -m http.server 8765
# 浏览器访问 http://localhost:8765/examples/playground/
```

## 安全边界

- 小组件不能联网，也不能跳到别的页面；但它发出的 `sendPrompt` 文本和 `callAction` 的名字、参数都是模型写的。宿主请对 `callAction` 的名字做白名单，在宿主侧重新校验 `payload`，涉及花钱或对外发送的动作再让用户确认一次。
- 用 `WidgetCard` 时这些隔离已经接好。如果自己挂 iframe，请用 `buildSandboxedWidget()` 生成 `srcdoc`，并用 `isWidgetMessageSource(e.source, iframe.contentWindow)` 校验消息来源（参考 `examples/playground`）；不要直接把 `buildWidgetDocument()` 的结果挂进宿主页面。

## 运行测试

```bash
# Python（仅标准库 unittest）
PYTHONPATH=packages/python python3 -m unittest discover -s packages/python/tests -v

# Web（Node 20+ 原生 test runner）
node --test packages/web/tests/*.test.js

# Swift（编译 TagletKit + TagletUI 并运行 XCTest）
swift test --package-path packages/swift
```

## 开源协议

MIT © Taglet Contributors
