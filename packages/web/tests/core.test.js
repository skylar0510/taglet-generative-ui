import assert from "node:assert/strict";
import test from "node:test";
import {
  StreamParser,
  buildWidgetDocument,
  createLocalStateStore,
  createRemoteStateStore,
  extractWidgetFallbackSummary,
  parseImageDataUrl,
  parseMessage,
  sanitizeWidgetHtml,
  widgetCSP,
  widgetRequest,
  widgetThemeCSS,
} from "../dist/core.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test("buildWidgetDocument injects strict CSP, theme CSS, and Taglet bridge", () => {
  const doc = buildWidgetDocument("<button>Click</button>", {
    widgetId: "w-1",
    state: JSON.stringify({ count: 2 }),
    dark: true,
    bridgeAlias: "MyApp",
  });
  assert.match(doc, /connect-src 'none'/);
  assert.match(doc, /window\.Taglet=api/);
  assert.match(doc, /window\["MyApp"\]=api/);
  assert.match(doc, /:where\(button\)/);
  assert.match(doc, /#18181A/);
  assert.doesNotMatch(doc, /PingFang/);
});

test("widgetThemeCSS uses warm neutral charcoal palettes in both modes", () => {
  const light = widgetThemeCSS(false);
  const dark = widgetThemeCSS(true);
  assert.match(light, /--tl-ink:#262523/);
  assert.match(dark, /--tl-bg:#18181A/);
  assert.doesNotMatch(light.split(".tl-submitted")[0], /!important/);
});

test("widgetRequest validates bridge messages and rejects malformed inputs", () => {
  assert.equal(widgetRequest({ tl: 0 }), null);
  assert.deepEqual(
    widgetRequest({
      tl: 1,
      widget_id: "w-1",
      request: 1,
      action: "sendPrompt",
      text: "Hello",
      detail: { a: 1 },
    }),
    { action: "sendPrompt", text: "Hello", detail: '{"a":1}' },
  );
  assert.deepEqual(
    widgetRequest({
      tl: 1,
      widget_id: "w-1",
      request: 2,
      action: "callAction",
      name: "save_bookmark",
      payload: { id: 7 },
    }),
    { action: "callAction", name: "save_bookmark", payload: { id: 7 } },
  );
  assert.equal(parseImageDataUrl("data:image/png;base64,iVBORw0KGgo=")?.ext, "png");
  assert.equal(parseImageDataUrl("https://evil.test/a.png"), null);
});

test("extractWidgetFallbackSummary strips scripts/styles and avoids double-unescaping", () => {
  const summary = extractWidgetFallbackSummary(
    "<style>.a{color:red}</style><script>boom()</script><div>Temp: 24 C &amp; sunny &amp;lt;ok&amp;gt;</div>",
  );
  assert.equal(summary, "Temp: 24 C & sunny &lt;ok&gt;");
});

test("createRemoteStateStore supports custom endpoints and retries on 409 conflict", async () => {
  const local = createLocalStateStore(memoryStorage());
  let calls = 0;
  const seenPaths = [];
  const remote = createRemoteStateStore(
    local,
    {
      async get(path) {
        seenPaths.push(`GET ${path}`);
        return { state_revision: 1, state: { step: 1 }, submitted: false };
      },
      async patch(path, body) {
        seenPaths.push(`PATCH ${path}`);
        calls += 1;
        if (calls === 1) {
          const err = new Error("conflict");
          err.status = 409;
          err.data = { current: { state_revision: 2, state: { step: 2 }, submitted: false } };
          throw err;
        }
        assert.equal(body.expected_revision, 2);
        return { state_revision: 3, state: { step: 3 }, submitted: true };
      },
    },
    { endpoint: (id) => `/custom-state/${encodeURIComponent(id)}` },
  );
  await remote.hydrate("w-9");
  assert.equal(remote.getRevision("w-9"), 1);
  const res = await remote.syncPatch("w-9", { state: '{"step":3}', submitted: true });
  assert.equal(res.state_revision, 3);
  assert.equal(local.isSubmitted("w-9"), true);
  assert.deepEqual(seenPaths, ["GET /custom-state/w-9", "PATCH /custom-state/w-9", "PATCH /custom-state/w-9"]);
});

test("widgetCSP accepts explicit allowedImageSources without hardcoded app paths", () => {
  const csp = widgetCSP(["https://cdn.example.com/images/"]);
  assert.match(csp, /img-src data: blob: https:\/\/cdn\.example\.com\/images\//);
  assert.doesNotMatch(csp, /\/api\/widget-img/);
  assert.doesNotMatch(widgetCSP([]), /http/);
});

test("parseMessage and StreamParser match protocol rules for options, actions, and widgets", () => {
  const raw = [
    "Pick one:",
    '<option>{"question":"Pace","choices":["Fast","Slow"]}</option>',
    '<action>{"type":"prompt","title":"Show details"}</action>',
    '<widget title="A > B"><div class="card">Hello</div></widget>',
  ].join("\n");
  const blocks = parseMessage(raw, { messageId: "m1" });
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].type, "text");
  assert.equal(blocks[1].type, "option");
  assert.deepEqual(blocks[1].choices, ["Fast", "Slow"]);
  assert.equal(blocks[2].type, "action");
  assert.equal(blocks[2].kind, "prompt");
  assert.equal(blocks[3].type, "widget");
  assert.equal(blocks[3].title, "A > B");
  assert.match(blocks[3].html, /Hello/);

  // Streaming shields unclosed <option> and emits pending <widget>
  const sp = new StreamParser({ messageId: "m2" });
  const partialOption = sp.feed('Intro <option>{"choices":["A"');
  assert.deepEqual(partialOption, [{ type: "text", text: "Intro" }]);

  const spWidget = new StreamParser({ messageId: "m3" });
  const partialWidget = spWidget.feed('<widget title="Chart"><div>part');
  assert.equal(partialWidget.length, 1);
  assert.equal(partialWidget[0].type, "widget");
  assert.equal(partialWidget[0].pending, true);
  assert.equal(partialWidget[0].title, "Chart");
});

test("parseMessage rejects oversized widgets cleanly instead of truncating", () => {
  const huge = '<widget title="Huge"><div>' + "a".repeat(130 * 1024) + "</div></widget>";
  const blocks = parseMessage(huge, { messageId: "m4" });
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "widget");
  assert.equal(blocks[0].html, "");
  assert.equal(blocks[0].error, "widget_too_large");
});
