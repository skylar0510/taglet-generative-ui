import { jsx as _jsx } from "react/jsx-runtime";
import React from "react";
import { ActionCard } from "./ActionCard.js";
import { OptionCard } from "./OptionCard.js";
import { WidgetCard } from "./WidgetCard.js";
export function TagletBlocks({ blocks = [], messageId = "msg", renderText, onSelectOption, onCustomOption, }) {
    const rendered = [];
    const groupedPrompts = new Set();
    for (let i = 0; i < blocks.length; i += 1) {
        if (groupedPrompts.has(i))
            continue;
        const b = blocks[i];
        if (!b)
            continue;
        if (b.type === "text") {
            rendered.push(_jsx("div", { className: "tl-text-block", children: renderText ? renderText(b.text) : b.text }, `t-${i}`));
        }
        else if (b.type === "option") {
            rendered.push(_jsx(OptionCard, { block: b, onSelect: onSelectOption ? (idx, choice) => onSelectOption(b, idx, choice) : undefined, onCustom: onCustomOption ? () => onCustomOption(b) : undefined }, `o-${i}`));
        }
        else if (b.type === "widget") {
            rendered.push(_jsx(WidgetCard, { block: b, messageId: messageId }, `w-${b.widget_id || i}`));
        }
        else if (b.type === "action") {
            if (b.kind === "prompt") {
                const prompts = [b];
                let next = i + 1;
                while (next < blocks.length &&
                    blocks[next]?.type === "action" &&
                    blocks[next]?.kind === "prompt") {
                    prompts.push(blocks[next]);
                    groupedPrompts.add(next);
                    next += 1;
                }
                rendered.push(_jsx("div", { className: "tl-prompt-row", children: prompts.map((p, idx) => (_jsx(ActionCard, { block: p, messageId: messageId }, `a-${p.action_id || `${i}-${idx}`}`))) }, `ap-${i}`));
            }
            else {
                rendered.push(_jsx(ActionCard, { block: b, messageId: messageId }, `a-${b.action_id || i}`));
            }
        }
    }
    return _jsx("div", { className: "tl-blocks", children: rendered });
}
