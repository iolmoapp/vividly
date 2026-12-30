import { Platform } from "react-native";
import type { TextProps, ViewProps } from "react-native";

// System font stacks: zero bytes over the wire, resolving to each OS's newest
// built-in faces (SF Pro/SF Mono on Apple, Segoe UI Variable on Windows 11,
// Roboto on Android/ChromeOS). `ui-monospace` is Safari 13.1+, Chromium 106+,
// Firefox 92+; unknown keywords are skipped left-to-right, so the named
// fallbacks are load-bearing on older engines.
const UI_STACK =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen-Sans, Ubuntu, Cantarell, "Helvetica Neue", Arial, sans-serif';
export const MONO_STACK =
  'ui-monospace, "SF Mono", "Cascadia Code", "Cascadia Mono", Menlo, Consolas, "Liberation Mono", monospace';

const STYLE_ELEMENT_ID = "vividly-fonts";

/**
 * Opts a subtree out of the host's global font rule. Paseo forces its own UI
 * font onto everything except `[data-pmono]` subtrees, so a card root carrying
 * this keeps the plugin's own stacks. On native the prop is ignored, where the
 * `fontFamily: "monospace"` styles apply unchanged.
 */
export const pmonoViewEscape = {
  dataSet: { pmono: true },
} as unknown as ViewProps;

/** Marks UI-sans text (headers, prose). Ties resolve by stylesheet order. */
export const cuiTextEscape = {
  dataSet: { cui: true },
} as unknown as TextProps;

/** Marks UI-sans subtrees (reasoning prose): wins over the mono container. */
export const cuiViewEscape = {
  dataSet: { cui: true },
} as unknown as ViewProps;

/** Marks mono subtrees (code, diffs): declared last, so it wins ties. */
export const cmonoViewEscape = {
  dataSet: { cmono: true },
} as unknown as ViewProps;

/** Marks inline code spans inside sans prose: mono always wins. */
export const cmonoTextEscape = {
  dataSet: { cmono: true },
} as unknown as TextProps;

declare const document:
  | {
      createElement(tag: string): { id: string; textContent: string | null };
      getElementById(id: string): unknown | null;
      head: { appendChild(node: unknown): void };
    }
  | undefined;

let monoStack = MONO_STACK;

function fontRules(mono: string): string {
  return [
    `[data-cui][data-cui], [data-cui][data-cui] * { font-family: ${UI_STACK}; }`,
    `[data-cmono][data-cmono], [data-cmono][data-cmono] * { font-family: ${mono}; }`,
  ].join("\n");
}

/** 0.9.0: the code font setting for `[data-cmono]` subtrees; `stack` comes from shared/typography.ts monoFontStack. */
export function setMonoFontStack(stack: string | undefined): void {
  const next = stack || MONO_STACK;
  if (next === monoStack) return;
  monoStack = next;
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const node = document.getElementById(STYLE_ELEMENT_ID) as { textContent: string | null } | null;
  if (node) node.textContent = fontRules(next);
}

/**
 * Installs the plugin's font stacks. Web-only: a no-op on native, where the
 * `fontFamily` styles apply. The doubled attribute selectors outscore React
 * Native Web's atomic classes without `!important`; `data-pmono` on card roots
 * excludes the subtree from the host's `--paseo-ui-font` rule.
 */
export function installColorfulFonts(): () => void {
  if (Platform.OS !== "web") return () => {};
  if (typeof document === "undefined") return () => {};
  if (document.getElementById(STYLE_ELEMENT_ID)) return () => {};

  const style = document.createElement("style");
  style.id = STYLE_ELEMENT_ID;
  style.textContent = fontRules(monoStack);
  document.head.appendChild(style);

  return () => {
    const node = document.getElementById(STYLE_ELEMENT_ID);
    if (node && typeof (node as { remove?: unknown }).remove === "function") {
      (node as { remove: () => void }).remove();
    }
  };
}

interface VividWebRect {
  readonly top: number;
  readonly height: number;
}

interface VividWebEl {
  textContent?: string | null;
  scrollTop?: number;
  scrollHeight?: number;
  clientHeight?: number;
  getAttribute?: (name: string) => string | null;
  getBoundingClientRect?: () => VividWebRect;
  querySelector?: (selector: string) => VividWebEl | null;
  querySelectorAll?: (selector: string) => ArrayLike<VividWebEl>;
}

function escapeCssAttr(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function scheduleVividWebRaf(cb: () => void): () => void {
  const g = globalThis as unknown as {
    requestAnimationFrame?: (fn: () => void) => number;
    cancelAnimationFrame?: (id: number) => void;
  };
  if (Platform.OS === "web" && typeof g.requestAnimationFrame === "function") {
    const id = g.requestAnimationFrame(cb);
    return () => g.cancelAnimationFrame?.(id);
  }
  const t = setTimeout(cb, 16);
  return () => clearTimeout(t);
}

export function scrollVividWebToTop(scrollEl: unknown): void {
  if (Platform.OS !== "web" || !scrollEl || typeof scrollEl !== "object") return;
  const el = scrollEl as VividWebEl;
  if (typeof el.scrollTop === "number") el.scrollTop = 0;
}

export function scrollVividWebMessageIntoView(
  scrollEl: unknown,
  options: { readonly messageId: string | null; readonly promptText: string },
): boolean {
  if (Platform.OS !== "web" || !scrollEl || typeof scrollEl !== "object") return false;
  const scroller = scrollEl as VividWebEl;
  if (typeof scroller.getBoundingClientRect !== "function") return false;

  let target: VividWebEl | null = null;
  if (options.messageId && typeof scroller.querySelector === "function") {
    target = scroller.querySelector(`[data-message-id="${escapeCssAttr(options.messageId)}"]`);
  }
  if (!target && options.promptText && typeof scroller.querySelectorAll === "function") {
    const needle = options.promptText.trim().slice(0, 64).toLowerCase();
    if (needle) {
      const rows = scroller.querySelectorAll("[data-message-id], [data-history-row-id]");
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const row = rows[i];
        // Never match Vividly's own pinned-prompt card instead of the real user message row.
        if (row?.querySelector?.('[data-vivid-pinned-prompt="1"]')) continue;
        const content = row?.textContent?.trim().toLowerCase() ?? "";
        if (content && content.includes(needle)) {
          target = row ?? null;
          break;
        }
      }
    }
  }
  if (!target || typeof target.getBoundingClientRect !== "function") return false;

  const containerRect = scroller.getBoundingClientRect();
  const rowRect = target.getBoundingClientRect();
  if (containerRect.height <= 0 || rowRect.height <= 0) return false;
  if (typeof scroller.scrollTop === "number") {
    // Center normal messages vertically (matching Forkly up/down arrows); keep very tall messages near upper-middle.
    const desiredTop =
      rowRect.height > containerRect.height * 0.6
        ? containerRect.top + containerRect.height * 0.25
        : containerRect.top + (containerRect.height - rowRect.height) / 2;
    const delta = rowRect.top - desiredTop;
    if (Math.abs(delta) > 2) {
      const maxScroll = Math.max(0, (scroller.scrollHeight ?? 0) - (scroller.clientHeight ?? 0));
      scroller.scrollTop = Math.max(0, Math.min(maxScroll, scroller.scrollTop + delta));
    }
  }
  return true;
}
