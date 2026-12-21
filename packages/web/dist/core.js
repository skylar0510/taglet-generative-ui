// Framework-agnostic core for Taglet (<widget> sandbox, CSP, bridge, theme CSS, pluggable StateStore).
export { StreamParser, contentMessageId, extractWidgetTitle, messageIdFromBlockId, parseMessage, resolveMessageId, sanitizeWidgetHtml, } from "./parser.js";
export const TAGLET_MAX_STATE_BYTES = 4096;
export const TAGLET_PLACEHOLDER_HEIGHT = 220;
export const TAGLET_PROMPT_MAX = 500;
export const TAGLET_DETAIL_MAX = 4000;
export const TAGLET_COPY_MAX = 4000;
export const TAGLET_CAPTION_MAX = 500;
export const TAGLET_IMAGE_DATA_URL_MAX = 6 * 1024 * 1024;
const STATE_PREFIX = "taglet.state.";
const SUBMITTED_PREFIX = "taglet.submitted.";
const LABEL_PREFIX = "taglet.label.";
export const clampWidgetHeight = (raw) => Number.isFinite(Number(raw)) && raw !== null && raw !== ""
    ? Math.max(40, Math.ceil(Number(raw)))
    : TAGLET_PLACEHOLDER_HEIGHT;
const utf8Bytes = (s) => new TextEncoder().encode(s).length;
export function parseImageDataUrl(dataUrl) {
    if (typeof dataUrl !== "string" ||
        !dataUrl ||
        dataUrl.length > TAGLET_IMAGE_DATA_URL_MAX)
        return null;
    const m = dataUrl.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!m)
        return null;
    const subtype = m[1].toLowerCase();
    const base64 = m[2].replace(/\s+/g, "");
    if (!base64)
        return null;
    return {
        mimeType: `image/${subtype}`,
        ext: subtype === "jpeg" ? "jpg" : subtype,
        base64,
    };
}
export function createLocalStateStore(storage) {
    return {
        load(widgetId) {
            if (!storage || !widgetId)
                return null;
            try {
                const raw = storage.getItem(STATE_PREFIX + widgetId);
                if (raw === null)
                    return null;
                JSON.parse(raw);
                return raw;
            }
            catch {
                return null;
            }
        },
        save(widgetId, raw) {
            if (!storage || !widgetId || typeof raw !== "string")
                return false;
            if (utf8Bytes(raw) > TAGLET_MAX_STATE_BYTES)
                return false;
            try {
                JSON.parse(raw);
                storage.setItem(STATE_PREFIX + widgetId, raw);
                return true;
            }
            catch {
                return false;
            }
        },
        isSubmitted(widgetId) {
            if (!storage || !widgetId)
                return false;
            try {
                return storage.getItem(SUBMITTED_PREFIX + widgetId) === "1";
            }
            catch {
                return false;
            }
        },
        markSubmitted(widgetId, label) {
            if (!storage || !widgetId)
                return;
            try {
                storage.setItem(SUBMITTED_PREFIX + widgetId, "1");
                if (label)
                    storage.setItem(LABEL_PREFIX + widgetId, label);
            }
            catch { }
        },
    };
}
export function createRemoteStateStore(localStore, api, { endpoint = (id) => `/widgets/${encodeURIComponent(String(id || ""))}/state` } = {}) {
    const revisions = new Map();
    const applyRemote = (widgetId, remote) => {
        if (!remote || typeof remote !== "object")
            return null;
        if (Number.isInteger(remote.state_revision))
            revisions.set(widgetId, remote.state_revision);
        if (typeof remote.state_json === "string" && remote.state_json !== "null") {
            localStore.save(widgetId, remote.state_json);
        }
        else if (remote.state != null) {
            localStore.save(widgetId, JSON.stringify(remote.state));
        }
        if (remote.submitted) {
            localStore.markSubmitted(widgetId, remote.selected_label || undefined);
        }
        return remote;
    };
    return {
        ...localStore,
        getRevision: (widgetId) => revisions.get(widgetId) ?? null,
        async hydrate(widgetId) {
            if (!api?.get || !widgetId)
                return null;
            try {
                const remote = await api.get(endpoint(widgetId));
                return applyRemote(widgetId, remote);
            }
            catch {
                return null;
            }
        },
        async syncPatch(widgetId, patch) {
            if (!api?.patch || !widgetId)
                return null;
            const body = { ...patch };
            const rev = revisions.get(widgetId);
            if (Number.isInteger(rev))
                body.expected_revision = rev;
            try {
                const remote = await api.patch(endpoint(widgetId), body);
                return applyRemote(widgetId, remote);
            }
            catch (err) {
                if (err?.status === 409 && err?.data?.current) {
                    applyRemote(widgetId, err.data.current);
                    const retryBody = {
                        ...patch,
                        expected_revision: err.data.current.state_revision,
                    };
                    try {
                        const retried = await api.patch(endpoint(widgetId), retryBody);
                        return applyRemote(widgetId, retried);
                    }
                    catch {
                        return err.data.current;
                    }
                }
                return null;
            }
        },
    };
}
export function extractWidgetFallbackSummary(html, maxChars = 180) {
    if (typeof html !== "string" || !html.trim())
        return "";
    const stripped = html
        .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg\s*>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        // Decode &amp; last to avoid double-unescaping sequences like &amp;lt;
        .replace(/&nbsp;/gi, " ")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&amp;/gi, "&")
        .replace(/\s+/g, " ")
        .trim();
    if (!stripped)
        return "";
    return stripped.length > maxChars
        ? stripped.slice(0, maxChars).trimEnd() + "…"
        : stripped;
}
/** Zero-specificity light & neutral-charcoal dark theme CSS (--tl-* / .tl-*). */
export function widgetThemeCSS(dark = false, palette = {}) {
    const base = dark
        ? {
            bg: "#18181A",
            card: "#222224",
            ink: "#ECEAE6",
            muted: "#9B9A97",
            accent: "#D6D3CE",
            line: "rgba(255,255,255,0.11)",
            soft: "#2C2C2F",
            tint1: "rgba(136,166,198,0.15)",
            tint2: "rgba(138,176,132,0.15)",
            tint3: "rgba(214,178,120,0.15)",
            tint4: "rgba(214,148,140,0.15)",
            tint5: "rgba(176,154,196,0.15)",
            ok: "#8BB884",
            warn: "#DFB06E",
            danger: "#E0887E",
        }
        : {
            bg: "#F8F7F4",
            card: "#FFFFFF",
            ink: "#262523",
            muted: "#73716C",
            accent: "#4A4845",
            line: "#E8E6E1",
            soft: "#F1F0EC",
            tint1: "#EAF0FA",
            tint2: "#EAF3EE",
            tint3: "#FAF4E8",
            tint4: "#F7EAEC",
            tint5: "#F1EFF7",
            ok: "#5E8758",
            warn: "#B87D3B",
            danger: "#C66A60",
        };
    const t = { ...base };
    for (const [k, v] of Object.entries(palette || {}))
        if (k in base && /^[#(),.%\w\s-]{1,40}$/.test(String(v)))
            t[k] = String(v).trim();
    return ('<style id="tl-theme">' +
        `:root{--tl-bg:${t.bg};--tl-card:${t.card};--tl-ink:${t.ink};--tl-muted:${t.muted};--tl-accent:${t.accent};--tl-line:${t.line};--tl-soft:${t.soft};` +
        `--tl-tint-1:${t.tint1};--tl-tint-2:${t.tint2};--tl-tint-3:${t.tint3};--tl-tint-4:${t.tint4};--tl-tint-5:${t.tint5};` +
        `--tl-ok:${t.ok};--tl-warn:${t.warn};--tl-danger:${t.danger};color-scheme:${dark ? "dark" : "light"};}` +
        "*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}" +
        "html,body{margin:0;padding:0;background:transparent;color:var(--tl-ink);font-family:system-ui,-apple-system,BlinkMacSystemFont,sans-serif;font-size:15px;line-height:1.65;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;overflow-x:hidden;overflow-y:hidden;}" +
        "body{padding:10px 16px 16px;}" +
        "h1,h2,h3,h4{margin:0 0 8px;line-height:1.38;font-weight:600;color:var(--tl-ink);}" +
        "p{margin:0 0 8px;}p:last-child{margin-bottom:0;}" +
        "input,textarea,select{font-size:max(16px,1em);font-family:inherit;color:var(--tl-ink);}" +
        "input[type=text],input[type=number],input[type=search],textarea,select{width:100%;border:1px solid var(--tl-line);border-radius:12px;padding:9px 12px;background:var(--tl-card);outline:none;transition:border-color .16s ease,box-shadow .16s ease;}" +
        `input[type=text]:focus,input[type=number]:focus,input[type=search]:focus,textarea:focus,select:focus{border-color:var(--tl-accent);box-shadow:0 0 0 3px ${dark ? "rgba(214,211,206,0.16)" : "rgba(74,72,69,0.12)"};}` +
        "input[type=range]{width:100%;accent-color:var(--tl-accent);cursor:pointer;}" +
        "progress{width:100%;height:7px;border:0;border-radius:999px;overflow:hidden;-webkit-appearance:none;appearance:none;background:var(--tl-soft);}" +
        "progress::-webkit-progress-bar{background:var(--tl-soft);border-radius:999px;}" +
        "progress::-webkit-progress-value{background:var(--tl-accent);border-radius:999px;transition:width .2s ease;}" +
        "progress::-moz-progress-bar{background:var(--tl-accent);border-radius:999px;}" +
        ":where(button){-webkit-appearance:none;appearance:none;border:1px solid var(--tl-line);border-radius:12px;padding:8px 14px;font-size:14px;font-weight:500;line-height:1.35;background:var(--tl-soft);color:var(--tl-ink);display:inline-flex;align-items:center;justify-content:center;gap:6px;}" +
        ":where(button):hover:not(:disabled){border-color:var(--tl-accent);}" +
        ":where(button):active:not(:disabled){transform:scale(0.975);}" +
        ".tl-btn,button{font-family:inherit;cursor:pointer;transition:opacity .15s ease,transform .12s cubic-bezier(0.22,1,0.36,1),background-color .15s ease,border-color .15s ease;}" +
        ".tl-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;width:100%;border:0;border-radius:13px;padding:11px 14px;font-size:14px;font-weight:500;background:var(--tl-ink);color:var(--tl-card);margin-top:10px;}" +
        ".tl-btn:hover:not(:disabled){opacity:.9;}" +
        ".tl-btn:active:not(:disabled),.tl-chip:active{transform:scale(0.98);}" +
        ".tl-btn.ghost{background:var(--tl-soft);color:var(--tl-accent);}" +
        ".tl-btn.sm{width:auto;padding:6px 12px;font-size:12.5px;border-radius:11px;margin-top:0;}" +
        ".tl-card{background:var(--tl-card);border:1px solid var(--tl-line);border-radius:14px;padding:12px 14px;}" +
        "body>.tl-card:only-child{border:0;padding:0;background:transparent;border-radius:0;}" +
        ".tl-chip{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--tl-line);border-radius:999px;padding:5px 11px;font-size:12.5px;background:var(--tl-soft);color:var(--tl-ink);}" +
        ".tl-chip:hover{border-color:var(--tl-accent);}" +
        ".tl-chip.active{background:var(--tl-accent);border-color:var(--tl-accent);color:var(--tl-card);}" +
        ".tl-row{display:flex;align-items:center;gap:8px;}.tl-row .tl-btn{margin-top:8px;flex:1;}" +
        ".tl-stack{display:flex;flex-direction:column;gap:8px;}" +
        ".tl-grid{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));}" +
        ".tl-grid-2{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr));}" +
        ".tl-grid-3{display:grid;gap:8px;grid-template-columns:repeat(3,minmax(0,1fr));}" +
        ".tl-divider{height:1px;background:var(--tl-line);margin:10px 0;}" +
        ".tl-muted{font-size:13px;color:var(--tl-muted);}" +
        "svg{display:block;margin:6px auto 0;max-width:100%;}" +
        ".tl-submitted [data-tl-submit],.tl-submitted [disabled]{pointer-events:none!important;opacity:.48;}" +
        ".tl-submitted .tl-selected{opacity:1!important;background:var(--tl-accent)!important;color:var(--tl-card)!important;}" +
        "button:disabled{opacity:.6;}" +
        "</style>");
}
/** Strict zero-network CSP; pass explicit allowed image URLs/origins if needed. */
export function widgetCSP(allowedImageSources = []) {
    const sources = Array.isArray(allowedImageSources)
        ? allowedImageSources
        : allowedImageSources
            ? [allowedImageSources]
            : [];
    const img = ["data:", "blob:"];
    for (const raw of sources) {
        const clean = String(raw || "").trim();
        if (/^https?:\/\/[^\s;"']+$/i.test(clean))
            img.push(clean);
    }
    return ("default-src data: blob:; script-src 'unsafe-inline' 'unsafe-eval' data: blob:; " +
        "style-src 'unsafe-inline' data: blob:; img-src " +
        img.join(" ") +
        "; font-src data: blob:; media-src data: blob:; connect-src 'none'; " +
        "frame-src 'none'; child-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
}
const NAV_GUARD = "<script>(function(){" +
    "try{Object.defineProperty(window,'open',{value:function(){return null;},writable:false,configurable:false});}catch(_){}" +
    "document.addEventListener('click',function(e){var el=e.target&&e.target.closest?e.target.closest('a,area'):null;if(!el)return;" +
    "var h=(el.getAttribute('href')||'').trim();if(!h||h.charAt(0)!=='#'){e.preventDefault();e.stopImmediatePropagation();}},true);" +
    "document.addEventListener('submit',function(e){e.preventDefault();e.stopImmediatePropagation();},true);" +
    "})();</script>";
function bridgeScript(widgetId, stateJSON, submitted, bridgeAlias, nested) {
    const id = JSON.stringify(String(widgetId));
    const state = (stateJSON || "null").replace(/</g, "\\u003c");
    const aliasLine = bridgeAlias && /^[A-Za-z_$][A-Za-z0-9_$]{0,31}$/.test(bridgeAlias)
        ? `if(!window[${JSON.stringify(bridgeAlias)}])window[${JSON.stringify(bridgeAlias)}]=api;`
        : "";
    return ("<script>(function(){if(window.Taglet)return;" +
        // Inside the sandbox shell the host is two frames up; standalone it is the parent.
        `var HOST=${nested ? "window.parent.parent" : "window.parent"};` +
        `var WID=${id};var _state=null;try{_state=${state};}catch(_){_state=null;}` +
        `var _submitted=${submitted ? "true" : "false"};var _last=null;var _seq=0;var _wait={};` +
        "if(_submitted)document.documentElement.classList.add('tl-submitted');" +
        "function track(e){if(e.target&&e.target.closest)_last=e.target.closest('button, .tl-btn');}" +
        "document.addEventListener('pointerdown',track,true);document.addEventListener('click',track,true);" +
        "function post(p){return new Promise(function(res){var n=++_seq;_wait[n]=res;p.tl=1;p.widget_id=WID;p.request=n;" +
        "try{HOST.postMessage(p,'*');}catch(_){delete _wait[n];res({ok:false,error:'bridge_unavailable'});}" +
        "setTimeout(function(){if(_wait[n]){delete _wait[n];res({ok:false,error:'timeout'});}},20000);});}" +
        "window.addEventListener('message',function(e){var d=e.data;if(!d||e.source!==HOST)return;" +
        "if(d.tl_sync===1){if(d.state!==undefined){_state=d.state;}if(d.submitted){_submitted=true;document.documentElement.classList.add('tl-submitted');}" +
        "try{window.dispatchEvent(new CustomEvent('taglet:state-sync',{detail:{state:_state,submitted:_submitted}}));}catch(_){}return;}" +
        "if(d.tl_reply!==1)return;var r=_wait[d.request];if(r){delete _wait[d.request];r(d.result||{ok:false});}});" +
        "var _sent=0,_raf=0;function height(){if(!document.body)return null;var b=document.body;" +
        "var h=Math.ceil(Math.max(b.scrollHeight,b.getBoundingClientRect().height,document.documentElement.scrollHeight));" +
        "return isFinite(h)?Math.max(40,h):null;}" +
        "function measure(force){var h=height();if(h==null)return;if(force||Math.abs(h-_sent)>=1){_sent=h;post({action:'resize',height:h});}}" +
        "function schedule(){if(_raf)return;_raf=requestAnimationFrame(function(){_raf=0;measure(false);});}" +
        "function start(){if(typeof ResizeObserver!=='undefined'&&document.body){var ro=new ResizeObserver(schedule);ro.observe(document.body);ro.observe(document.documentElement);}" +
        "if(typeof MutationObserver!=='undefined'&&document.body){new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,characterData:true});}" +
        "post({action:'ready'});measure(true);}" +
        "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();" +
        "window.addEventListener('load',function(){measure(true);});" +
        "var _errReported=false;function reportErr(msg){if(_errReported)return;_errReported=true;post({action:'reportError',message:String(msg||'script_error').slice(0,240)});}" +
        "window.addEventListener('error',function(e){reportErr(e&&(e.message||(e.error&&e.error.message))||'script_error');});" +
        "window.addEventListener('unhandledrejection',function(e){var r=e&&e.reason;reportErr((r&&r.message)||String(r||'promise_rejected'));});" +
        "function _saveRaw(json){try{var raw=(typeof json==='string')?json:JSON.stringify(json);if(typeof raw!=='string'||new TextEncoder().encode(raw).length>" +
        `${TAGLET_MAX_STATE_BYTES})return false;_state=JSON.parse(raw);post({action:'saveState',state:raw});return true;}catch(_){return false;}}` +
        "var api={get state(){return _state;},get isSubmitted(){return _submitted;}," +
        "getState:function(){return _state;}," +
        "setState:function(patch){var next=(patch&&typeof patch==='object'&&!Array.isArray(patch)&&_state&&typeof _state==='object'&&!Array.isArray(_state))?Object.assign({},_state,patch):patch;return _saveRaw(next);}," +
        "saveState:_saveRaw," +
        "resize:function(h){h=Number(h);if(!isFinite(h))return;var c=Math.max(40,Math.ceil(h));_sent=c;post({action:'resize',height:c});}," +
        `copyText:function(text){var s=String(text==null?'':text);if(!s)return Promise.resolve({ok:false,error:'empty'});return post({action:'copyText',text:s.slice(0,${TAGLET_COPY_MAX})});},` +
        "sendPrompt:function(text,detail){if(_submitted)return Promise.resolve({ok:false,error:'already_submitted'});var s=String(text==null?'':text).trim();" +
        "if(!s)return Promise.resolve({ok:false,error:'empty'});var det=null;if(detail!=null){det=(typeof detail==='string')?detail.trim():JSON.stringify(detail);if(det)det=det.slice(0," +
        `${TAGLET_DETAIL_MAX});else det=null;}var btn=_last;if(btn)btn.classList.add('tl-selected');` +
        "return post({action:'sendPrompt',text:s,detail:det}).then(function(r){if(r&&r.ok){_submitted=true;document.documentElement.classList.add('tl-submitted');" +
        "var els=document.querySelectorAll('[data-tl-submit]');if(els.length){els.forEach(function(el){el.disabled=true;});}else if(btn){btn.disabled=true;}}" +
        "else if(btn){btn.classList.remove('tl-selected');}return r;});}," +
        `sendImage:function(dataUrl,caption){var url=String(dataUrl==null?'':dataUrl).trim();if(!url)return Promise.resolve({ok:false,error:'empty_image'});var cap=caption==null?'':String(caption).trim().slice(0,${TAGLET_CAPTION_MAX});return post({action:'sendImage',dataUrl:url,caption:cap});},` +
        "callAction:function(name,payload){var n=String(name||'').trim();if(!n)return Promise.resolve({ok:false,error:'empty_action'});return post({action:'callAction',name:n,payload:payload==null?null:payload});}};" +
        "window.Taglet=api;" +
        aliasLine +
        "})();</script>");
}
export function buildWidgetDocument(html, { widgetId = "", state = null, submitted = false, allowedImageSources = [], dark = false, palette = {}, bridgeAlias = "", nested = false, } = {}) {
    let doc = String(html || "");
    if (doc.charCodeAt(0) === 0xfeff)
        doc = doc.slice(1);
    const hasViewport = /<meta\b[^>]*\bname\s*=\s*(['"])viewport\1[^>]*>/i.test(doc);
    const head = `<meta http-equiv="Content-Security-Policy" content="${widgetCSP(allowedImageSources)}">` +
        '<meta charset="utf-8">' +
        (hasViewport
            ? ""
            : '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">') +
        widgetThemeCSS(dark, palette) +
        NAV_GUARD +
        bridgeScript(widgetId, state, submitted, bridgeAlias, nested);
    const doctype = doc.match(/^\s*<!doctype\s[^>]*>/i);
    return doctype
        ? doctype[0] + head + doc.slice(doctype[0].length)
        : "<!doctype html>" + head + doc;
}
const scriptString = (value) => JSON.stringify(String(value))
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
/**
 * Outer sandbox document. A widget document must never be mounted directly in
 * the host page: CSP does not govern navigation, so a widget could set
 * `location` to an outside page that keeps the bridge. Inside this shell the
 * widget runs in a nested `sandbox="allow-scripts"` frame, and the shell's
 * `frame-src 'none'` stops that frame from loading anything but its srcdoc.
 * If the nested frame loads a second time anyway, the shell removes it and
 * posts `{ tl_shell: 1, event: "navigated" }` to the host.
 *
 * The nested frame inherits this shell's CSP, so the shell uses the widget's
 * own policy, which already contains `frame-src 'none'; child-src 'none'`.
 */
export function buildWidgetShell(widgetDocument, { allowedImageSources = [], title = "Widget" } = {}) {
    return ("<!doctype html><html><head><meta charset=\"utf-8\">" +
        `<meta http-equiv="Content-Security-Policy" content="${widgetCSP(allowedImageSources)}">` +
        "<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent;}" +
        "iframe{display:block;border:0;width:100%;height:100%;background:transparent;}</style>" +
        "</head><body><script>(function(){var loads=0;var f=document.createElement('iframe');" +
        "f.setAttribute('sandbox','allow-scripts');f.setAttribute('referrerpolicy','no-referrer');" +
        `f.setAttribute('title',${scriptString(title)});` +
        "f.addEventListener('load',function(){loads+=1;if(loads<2)return;" +
        "try{f.remove();}catch(_){}" +
        "try{window.parent.postMessage({tl_shell:1,event:'navigated'},'*');}catch(_){}});" +
        `f.srcdoc=${scriptString(widgetDocument)};` +
        "document.body.appendChild(f);})();</script></body></html>");
}
/** Widget document wrapped in the sandbox shell: what WidgetCard mounts. */
export function buildSandboxedWidget(html, options = {}) {
    return buildWidgetShell(buildWidgetDocument(html, { ...options, nested: true }), {
        allowedImageSources: options.allowedImageSources,
        title: options.title,
    });
}
/**
 * True when a message event comes from the widget frame inside `shellWindow`
 * (the outer iframe's contentWindow), and not from the shell itself.
 */
export function isWidgetMessageSource(source, shellWindow) {
    if (!source || !shellWindow || source === shellWindow)
        return false;
    try {
        return source.parent === shellWindow;
    }
    catch {
        return false;
    }
}
export function widgetRequest(data) {
    if (!data || typeof data !== "object" || data.tl !== 1)
        return null;
    if (typeof data.widget_id !== "string" || !Number.isInteger(data.request))
        return null;
    const action = data.action;
    if (action === "ready")
        return { action };
    if (action === "reportError")
        return {
            action,
            message: String(data.message ?? "script_error").slice(0, 240),
        };
    if (action === "resize") {
        const h = Number(data.height);
        return Number.isFinite(h) ? { action, height: clampWidgetHeight(h) } : null;
    }
    if (action === "saveState")
        return typeof data.state === "string"
            ? { action, state: data.state }
            : null;
    if (action === "copyText") {
        const text = String(data.text ?? "").slice(0, TAGLET_COPY_MAX);
        return text ? { action, text } : { action, error: "empty" };
    }
    if (action === "sendPrompt") {
        const text = String(data.text ?? "")
            .trim()
            .slice(0, TAGLET_PROMPT_MAX);
        if (!text)
            return { action, error: "empty" };
        let detail = null;
        if (data.detail != null) {
            const rawDetail = typeof data.detail === "string"
                ? data.detail.trim()
                : JSON.stringify(data.detail);
            if (rawDetail)
                detail = rawDetail.slice(0, TAGLET_DETAIL_MAX);
        }
        return detail ? { action, text, detail } : { action, text };
    }
    if (action === "sendImage") {
        const parsed = parseImageDataUrl(data.dataUrl);
        if (!parsed)
            return { action, error: "invalid_image" };
        const caption = String(data.caption ?? "")
            .trim()
            .slice(0, TAGLET_CAPTION_MAX);
        return { action, ...parsed, caption };
    }
    if (action === "callAction") {
        const name = String(data.name ?? "").trim().slice(0, 64);
        if (!name)
            return { action, error: "empty_action" };
        return { action, name, payload: data.payload ?? null };
    }
    return { action: "unknown" };
}
