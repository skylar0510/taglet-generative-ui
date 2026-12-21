// Zero-dependency JS/TS parser for <option>, <action>, and <widget> blocks (batch & streaming).
const MAX_OPTIONS_PER_MESSAGE = 1;
const MAX_ACTIONS_PER_MESSAGE = 4;
const MAX_WIDGETS_PER_MESSAGE = 2;
const MAX_WIDGET_HTML_BYTES = 128 * 1024;
const MAX_TITLE_CHARS = 80;
const MAX_QUESTION_CHARS = 200;
const MAX_CHOICE_CHARS = 80;
const MAX_DETAIL_CHARS = 4000;
const FENCE_RE = /(^|\n)(```|~~~)[^\n]*\n[\s\S]*?(?:\n\2[ \t]*(?=\n|$)|$)/g;
const ATTRS = '(?:"[^"]*"|\'[^\']*\'|[^>"\'])*';
const TAG_RE = new RegExp(`<(?<tag>option|action|widget)(?<attrs>${ATTRS})>(?<body>[\\s\\S]*?)<\\/\\k<tag>\\s*>`, "gi");
const OPEN_TAG_RE = new RegExp(`<(?<tag>option|action|widget)(?<attrs>${ATTRS})(?:>[\\s\\S]*|$)$`, "i");
const ATTR_TITLE_RE = /\btitle\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const EXTERNAL_SCRIPT_RE = /<script\b[^>]*\bsrc\s*=[^>]*>[\s\S]*?<\/script\s*>|<script\b[^>]*\bsrc\s*=[^>]*\/?>/gi;
const EXTERNAL_STYLE_RE = /<link\b[^>]*\brel\s*=\s*(['"]?)stylesheet\1[^>]*>/gi;
const FORBIDDEN_TAG_RE = /<(iframe|object|embed|base|meta)\b[^>]*>[\s\S]*?<\/\1\s*>|<(iframe|object|embed|base|meta)\b[^>]*\/?>/gi;
const utf8Bytes = (s) => new TextEncoder().encode(s).length;
export function extractWidgetTitle(attrText = "") {
    const m = String(attrText).match(ATTR_TITLE_RE);
    if (!m)
        return "";
    return String(m[1] ?? m[2] ?? "")
        .trim()
        .slice(0, MAX_TITLE_CHARS);
}
export function sanitizeWidgetHtml(html = "") {
    // Repeat until nothing changes: a single pass can be defeated by nesting,
    // e.g. `<me<meta>ta http-equiv="refresh" ...>` collapses into a real <meta>.
    // Every pass only removes text, so the loop always ends.
    let current = String(html);
    for (;;) {
        const next = current
            .replace(EXTERNAL_SCRIPT_RE, "")
            .replace(EXTERNAL_STYLE_RE, "")
            .replace(FORBIDDEN_TAG_RE, "");
        if (next === current)
            return next.trim();
        current = next;
    }
}
const FNV64_OFFSET = 0xcbf29ce484222325n;
const FNV64_PRIME = 0x100000001b3n;
const FNV64_MASK = 0xffffffffffffffffn;
/**
 * Stable fallback message id derived from content (64-bit FNV-1a over UTF-8,
 * as `m-<16 hex>`). The Python package computes the same value, so a message
 * parsed on the server and on the client gets the same widget/action ids.
 */
export function contentMessageId(text = "") {
    let hash = FNV64_OFFSET;
    for (const byte of new TextEncoder().encode(String(text))) {
        hash ^= BigInt(byte);
        hash = (hash * FNV64_PRIME) & FNV64_MASK;
    }
    return `m-${hash.toString(16).padStart(16, "0")}`;
}
let warnedMissingMessageId = false;
function isProduction() {
    try {
        return (typeof process !== "undefined" &&
            process?.env?.NODE_ENV === "production");
    }
    catch {
        return false;
    }
}
/** One-time development warning when a caller leaves out `messageId`. */
export function warnMissingMessageId(where = "Taglet") {
    if (warnedMissingMessageId || isProduction())
        return;
    warnedMissingMessageId = true;
    if (typeof console !== "undefined" && console.warn) {
        console.warn(`[taglet] ${where}: no messageId given. Falling back to a content hash, ` +
            "so two messages with identical text will share widget and action state. " +
            "Pass your chat message's own id as messageId.");
    }
}
const hasMessageId = (id) => id !== undefined && id !== null && String(id).trim() !== "";
/** Returns the caller's messageId, or a content-hash fallback (with a dev warning). */
export function resolveMessageId(messageId, contentSource, where) {
    if (hasMessageId(messageId))
        return String(messageId);
    warnMissingMessageId(where);
    return contentMessageId(contentSource);
}
const BLOCK_ID_RE = /^(.+)-(?:act|w)-\d+$/;
/** Recovers the message id from a parser-generated id like `m-1-w-2` or `m-1-act-1`. */
export function messageIdFromBlockId(blockId) {
    const m = typeof blockId === "string" ? blockId.match(BLOCK_ID_RE) : null;
    return m ? m[1] : null;
}
function parseOptionPayload(raw) {
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch {
        return null;
    }
    if (!data || typeof data !== "object" || !Array.isArray(data.choices))
        return null;
    const choices = [];
    for (const item of data.choices) {
        if (typeof item !== "string")
            return null;
        const cleaned = item.trim();
        if (!cleaned || cleaned.length > MAX_CHOICE_CHARS)
            return null;
        choices.push(cleaned);
    }
    if (choices.length < 2 || choices.length > 4)
        return null;
    let question = "";
    if (data.question != null) {
        if (typeof data.question !== "string")
            return null;
        question = data.question.trim().slice(0, MAX_QUESTION_CHARS);
    }
    return { type: "option", question, choices, state: "open" };
}
function parseActionPayload(raw, actionId) {
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch {
        return null;
    }
    if (!data || typeof data !== "object")
        return null;
    const kind = String(data.type || data.kind || "confirm")
        .trim()
        .toLowerCase();
    if (!kind || kind.length > 32)
        return null;
    const rawTitle = data.title ?? data.prompt;
    if (typeof rawTitle !== "string")
        return null;
    const title = rawTitle.trim();
    if (!title || title.length > MAX_TITLE_CHARS)
        return null;
    const block = {
        type: "action",
        action_id: actionId,
        kind,
        title,
        state: "pending",
    };
    if (kind === "prompt") {
        block.prompt = String(data.prompt || title)
            .trim()
            .slice(0, MAX_TITLE_CHARS);
        if (typeof data.detail === "string" && data.detail.trim()) {
            block.detail = data.detail.trim().slice(0, MAX_DETAIL_CHARS);
        }
    }
    else {
        if (typeof data.due_at === "string" && data.due_at.trim())
            block.due_at = data.due_at.trim().slice(0, 40);
        if (typeof data.tag === "string" && data.tag.trim())
            block.tag = data.tag.trim().slice(0, 40);
        if (typeof data.note === "string" && data.note.trim())
            block.note = data.note.trim().slice(0, 200);
        if (data.payload && typeof data.payload === "object" && !Array.isArray(data.payload))
            block.payload = data.payload;
    }
    return block;
}
function buildWidgetBlock({ widgetId, title, html = null, pending = false }) {
    const block = {
        type: "widget",
        widget_id: widgetId,
        title: String(title || "")
            .trim()
            .slice(0, MAX_TITLE_CHARS),
        pending: Boolean(pending),
    };
    if (!pending && html !== null) {
        const cleaned = sanitizeWidgetHtml(html);
        if (utf8Bytes(cleaned) > MAX_WIDGET_HTML_BYTES) {
            block.html = "";
            block.error = "widget_too_large";
            return block;
        }
        block.html = cleaned;
    }
    return block;
}
function fenceSpans(text) {
    const spans = [];
    FENCE_RE.lastIndex = 0;
    let m;
    while ((m = FENCE_RE.exec(text)) !== null) {
        spans.push([m.index, m.index + m[0].length]);
    }
    return spans;
}
const inSpans = (pos, spans) => spans.some(([s, e]) => pos >= s && pos < e);
export function parseMessage(text, { messageId, streaming = false } = {}) {
    const source = String(text || "");
    if (!source)
        return [];
    messageId = resolveMessageId(messageId, source, "parseMessage");
    const fences = fenceSpans(source);
    const blocks = [];
    let cursor = 0;
    const counts = { option: 0, action: 0, widget: 0 };
    const emitText = (chunk) => {
        if (chunk.trim())
            blocks.push({ type: "text", text: chunk.trim() });
    };
    TAG_RE.lastIndex = 0;
    let m;
    while ((m = TAG_RE.exec(source)) !== null) {
        if (inSpans(m.index, fences))
            continue;
        const tag = m.groups.tag.toLowerCase();
        const body = m.groups.body;
        let parsed = null;
        if (tag === "option" && counts.option < MAX_OPTIONS_PER_MESSAGE) {
            parsed = parseOptionPayload(body);
        }
        else if (tag === "action" && counts.action < MAX_ACTIONS_PER_MESSAGE) {
            parsed = parseActionPayload(body, `${messageId}-act-${counts.action + 1}`);
        }
        else if (tag === "widget" && counts.widget < MAX_WIDGETS_PER_MESSAGE) {
            parsed = buildWidgetBlock({
                widgetId: `${messageId}-w-${counts.widget + 1}`,
                title: extractWidgetTitle(m.groups.attrs),
                html: body,
                pending: false,
            });
        }
        if (!parsed)
            continue;
        emitText(source.slice(cursor, m.index));
        counts[tag] += 1;
        blocks.push(parsed);
        cursor = m.index + m[0].length;
    }
    const tail = source.slice(cursor);
    if (streaming && tail) {
        const tailFences = fenceSpans(tail);
        const openMatch = tail.match(OPEN_TAG_RE);
        if (openMatch && !inSpans(openMatch.index, tailFences)) {
            const openTag = openMatch.groups.tag.toLowerCase();
            emitText(tail.slice(0, openMatch.index));
            if (openTag === "widget" && counts.widget < MAX_WIDGETS_PER_MESSAGE) {
                blocks.push(buildWidgetBlock({
                    widgetId: `${messageId}-w-${counts.widget + 1}`,
                    title: extractWidgetTitle(openMatch.groups.attrs),
                    pending: true,
                }));
            }
            return blocks;
        }
    }
    emitText(tail);
    return blocks;
}
export class StreamParser {
    constructor({ messageId } = {}) {
        // Left undefined, each feed()/finish() derives the id from the text so far;
        // the final ids match parseMessage() on the complete text.
        this.messageId = messageId;
        this._buffer = "";
    }
    feed(delta = "") {
        if (delta)
            this._buffer += delta;
        return parseMessage(this._buffer, {
            messageId: this.messageId,
            streaming: true,
        });
    }
    finish() {
        return parseMessage(this._buffer, {
            messageId: this.messageId,
            streaming: false,
        });
    }
}
