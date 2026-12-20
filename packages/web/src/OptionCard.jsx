import React from "react";
import { useTaglet } from "./TagletProvider.js";

function DefaultSelectedIcon() {
  return (
    <svg
      className="tl-option-check"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export function OptionCard({
  block,
  seq = "01",
  onSelect,
  onCustom,
  selectedIcon = null,
  disabled = false,
}) {
  const ctx = useTaglet();
  const labels = ctx?.labels || {};
  const state = block?.state || "open";
  const isOpen = state === "open";
  const choices = Array.isArray(block?.choices) ? block.choices : [];

  const handleSelect = (i, choice) => {
    if (onSelect) {
      onSelect(i, choice);
      return;
    }
    ctx?.callbacksRef?.current?.onSendPrompt?.(choice, null);
  };

  return (
    <section className={"tl-ticket" + (isOpen ? "" : " answered")}>
      <div className="tl-ticket-top">
        <span>
          {labels.choicePrefix || "CHOICE"} · {String(seq).padStart(2, "0")}
        </span>
        <span>
          {isOpen
            ? labels.choiceOpen || "Choose an option"
            : labels.choiceAnswered || "Answered"}
        </span>
      </div>
      {block?.question && <h3>{block.question}</h3>}
      <div className="tl-ticket-choices">
        {choices.map((choice, i) => {
          const selected = block?.chosen_index === i;
          return (
            <button
              key={i}
              type="button"
              disabled={disabled || !isOpen}
              className={selected ? "chosen" : ""}
              onClick={() => handleSelect(i, choice)}
            >
              <span className="tl-choice-index">
                {String.fromCharCode(65 + i)}
              </span>
              <span className="tl-choice-label">{choice}</span>
              {selected && (selectedIcon || <DefaultSelectedIcon />)}
            </button>
          );
        })}
      </div>
      {isOpen && onCustom && (
        <button
          type="button"
          className="tl-ticket-custom"
          disabled={disabled}
          onClick={onCustom}
        >
          <span>{labels.choiceCustom || "Write my own answer"}</span>
          <span aria-hidden="true">↳</span>
        </button>
      )}
      <div className="tl-ticket-tear" aria-hidden="true" />
    </section>
  );
}
