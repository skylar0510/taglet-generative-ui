import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from "react";
import { useTaglet } from "./TagletProvider.js";
function DefaultSelectedIcon() {
    return (_jsx("svg", { className: "tl-option-check", width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.1", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: _jsx("polyline", { points: "20 6 9 17 4 12" }) }));
}
export function OptionCard({ block, seq = "01", onSelect, onCustom, selectedIcon = null, disabled = false, }) {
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
    return (_jsxs("section", { className: "tl-ticket" + (isOpen ? "" : " answered"), children: [_jsxs("div", { className: "tl-ticket-top", children: [_jsxs("span", { children: [labels.choicePrefix || "CHOICE", " \u00B7 ", String(seq).padStart(2, "0")] }), _jsx("span", { children: isOpen
                            ? labels.choiceOpen || "Choose an option"
                            : labels.choiceAnswered || "Answered" })] }), block?.question && _jsx("h3", { children: block.question }), _jsx("div", { className: "tl-ticket-choices", children: choices.map((choice, i) => {
                    const selected = block?.chosen_index === i;
                    return (_jsxs("button", { type: "button", disabled: disabled || !isOpen, className: selected ? "chosen" : "", onClick: () => handleSelect(i, choice), children: [_jsx("span", { className: "tl-choice-index", children: String.fromCharCode(65 + i) }), _jsx("span", { className: "tl-choice-label", children: choice }), selected && (selectedIcon || _jsx(DefaultSelectedIcon, {}))] }, i));
                }) }), isOpen && onCustom && (_jsxs("button", { type: "button", className: "tl-ticket-custom", disabled: disabled, onClick: onCustom, children: [_jsx("span", { children: labels.choiceCustom || "Write my own answer" }), _jsx("span", { "aria-hidden": "true", children: "\u21B3" })] })), _jsx("div", { className: "tl-ticket-tear", "aria-hidden": "true" })] }));
}
