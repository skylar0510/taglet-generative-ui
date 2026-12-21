import React, { useMemo } from "react";
import { ActionCard } from "./ActionCard.js";
import { messageIdFromBlockId, resolveMessageId } from "./core.js";
import { OptionCard } from "./OptionCard.js";
import { WidgetCard } from "./WidgetCard.js";

export function TagletBlocks({
  blocks = [],
  messageId: messageIdProp,
  renderText,
  onSelectOption,
  onCustomOption,
}) {
  const messageId = useMemo(
    () => messageIdProp ?? messageIdForBlocks(blocks),
    [messageIdProp, blocks],
  );
  const rendered = [];
  const groupedPrompts = new Set();

  for (let i = 0; i < blocks.length; i += 1) {
    if (groupedPrompts.has(i)) continue;
    const b = blocks[i];
    if (!b) continue;
    if (b.type === "text") {
      rendered.push(
        <div key={`t-${i}`} className="tl-text-block">
          {renderText ? renderText(b.text) : b.text}
        </div>,
      );
    } else if (b.type === "option") {
      rendered.push(
        <OptionCard
          key={`o-${i}`}
          block={b}
          onSelect={onSelectOption ? (idx, choice) => onSelectOption(b, idx, choice) : undefined}
          onCustom={onCustomOption ? () => onCustomOption(b) : undefined}
        />,
      );
    } else if (b.type === "widget") {
      rendered.push(
        <WidgetCard
          key={`w-${b.widget_id || i}`}
          block={b}
          messageId={messageId}
        />,
      );
    } else if (b.type === "action") {
      if (b.kind === "prompt") {
        const prompts = [b];
        let next = i + 1;
        while (
          next < blocks.length &&
          blocks[next]?.type === "action" &&
          blocks[next]?.kind === "prompt"
        ) {
          prompts.push(blocks[next]);
          groupedPrompts.add(next);
          next += 1;
        }
        rendered.push(
          <div key={`ap-${i}`} className="tl-prompt-row">
            {prompts.map((p, idx) => (
              <ActionCard
                key={`a-${p.action_id || `${i}-${idx}`}`}
                block={p}
                messageId={messageId}
              />
            ))}
          </div>,
        );
      } else {
        rendered.push(
          <ActionCard
            key={`a-${b.action_id || i}`}
            block={b}
            messageId={messageId}
          />,
        );
      }
    }
  }
  return <div className="tl-blocks">{rendered}</div>;
}

// Without an explicit messageId, reuse the id the parser put into the block
// ids, so cards share keys with the parser's output; failing that, hash the
// blocks' content. A fixed default would make every message share one state.
function messageIdForBlocks(blocks) {
  for (const b of blocks || []) {
    const fromId = messageIdFromBlockId(b?.widget_id ?? b?.action_id);
    if (fromId) return fromId;
  }
  return resolveMessageId(undefined, JSON.stringify(blocks || []), "TagletBlocks");
}
