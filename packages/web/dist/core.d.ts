export interface TextBlock {
  type: "text";
  text: string;
}

export interface OptionBlock {
  type: "option";
  question?: string;
  choices: string[];
  state?: "open" | "answered" | (string & {});
  chosen_index?: number | null;
}

export interface ActionBlock {
  type: "action";
  action_id: string;
  kind: "prompt" | "confirm" | (string & {});
  title: string;
  prompt?: string;
  detail?: string;
  due_at?: string;
  tag?: string;
  note?: string;
  state?: "pending" | "added" | "done" | "expired" | (string & {});
  payload?: Record<string, unknown>;
}

export interface WidgetBlock {
  type: "widget";
  widget_id: string;
  title?: string;
  html: string;
  pending?: boolean;
  error?: string;
}

export type TagletBlock = TextBlock | OptionBlock | ActionBlock | WidgetBlock;

export interface ParseMessageOptions {
  streaming?: boolean;
  messageId?: string;
}

export interface ParsedImageDataUrl {
  mimeType: string;
  ext: string;
  base64: string;
}

export interface StateStore {
  load(widgetId: string): string | null;
  save(widgetId: string, raw: string): boolean;
  isSubmitted(widgetId: string): boolean;
  markSubmitted(widgetId: string, label?: string): void;
  hydrate?(widgetId: string): Promise<RemoteStateRecord | null>;
  syncPatch?(
    widgetId: string,
    patch: {
      state?: string | Record<string, unknown>;
      submitted?: boolean;
      selected_label?: string;
      message_id?: string;
    },
  ): Promise<RemoteStateRecord | null>;
  getRevision?(widgetId: string): number | null;
}

export interface RemoteStateRecord {
  state_revision: number;
  state?: Record<string, unknown> | null;
  state_json?: string | null;
  submitted?: boolean;
  selected_label?: string | null;
}

export interface RemoteStateClient {
  get(path: string): Promise<RemoteStateRecord | null>;
  patch(path: string, body: Record<string, unknown>): Promise<RemoteStateRecord | null>;
}

export interface RemoteStateOptions {
  endpoint?: (id: string) => string;
}

export interface BuildWidgetDocumentOptions {
  widgetId?: string;
  state?: string | null;
  submitted?: boolean;
  selectedLabel?: string;
  dark?: boolean;
  palette?: Record<string, string>;
  allowedImageSources?: string[];
  bridgeAlias?: string;
}

export type WidgetBridgeRequest =
  | { action: "ready" }
  | { action: "resize"; height: number }
  | { action: "saveState"; state: string }
  | { action: "reportError"; message: string }
  | { action: "sendPrompt"; text: string; detail: string }
  | { action: "sendImage"; mimeType: string; ext: string; base64: string; caption: string; detail: string }
  | { action: "copyText"; text: string }
  | { action: "callAction"; name: string; payload: Record<string, unknown> }
  | { action: string; error: string };

export const TAGLET_MAX_STATE_BYTES: number;
export const TAGLET_PLACEHOLDER_HEIGHT: number;
export const TAGLET_PROMPT_MAX: number;
export const TAGLET_DETAIL_MAX: number;
export const TAGLET_COPY_MAX: number;
export const TAGLET_CAPTION_MAX: number;
export const TAGLET_IMAGE_DATA_URL_MAX: number;

export function extractWidgetTitle(attrText?: string): string;
export function sanitizeWidgetHtml(html?: string): string;
export function parseMessage(raw: string, options?: ParseMessageOptions): TagletBlock[];

export class StreamParser {
  constructor(options?: { messageId?: string });
  feed(chunk: string): TagletBlock[];
  finish(): TagletBlock[];
}

export function clampWidgetHeight(raw: unknown): number;
export function parseImageDataUrl(dataUrl: string): ParsedImageDataUrl | null;
export function createLocalStateStore(storage?: Pick<Storage, "getItem" | "setItem"> | null): StateStore;
export function createRemoteStateStore(
  localStore: StateStore,
  client: RemoteStateClient,
  options?: RemoteStateOptions,
): StateStore;
export function extractWidgetFallbackSummary(html: string, maxChars?: number): string;
export function widgetThemeCSS(dark?: boolean, palette?: Record<string, string>): string;
export function widgetCSP(allowedImageSources?: string[]): string;
export function buildWidgetDocument(bodyHtml: string, options?: BuildWidgetDocumentOptions): string;
export function widgetRequest(data: unknown): WidgetBridgeRequest | null;
