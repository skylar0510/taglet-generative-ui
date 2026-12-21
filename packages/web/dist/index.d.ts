import type { ReactNode } from "react";
import type {
  ActionBlock,
  OptionBlock,
  ParsedImageDataUrl,
  StateStore,
  TagletBlock,
  WidgetBlock,
} from "./core.js";

export * from "./core.js";

export interface TagletLabels {
  choicePrefix?: string;
  choiceOpen?: string;
  choiceAnswered?: string;
  choiceCustom?: string;
  actionConfirm?: string;
  actionExpired?: string;
  copied?: string;
  submitted?: string;
  timeout?: string;
  tooLarge?: string;
  runtimeError?: string;
  retry?: string;
}

export interface TagletSendImageRequest extends ParsedImageDataUrl {
  action: "sendImage";
  caption: string;
  detail: string;
}

export interface TagletProviderProps {
  children?: ReactNode;
  dark?: boolean;
  palette?: Record<string, string>;
  stateStore?: StateStore | null;
  allowedImageSources?: string[];
  bridgeAlias?: string;
  labels?: TagletLabels | null;
  onSendPrompt?: (text: string, detail?: string | null) => boolean | void | Promise<boolean | void>;
  onSendImage?: (request: TagletSendImageRequest) => boolean | void | Promise<boolean | void>;
  onActionConfirm?: (
    block: ActionBlock,
    meta?: { messageId?: string },
  ) => boolean | void | Promise<boolean | void>;
  onCallAction?: (
    name: string,
    payload: Record<string, unknown>,
    meta?: { widgetId: string; messageId?: string },
  ) => Record<string, unknown> | boolean | void | Promise<Record<string, unknown> | boolean | void>;
  onCopyText?: (text: string) => void | Promise<void>;
  onToast?: (message: string) => void;
  /** @deprecated Prefer `onActionConfirm` and `onCallAction`. */
  onAction?: (
    action: ActionBlock | { type: string; payload: Record<string, unknown>; widgetId: string },
  ) => Record<string, unknown> | boolean | void | Promise<Record<string, unknown> | boolean | void>;
  /** @deprecated Prefer `onToast`. */
  onNotify?: (message: string) => void;
}

export interface TagletContextValue {
  dark: boolean;
  palette: Record<string, string>;
  stateStore: StateStore;
  allowedImageSources: string[];
  bridgeAlias: string;
  labels: TagletLabels | null;
  callbacksRef: { current: Partial<TagletProviderProps> };
}

export function TagletProvider(props: TagletProviderProps): ReactNode;
export function useTaglet(): TagletContextValue | null;

export interface OptionCardProps {
  block: OptionBlock;
  seq?: string | number;
  onSelect?: (index: number, choice: string) => void;
  onCustom?: () => void;
  selectedIcon?: ReactNode;
  disabled?: boolean;
}

export function OptionCard(props: OptionCardProps): ReactNode;

export interface ActionCardProps {
  block: ActionBlock;
  messageId?: string;
}

export function ActionCard(props: ActionCardProps): ReactNode;

export interface WidgetCardProps {
  block: WidgetBlock;
  messageId?: string;
}

export function WidgetCard(props: WidgetCardProps): ReactNode;

export interface TagletBlocksProps {
  blocks?: TagletBlock[];
  /**
   * Your chat message's own id (the one you passed to parseMessage). Left
   * out, it is recovered from the block ids, or else hashed from the blocks.
   */
  messageId?: string;
  renderText?: (text: string) => ReactNode;
  onSelectOption?: (block: OptionBlock, index: number, choice: string) => void;
  onCustomOption?: (block: OptionBlock) => void;
}

export function TagletBlocks(props: TagletBlocksProps): ReactNode;
