import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  StreamParser,
  buildSandboxedWidget,
  buildWidgetDocument,
  buildWidgetShell,
  contentMessageId,
  isWidgetMessageSource,
  messageIdFromBlockId,
  parseMessage,
  resolveMessageId,
  sanitizeWidgetHtml,
  widgetCSP,
} from "../dist/core.js";

const inlineScripts = (html) =>
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

// --- M1: sandbox shell -----------------------------------------------------

test("sanitizer cannot be bypassed by nesting forbidden tags", () => {
  const nested =
    '<me<meta>ta http-equiv="refresh" content="0;url=https://evil.example">' +
    '<ifr<iframe></iframe>ame src="https://evil.example"></iframe>' +
    '<scr<script src="x.js"></script>ipt src="https://evil.example/a.js"></script>' +
    "<p>kept</p>";
  const cleaned = sanitizeWidgetHtml(nested);
  assert.doesNotMatch(cleaned, /<\s*(meta|iframe)\b/i);
  assert.doesNotMatch(cleaned, /evil\.example/);
  assert.match(cleaned, /<p>kept<\/p>/);
  // The parser runs the same sanitizer on widget bodies.
  const [block] = parseMessage(`<widget title="T">${nested}</widget>`, {
    messageId: "m1",
  });
  assert.doesNotMatch(block.html, /<\s*meta\b/i);
});

test("widget CSP blocks nested frames and workers' child contexts", () => {
  const csp = widgetCSP();
  assert.match(csp, /frame-src 'none'/);
  assert.match(csp, /child-src 'none'/);
  assert.match(csp, /connect-src 'none'/);
});

