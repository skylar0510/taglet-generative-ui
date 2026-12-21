import React, { useEffect, useMemo, useState } from "react";
import { messageIdFromBlockId, resolveMessageId } from "./core.js";
import { useTaglet } from "./TagletProvider.js";

export function ActionCard({ block, messageId: messageIdProp }) {
  const messageId = useMemo(
    () =>
      messageIdProp ??
      messageIdFromBlockId(block?.action_id) ??
      resolveMessageId(undefined, JSON.stringify(block || {}), "ActionCard"),
    [messageIdProp, block],
  );
  const ctx = useTaglet();
  const labels = ctx?.labels || {};
  const isPrompt = block?.kind === "prompt";
  const scopeKey = isPrompt
    ? `action-msg-${messageId}`
    : `action-${block?.action_id || `${messageId}-confirm`}`;

  const readSavedState = () => {
    try {
      const raw = ctx?.stateStore?.load(scopeKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const [state, setState] = useState(() => {
    const saved = !isPrompt ? readSavedState() : null;
    return saved?.state || block?.state || "pending";
  });
  const [busy, setBusy] = useState(false);
  const [pickedId, setPickedId] = useState(() =>
    isPrompt ? readSavedState()?.selected || null : null,
  );

  useEffect(() => {
    if (block?.state && block.state !== "pending") {
      setState(block.state);
    }
  }, [block?.state]);

  useEffect(() => {
    let cancelled = false;
    ctx?.stateStore?.hydrate?.(scopeKey).then((remote) => {
      if (cancelled || !remote) return;
      if (isPrompt) {
        const sel = remote.state?.selected || remote.selected_label;
        if (sel) setPickedId(sel);
      } else if (remote.state?.state) {
        setState(remote.state.state);
      } else if (remote.submitted) {
        setState("added");
      }
    });
    if (!isPrompt) {
      return () => {
        cancelled = true;
      };
    }
    const onPicked = (ev) => {
      if (ev.detail?.scopeKey === scopeKey && ev.detail?.actionId) {
        setPickedId(ev.detail.actionId);
      }
    };
    window.addEventListener("taglet:prompt-picked", onPicked);
    return () => {
      cancelled = true;
      window.removeEventListener("taglet:prompt-picked", onPicked);
    };
  }, [isPrompt, scopeKey, ctx?.stateStore]);

  if (isPrompt) {
    if (pickedId || state !== "pending") return null;
    const handlePrompt = async () => {
      const sendPrompt = ctx?.callbacksRef?.current?.onSendPrompt;
      if (busy || !sendPrompt) return;
      setBusy(true);
      try {
        const text = String(block.prompt || block.title || "").trim();
        const ok = await sendPrompt(text, block.detail || null);
        if (ok === false) return;
        const raw = JSON.stringify({ selected: block.action_id });
        ctx.stateStore?.save(scopeKey, raw);
        ctx.stateStore?.markSubmitted(scopeKey, block.action_id);
        setPickedId(block.action_id);
        window.dispatchEvent(
          new CustomEvent("taglet:prompt-picked", {
            detail: { scopeKey, actionId: block.action_id },
          }),
        );
        ctx.stateStore?.syncPatch?.(scopeKey, {
          state: raw,
          submitted: true,
          selected_label: block.action_id,
          message_id: messageId,
        });
      } finally {
        setBusy(false);
      }
    };
    return (
      <button
        type="button"
        className="tl-prompt-pill"
        disabled={busy}
        onClick={handlePrompt}
      >
        <span className="tl-prompt-icon" aria-hidden="true">
          ↳
        </span>
        <span>{busy ? "…" : block.title}</span>
      </button>
    );
  }

  const handleConfirm = async () => {
    const cbs = ctx?.callbacksRef?.current || {};
    const confirmHandler = cbs.onActionConfirm || cbs.onAction;
    if (busy || !confirmHandler) return;
    setBusy(true);
    try {
      const ok = await confirmHandler(block, { messageId });
      if (ok !== false) {
        setState("added");
        const raw = JSON.stringify({ state: "added" });
        ctx.stateStore?.save(scopeKey, raw);
        ctx.stateStore?.markSubmitted(scopeKey, block.action_id);
        ctx.stateStore?.syncPatch?.(scopeKey, {
          state: raw,
          submitted: true,
          selected_label: block.action_id,
          message_id: messageId,
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const isDone = state === "done";
  const isExpired = state === "expired";
  const isAdded = state === "added" || isDone;

  return (
    <div
      className={
        "tl-action-card " +
        (isAdded ? "added" : "suggestion") +
        (isExpired ? " expired" : "")
      }
    >
      {isAdded && (
        <span className="tl-action-done" aria-hidden="true">
          ✓
        </span>
      )}
      <div className={"tl-action-text" + (isDone ? " done" : "")}>
        <span className={isDone ? "struck" : ""}>{block.title}</span>
        {(block.due_at || block.tag || isExpired) && (
          <small className="tl-action-meta">
            {isExpired ? (
              <span>{labels.actionExpired || "Expired"}</span>
            ) : (
              block.due_at && <span>{block.due_at}</span>
            )}
            {block.tag && <span className="tl-action-tag">{block.tag}</span>}
          </small>
        )}
      </div>
      {state === "pending" && (
        <button
          type="button"
          className="tl-action-pill"
          disabled={
            busy ||
            !(
              ctx?.callbacksRef?.current?.onActionConfirm ||
              ctx?.callbacksRef?.current?.onAction
            )
          }
          onClick={handleConfirm}
        >
          {busy ? "…" : labels.actionConfirm || "Confirm"}
        </button>
      )}
    </div>
  );
}
