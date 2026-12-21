import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { TAGLET_PLACEHOLDER_HEIGHT, buildSandboxedWidget, extractWidgetFallbackSummary, isWidgetMessageSource, messageIdFromBlockId, resolveMessageId, widgetRequest, } from "./core.js";
import { useTaglet } from "./TagletProvider.js";
const MAX_HEIGHT = 4000;
const READY_TIMEOUT = 10000;
const GESTURE_WINDOW_MS = 1500;
function recentGesture(iframeEl, lastFocusAt) {
    if (Date.now() - lastFocusAt < GESTURE_WINDOW_MS)
        return true;
    if (typeof navigator !== "undefined" && navigator.userActivation) {
        return navigator.userActivation.isActive;
    }
    return typeof document !== "undefined" && document.activeElement === iframeEl;
}
export function WidgetCard({ block, messageId: messageIdProp }) {
    const ctx = useTaglet();
    const labels = ctx?.labels || {};
    const messageId = useMemo(() => messageIdProp ??
        messageIdFromBlockId(block?.widget_id) ??
        resolveMessageId(undefined, `${block?.title || ""}\n${block?.html || ""}`, "WidgetCard"), [messageIdProp, block?.widget_id, block?.title, block?.html]);
    const id = String(block?.widget_id || `${messageId}-widget`);
    const html = typeof block?.html === "string" ? block.html : "";
    const pending = !html && !block?.error && Boolean(block?.pending);
    // The outer frame holds the sandbox shell; the widget runs in a frame inside it.
    const iframeRef = useRef(null);
    const lastFocusRef = useRef(0);
    // Set once the widget frame has loaded a second document: from then on
    // nothing it sends is trusted, until the user retries.
    const navigatedRef = useRef(false);
    const [height, setHeight] = useState(TAGLET_PLACEHOLDER_HEIGHT);
    const [ready, setReady] = useState(false);
    const [failedReason, setFailedReason] = useState(block?.error || null);
    const [attempt, setAttempt] = useState(0);
    const [submitted, setSubmitted] = useState(() => ctx?.stateStore?.isSubmitted(id) || false);
    const fallbackSummary = useMemo(() => extractWidgetFallbackSummary(html), [html]);
    // Hydrate remote state and sync into the iframe without reloading it.
    useEffect(() => {
        if (!html || !id || !ctx?.stateStore?.hydrate)
            return;
        let cancelled = false;
        ctx.stateStore.hydrate(id).then((remote) => {
            if (cancelled || !remote || !remote.state_revision)
                return;
            if (remote.submitted)
                setSubmitted(true);
            try {
                iframeRef.current?.contentWindow?.frames?.[0]?.postMessage({
                    tl_sync: 1,
                    state: remote.state,
                    submitted: Boolean(remote.submitted),
                }, "*");
            }
            catch { }
        });
        return () => {
            cancelled = true;
        };
    }, [html, id, ctx?.stateStore, attempt]);
    const srcDoc = useMemo(() => html && !block?.error
        ? buildSandboxedWidget(html, {
            title: block?.title || "Widget",
            widgetId: id,
            state: ctx?.stateStore?.load(id) ?? null,
            submitted: ctx?.stateStore?.isSubmitted(id) || false,
            allowedImageSources: ctx?.allowedImageSources || [],
            dark: Boolean(ctx?.dark),
            palette: ctx?.palette || {},
            bridgeAlias: ctx?.bridgeAlias || "",
        })
        : "", [
        html,
        block?.error,
        block?.title,
        id,
        ctx?.stateStore,
        ctx?.allowedImageSources,
        ctx?.dark,
        ctx?.palette,
        ctx?.bridgeAlias,
        attempt,
    ]);
    useEffect(() => {
        if (!srcDoc)
            return;
        setReady(false);
        setFailedReason(null);
        navigatedRef.current = false;
        const timer = setTimeout(() => setFailedReason("timeout"), READY_TIMEOUT);
        const onBlur = () => {
            if (document.activeElement === iframeRef.current) {
                lastFocusRef.current = Date.now();
            }
        };
        const onMessage = async (e) => {
            const shell = iframeRef.current?.contentWindow;
            if (!shell || !e.source)
                return;
            if (e.source === shell) {
                // Only the shell's own report: the widget frame loaded a second page.
                if (e.data?.tl_shell === 1 && e.data.event === "navigated") {
                    navigatedRef.current = true;
                    clearTimeout(timer);
                    setReady(false);
                    setFailedReason("navigated");
                }
                return;
            }
            if (navigatedRef.current)
                return;
            if (!isWidgetMessageSource(e.source, shell))
                return;
            const req = widgetRequest(e.data);
            if (!req)
                return;
            const reply = (result) => {
                try {
                    e.source.postMessage({ tl_reply: 1, request: e.data.request, result }, "*");
                }
                catch { }
            };
            if (req.action === "ready") {
                clearTimeout(timer);
                setReady(true);
                setFailedReason(null);
                return reply({ ok: true });
            }
            if (req.action === "reportError") {
                clearTimeout(timer);
                setFailedReason(req.message || "script_error");
                return reply({ ok: true });
            }
            if (req.action === "resize") {
                setHeight(Math.min(MAX_HEIGHT, req.height));
                return reply({ ok: true });
            }
            if (req.action === "saveState") {
                const ok = ctx?.stateStore?.save(id, req.state) || false;
                if (ok) {
                    ctx?.stateStore?.syncPatch?.(id, {
                        state: req.state,
                        message_id: messageId,
                    });
                }
                return reply({ ok });
            }
            if (req.error)
                return reply({ ok: false, error: req.error });
            // User-gesture verification for all host-impacting actions.
            if (["sendPrompt", "sendImage", "copyText", "callAction"].includes(req.action)) {
                if (!recentGesture(iframeRef.current, lastFocusRef.current)) {
                    return reply({ ok: false, error: "needs_user_tap" });
                }
                lastFocusRef.current = 0;
            }
            const cbs = ctx?.callbacksRef?.current || {};
            const notify = cbs.onToast || cbs.onNotify;
            if (req.action === "copyText") {
                try {
                    if (cbs.onCopyText) {
                        await cbs.onCopyText(req.text);
                    }
                    else {
                        await navigator.clipboard.writeText(req.text);
                    }
                    notify?.(labels.copied || "Copied to clipboard");
                    return reply({ ok: true });
                }
                catch {
                    return reply({ ok: false, error: "copy_failed" });
                }
            }
            if (req.action === "sendPrompt") {
                if (!cbs.onSendPrompt)
                    return reply({ ok: false, error: "bridge_unavailable" });
                if (ctx?.stateStore?.isSubmitted(id))
                    return reply({ ok: false, error: "already_submitted" });
                const ok = await cbs.onSendPrompt(req.text, req.detail || null);
                if (ok === false)
                    return reply({ ok: false, error: "busy" });
                ctx?.stateStore?.markSubmitted(id, req.text);
                setSubmitted(true);
                ctx?.stateStore?.syncPatch?.(id, {
                    submitted: true,
                    selected_label: req.text,
                    message_id: messageId,
                });
                return reply({ ok: true });
            }
            if (req.action === "sendImage") {
                if (!cbs.onSendImage)
                    return reply({ ok: false, error: "send_image_unavailable" });
                const ok = await cbs.onSendImage(req);
                return reply({ ok: ok !== false });
            }
            if (req.action === "callAction") {
                if (!cbs.onCallAction && !cbs.onAction)
                    return reply({ ok: false, error: "action_unavailable" });
                const result = cbs.onCallAction
                    ? await cbs.onCallAction(req.name, req.payload, {
                        widgetId: id,
                        messageId,
                    })
                    : await cbs.onAction({
                        type: req.name,
                        payload: req.payload,
                        widgetId: id,
                    });
                return reply(result && typeof result === "object"
                    ? result
                    : { ok: result !== false });
            }
            return reply({ ok: false, error: "unknown_action" });
        };
        window.addEventListener("message", onMessage);
        window.addEventListener("blur", onBlur);
        return () => {
            clearTimeout(timer);
            window.removeEventListener("message", onMessage);
            window.removeEventListener("blur", onBlur);
        };
    }, [srcDoc, id, ctx?.stateStore, ctx?.callbacksRef, messageId, labels.copied]);
    const title = block?.title?.trim() || (pending ? labels.loading || "Loading widget…" : "Widget");
    const failed = Boolean(failedReason);
    return (_jsxs("section", { className: "tl-widget-card", "data-widget-id": id, children: [_jsxs("header", { className: "tl-widget-head", children: [_jsx("strong", { children: title }), pending && _jsx("span", { className: "tl-dot", "aria-hidden": "true" }), submitted && (_jsx("span", { className: "tl-badge", children: labels.submitted || "Submitted" }))] }), _jsx("div", { className: "tl-widget-body" + (failed ? " failed" : ""), children: pending ? (_jsxs("div", { className: "tl-skeleton-card", children: [_jsxs("div", { className: "tl-skeleton-status", children: [_jsx("span", { className: "tl-dot", "aria-hidden": "true" }), _jsxs("span", { children: ["Building \u201C", title, "\u201D\u2026"] })] }), _jsxs("div", { className: "tl-skeleton-lines", "aria-hidden": "true", children: [_jsx("span", { className: "tl-skeleton-bar w72" }), _jsx("span", { className: "tl-skeleton-bar w100" }), _jsx("span", { className: "tl-skeleton-bar w54" })] })] })) : failed ? (_jsxs("div", { className: "tl-widget-fallback", children: [_jsxs("div", { className: "tl-widget-fallback-row", children: [_jsx("span", { className: "tl-widget-fallback-title", children: failedReason === "timeout"
                                        ? labels.timeout || "Widget timed out"
                                        : failedReason === "widget_too_large"
                                            ? labels.tooLarge || "Widget exceeded size limit"
                                            : labels.runtimeError || "Widget runtime error" }), failedReason !== "widget_too_large" && (_jsxs("button", { type: "button", className: "tl-retry-btn", onClick: () => {
                                        setFailedReason(null);
                                        setAttempt((n) => n + 1);
                                    }, children: ["\u21BB ", labels.retry || "Retry"] }))] }), fallbackSummary && (_jsx("p", { className: "tl-widget-fallback-summary", children: fallbackSummary }))] })) : (_jsx("iframe", { ref: iframeRef, className: "tl-widget-frame", title: title, srcDoc: srcDoc, sandbox: "allow-scripts", referrerPolicy: "no-referrer", style: { height, opacity: ready ? 1 : 0 } }, attempt)) })] }));
}