test("sandbox shell carries the CSP before any script and embeds the widget safely", () => {
  const shell = buildSandboxedWidget(
    '<button>Go</button><script>var s="</script>";</script>',
    { widgetId: "m1-w-1", title: 'Quiz "1"' },
  );
  const cspAt = shell.indexOf('http-equiv="Content-Security-Policy"');
  assert.ok(cspAt > 0 && cspAt < shell.indexOf("<script>"));
  assert.match(shell, /frame-src 'none'; child-src 'none'/);
  // The widget document travels as a JS string: no raw "</" can end the shell script.
  const scripts = inlineScripts(shell);
  assert.equal(scripts.length, 1);
  assert.doesNotMatch(scripts[0], /<\//);
});

function runShell(shell) {
  const posted = [];
  const listeners = {};
  const frame = {
    attrs: {},
    removed: false,
    setAttribute(k, v) {
      this.attrs[k] = v;
    },
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
    remove() {
      this.removed = true;
    },
  };
  const appended = [];
  const context = {
    document: {
      createElement: (tag) => {
        assert.equal(tag, "iframe");
        return frame;
      },
      body: { appendChild: (el) => appended.push(el) },
    },
    window: { parent: { postMessage: (data, origin) => posted.push({ data, origin }) } },
  };
  vm.runInNewContext(inlineScripts(shell)[0], context);
  return { frame, appended, posted, fireLoad: () => listeners.load() };
}

test("shell mounts the widget in a nested allow-scripts frame", () => {
  const doc = buildWidgetDocument("<p>hi</p>", { widgetId: "w", nested: true });
  const { frame, appended } = runShell(buildWidgetShell(doc, { title: "Quiz" }));
  assert.deepEqual(appended, [frame]);
  assert.equal(frame.attrs.sandbox, "allow-scripts");
  assert.equal(frame.attrs.title, "Quiz");
  assert.equal(frame.srcdoc, doc);
});

test("shell tears the widget down and tells the host when it loads a second page", () => {
  const { frame, posted, fireLoad } = runShell(
    buildSandboxedWidget("<p>hi</p>", { widgetId: "w" }),
  );
  fireLoad();
  assert.equal(frame.removed, false);
  assert.deepEqual(posted, []);
  fireLoad(); // e.g. the widget set location.href and the browser still navigated
  assert.equal(frame.removed, true);
  assert.equal(posted.length, 1);
  assert.equal(posted[0].data.tl_shell, 1);
  assert.equal(posted[0].data.event, "navigated");
});

function runBridge(doc) {
  const bridge = inlineScripts(doc).find((s) => s.includes("window.Taglet=api"));
  const host = { sent: [], postMessage(d) { this.sent.push(d); } };
  const shell = { sent: [], postMessage(d) { this.sent.push(d); }, parent: host };
  const listeners = {};
  const noop = () => {};
  const win = {
    parent: shell,
    addEventListener: (type, fn) => {
      listeners[type] = fn;
    },
    dispatchEvent: noop,
  };
  const context = {
    window: win,
    document: {
      readyState: "complete",
      documentElement: { classList: { add: noop } },
      body: null,
      addEventListener: noop,
      querySelectorAll: () => [],
    },
    TextEncoder,
    setTimeout: noop,
    requestAnimationFrame: noop,
    CustomEvent: class {},
    Promise,
    JSON,
    Object,
    Math,
    String,
    Number,
    Array,
    isFinite,
  };
  vm.runInNewContext(bridge, context);
  return { api: win.Taglet, host, shell, onMessage: listeners.message };
}

test("nested bridge talks to the host, not to the shell", async () => {
  const { api, host, shell, onMessage } = runBridge(
    buildWidgetDocument("<p>x</p>", { widgetId: "w-1", nested: true }),
  );
  const pending = api.copyText("hello");
  const req = host.sent.find((m) => m.action === "copyText");
  assert.ok(req, "request should go to window.parent.parent");
  assert.equal(shell.sent.length, 0);
  // A reply claiming to come from the shell is ignored; the host's is accepted.
  onMessage({ source: shell, data: { tl_reply: 1, request: req.request, result: { ok: "forged" } } });
  onMessage({ source: host, data: { tl_reply: 1, request: req.request, result: { ok: true } } });
  assert.deepEqual(await pending, { ok: true });
});

test("standalone bridge (nested: false) still talks to its parent", () => {
  const { api, host, shell } = runBridge(
    buildWidgetDocument("<p>x</p>", { widgetId: "w-1" }),
  );
  api.copyText("hello");
  assert.ok(shell.sent.some((m) => m.action === "copyText"));
  assert.equal(host.sent.length, 0);
});

test("host accepts messages only from the widget frame inside its own shell", () => {
  const shell = {};
  const widget = { parent: shell };
  const navigatedElsewhere = { parent: {} };
  const hostile = {
    get parent() {
      throw new Error("cross-origin");
    },
  };
  assert.equal(isWidgetMessageSource(widget, shell), true);
  assert.equal(isWidgetMessageSource(shell, shell), false);
  assert.equal(isWidgetMessageSource(navigatedElsewhere, shell), false);
  assert.equal(isWidgetMessageSource(hostile, shell), false);
  assert.equal(isWidgetMessageSource(null, shell), false);
  assert.equal(isWidgetMessageSource(widget, null), false);
});

// --- M3: messageId fallback -----------------------------------------------

test("contentMessageId is 64-bit FNV-1a and matches the Python package", () => {
  assert.equal(contentMessageId(""), "m-cbf29ce484222325");
  assert.equal(contentMessageId("hello"), "m-a430d84680aabd0b");
  assert.equal(contentMessageId("你好 <widget>"), "m-83edb59b515f4ccb");
});

test("messages parsed without messageId no longer share ids", () => {
  const first = '<action>{"type":"prompt","title":"More"}</action><widget title="A"><p>a</p></widget>';
  const second = '<action>{"type":"prompt","title":"Less"}</action><widget title="B"><p>b</p></widget>';
  const a = parseMessage(first);
  const b = parseMessage(second);
  assert.notEqual(a[0].action_id, b[0].action_id);
  assert.notEqual(a[1].widget_id, b[1].widget_id);
  assert.doesNotMatch(a[1].widget_id, /^msg-/);
  // Stable for the same text, so state survives a reload.
  assert.equal(parseMessage(first)[1].widget_id, a[1].widget_id);
  assert.equal(a[1].widget_id, `${contentMessageId(first)}-w-1`);
  // Explicit ids are kept as they are.
  assert.equal(parseMessage(first, { messageId: 9 })[1].widget_id, "9-w-1");
});

test("StreamParser without messageId ends with the same ids as parseMessage", () => {
  const text = 'Hi <widget title="T"><p>x</p></widget>';
  const stream = new StreamParser();
  stream.feed(text.slice(0, 10));
  stream.feed(text.slice(10));
  assert.deepEqual(stream.finish(), parseMessage(text));
});

test("components can recover the message id from parser-generated block ids", () => {
  assert.equal(messageIdFromBlockId("m-abc-w-2"), "m-abc");
  assert.equal(messageIdFromBlockId("chat-7-act-12"), "chat-7");
  assert.equal(messageIdFromBlockId("custom"), null);
  assert.equal(messageIdFromBlockId(undefined), null);
  assert.equal(resolveMessageId("given", "x"), "given");
  assert.equal(resolveMessageId(0, "x"), "0");
  assert.equal(resolveMessageId("", "hello"), "m-a430d84680aabd0b");
});
