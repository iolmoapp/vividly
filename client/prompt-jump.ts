import { createContext, createElement, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { Platform } from "react-native";
import * as jsxRuntimeNs from "react/jsx-runtime";
import { scheduleVividWebRaf, scrollVividWebMessageIntoView, scrollVividWebToTop } from "./web";

interface ViewportRefLike {
  current?: {
    scrollToMessage?: (messageId: string) => void;
    holdRow?: (rowId: string, onRelease?: () => void, anchorOffset?: number) => void;
  } | null;
}

interface NativeListRefLike {
  scrollToIndex?: (params: { index: number; animated?: boolean; viewPosition?: number }) => void;
  scrollToOffset?: (params: { offset: number; animated?: boolean }) => void;
  cancelScroll?: () => void;
}

interface AgentStreamHandle {
  items: readonly unknown[];
  viewportRef: ViewportRefLike | null;
  revealLoadedMessage?: (messageId: string) => void;
  visibleMessageIds?: { has?: (id: string) => boolean } | null;
  webScrollEl: unknown;
  nativeListRef: NativeListRefLike | null;
  nativeListData: readonly unknown[];
  nativeDisengageFollow: (() => void) | null;
  historyLoader: { hasOlderHistory: boolean; canLoadEarlier: boolean; onLoadEarlier: () => void } | null;
}

interface StreamContextValue {
  setWebScrollEl: (el: unknown) => void;
  setNativeListRef: (ref: NativeListRefLike | null) => void;
  setNativeListData: (data: readonly unknown[]) => void;
  setNativeDisengageFollow: (fn: (() => void) | null) => void;
  setHistoryLoader: (loader: { hasOlderHistory: boolean; canLoadEarlier: boolean; onLoadEarlier: () => void } | null) => void;
}

const StreamContext = createContext<StreamContextValue | null>(null);
const REGISTRY_KEY = Symbol.for("vividly.promptJumpRegistry.v1");
const PATCH_KEY = Symbol.for("vividly.promptJumpPatch.v2");

function getRegistry(): Map<string, AgentStreamHandle> {
  const g = globalThis as Record<symbol, unknown>;
  let map = g[REGISTRY_KEY] as Map<string, AgentStreamHandle> | undefined;
  if (!map) {
    map = new Map();
    g[REGISTRY_KEY] = map;
  }
  return map;
}

function extractEntryMeta(raw: unknown): { seq: number | null; messageId: string | null; type: string; text: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const item = (r.item ?? r.timelineItem ?? (r.row as Record<string, unknown> | undefined)?.item ?? null) as Record<string, unknown> | null;
  const source = (r.source ?? null) as Record<string, unknown> | null;
  const cursor = (r.timelineCursor ?? null) as Record<string, unknown> | null;
  const type =
    (typeof r.kind === "string" && r.kind) ||
    (typeof item?.type === "string" && item.type) ||
    (typeof r.type === "string" && r.type) ||
    (typeof source?.kind === "string" && source.kind) ||
    "";
  const messageId =
    (r.kind === "plugin" && typeof source?.id === "string" && source.id) ||
    (typeof r.id === "string" && r.id) ||
    (typeof r.messageId === "string" && r.messageId) ||
    (typeof r.clientMessageId === "string" && r.clientMessageId) ||
    (typeof item?.messageId === "string" && item.messageId) ||
    (typeof item?.id === "string" && item.id) ||
    null;
  const seq =
    typeof cursor?.seq === "number"
      ? cursor.seq
      : typeof r.seqStart === "number"
        ? r.seqStart
        : typeof r.seq === "number"
          ? r.seq
          : typeof (r.row as Record<string, unknown> | undefined)?.seqStart === "number"
            ? ((r.row as Record<string, unknown>).seqStart as number)
            : null;
  const text =
    (typeof r.text === "string" && r.text) ||
    (typeof item?.text === "string" && item.text) ||
    "";
  return { seq, messageId, type, text };
}

function findUserMessageInList(list: readonly unknown[], seq: number | null, text: string): { index: number; messageId: string | null } | null {
  if (seq !== null) {
    for (let i = 0; i < list.length; i += 1) {
      const m = extractEntryMeta(list[i]);
      if (m && m.seq === seq && (!m.type || m.type === "user_message")) {
        return { index: i, messageId: m.messageId };
      }
    }
  }
  const needle = text.trim();
  const shortNeedle = needle.slice(0, 80);
  if (shortNeedle) {
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const m = extractEntryMeta(list[i]);
      if (!m || m.type !== "user_message") continue;
      const body = m.text.trim();
      if (body && (body === needle || body.startsWith(shortNeedle) || needle.startsWith(body.slice(0, 80)))) {
        return { index: i, messageId: m.messageId };
      }
    }
  }
  return null;
}

export function jumpToUserPrompt(agentId: string, target: { readonly seq: number | null; readonly text: string }): void {
  const handle = getRegistry().get(agentId);
  if (!handle) return;

  let historyPulls = 0;
  const run = (attempt: number) => {
    const foundInItems = findUserMessageInList(handle.items, target.seq, target.text);
    const messageId = foundInItems?.messageId ?? null;

    if (Platform.OS === "web") {
      // If the row is already in the DOM, center directly without triggering Paseo's top-align settle loop.
      const alignedNow = scrollVividWebMessageIntoView(handle.webScrollEl, {
        messageId,
        promptText: target.text,
      });
      if (alignedNow) {
        for (const delay of [80, 200]) {
          setTimeout(() => {
            scrollVividWebMessageIntoView(handle.webScrollEl, {
              messageId,
              promptText: target.text,
            });
          }, delay);
        }
        return;
      }
      if (messageId) {
        try {
          handle.revealLoadedMessage?.(messageId);
        } catch {
          // Ignore reveal errors.
        }
        try {
          handle.viewportRef?.current?.scrollToMessage?.(messageId);
        } catch {
          // Ignore scrollToMessage errors.
        }
      }
      const alignedAfter = scrollVividWebMessageIntoView(handle.webScrollEl, {
        messageId,
        promptText: target.text,
      });
      if (alignedAfter) {
        for (const delay of [100, 240, 400]) {
          setTimeout(() => {
            scrollVividWebMessageIntoView(handle.webScrollEl, {
              messageId,
              promptText: target.text,
            });
          }, delay);
        }
        return;
      }
      const isVisible = messageId && handle.visibleMessageIds?.has ? handle.visibleMessageIds.has(messageId) : false;
      if (!isVisible && historyPulls < 10) {
        const loader = handle.historyLoader;
        if (loader?.hasOlderHistory && loader.canLoadEarlier) {
          historyPulls += 1;
          try {
            loader.onLoadEarlier();
          } catch {
            // Ignore pagination error.
          }
        } else {
          scrollVividWebToTop(handle.webScrollEl);
        }
      }
      if (attempt < 24) {
        setTimeout(() => run(attempt + 1), attempt < 4 ? 140 : 320);
      }
      return;
    }

    // Mobile (iOS / Android): center directly via LegendList viewPosition: 0.5 (matching Forkly arrows)
    // whenever the row is already present; fall back to Paseo's scrollToMessage only to reveal/load unmounted rows.
    const vp = handle.viewportRef?.current;
    const listRef = handle.nativeListRef;
    const data = handle.nativeListData;
    if (listRef && data.length > 0) {
      let rowIdx = -1;
      if (messageId) {
        for (let i = 0; i < data.length; i += 1) {
          const m = extractEntryMeta(data[i]);
          const r = data[i] as Record<string, unknown> | null | undefined;
          if (
            m?.messageId === messageId ||
            r?.id === messageId ||
            r?.key === messageId ||
            (typeof r?.rowKey === "string" && r.rowKey.includes(messageId))
          ) {
            rowIdx = i;
            break;
          }
        }
      }
      if (rowIdx < 0) {
        const hit = findUserMessageInList(data, target.seq, target.text);
        if (hit) rowIdx = hit.index;
      }
      if (rowIdx >= 0 && typeof listRef.scrollToIndex === "function") {
        // Disengage Paseo's stick-to-bottom so LegendList does not snap back after layout shrinks.
        try {
          handle.nativeDisengageFollow?.();
        } catch {
          // Ignore disengage error.
        }
        try {
          vp?.holdRow?.(messageId ?? "", () => {}, 0);
        } catch {
          // Ignore holdRow error.
        }
        const jumpToRow = (idx: number) => {
          try {
            handle.nativeListRef?.cancelScroll?.();
            handle.nativeListRef?.scrollToIndex?.({ index: idx, animated: false, viewPosition: 0.5 });
          } catch {
            // Ignore scroll race.
          }
        };
        jumpToRow(rowIdx);
        if (attempt === 0) {
          for (const delay of [140, 340]) {
            setTimeout(() => {
              const curData = handle.nativeListData;
              const retryHit = findUserMessageInList(curData, target.seq, target.text);
              jumpToRow(retryHit ? retryHit.index : rowIdx);
            }, delay);
          }
        }
        return;
      }
    }

    if (messageId && typeof vp?.scrollToMessage === "function") {
      try {
        handle.revealLoadedMessage?.(messageId);
      } catch {
        // Ignore reveal errors.
      }
      if (attempt === 0) {
        try {
          vp.scrollToMessage(messageId);
        } catch {
          // Ignore scrollToMessage errors.
        }
      }
    }
    if (!foundInItems && historyPulls < 10) {
      const loader = handle.historyLoader;
      if (loader?.hasOlderHistory && loader.canLoadEarlier) {
        historyPulls += 1;
        try {
          loader.onLoadEarlier();
        } catch {
          // Ignore pagination error.
        }
      } else if (typeof listRef?.scrollToOffset === "function") {
        try {
          listRef.scrollToOffset({ offset: 0, animated: false });
        } catch {
          // Ignore offset error.
        }
      }
    }
    if (attempt < 24) {
      setTimeout(() => run(attempt + 1), attempt < 4 ? 160 : 340);
    }
  };

  scheduleVividWebRaf(() => run(0));
}

function assignRef(ref: unknown, value: unknown): void {
  if (!ref) return;
  if (typeof ref === "function") {
    try {
      (ref as (v: unknown) => void)(value);
    } catch {
      // Ignore upstream ref callback error.
    }
  } else if (typeof ref === "object" && "current" in (ref as Record<string, unknown>)) {
    try {
      (ref as { current: unknown }).current = value;
    } catch {
      // Ignore read-only ref.
    }
  }
}

function VividStreamBridge({
  vividAgentId: agentId,
  vividItems: items,
  vividViewportRef: viewportRef,
  vividRevealLoadedMessage: revealLoadedMessage,
  vividVisibleMessageIds: visibleMessageIds,
  children,
}: {
  readonly vividAgentId: string;
  readonly vividItems: readonly unknown[];
  readonly vividViewportRef: ViewportRefLike | null;
  readonly vividRevealLoadedMessage?: (messageId: string) => void;
  readonly vividVisibleMessageIds?: { has?: (id: string) => boolean } | null;
  readonly children: ReactNode;
}) {
  const handleRef = useRef<AgentStreamHandle>({
    items,
    viewportRef,
    revealLoadedMessage,
    visibleMessageIds,
    webScrollEl: null,
    nativeListRef: null,
    nativeListData: [],
    nativeDisengageFollow: null,
    historyLoader: null,
  });
  handleRef.current.items = items;
  handleRef.current.viewportRef = viewportRef;
  handleRef.current.revealLoadedMessage = revealLoadedMessage;
  handleRef.current.visibleMessageIds = visibleMessageIds;

  useEffect(() => {
    const reg = getRegistry();
    reg.set(agentId, handleRef.current);
    return () => {
      if (reg.get(agentId) === handleRef.current) reg.delete(agentId);
    };
  }, [agentId]);

  const ctx = useRef<StreamContextValue>({
    setWebScrollEl(el) {
      handleRef.current.webScrollEl = el;
    },
    setNativeListRef(ref) {
      handleRef.current.nativeListRef = ref;
    },
    setNativeListData(data) {
      handleRef.current.nativeListData = data;
    },
    setNativeDisengageFollow(fn) {
      handleRef.current.nativeDisengageFollow = fn;
    },
    setHistoryLoader(loader) {
      handleRef.current.historyLoader = loader;
    },
  }).current;

  return createElement(StreamContext.Provider, { value: ctx }, children);
}

function VividScrollCapture({
  origType,
  origProps,
  origFn,
  isWebDiv,
}: {
  readonly origType: unknown;
  readonly origProps: Record<string, unknown>;
  readonly origFn: JsxFn;
  readonly isWebDiv: boolean;
}) {
  const ctx = useContext(StreamContext);
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const origRefLatest = useRef(origProps.ref);
  origRefLatest.current = origProps.ref;
  const origOnScrollBeginDragLatest = useRef<((event: unknown) => void) | undefined>(
    typeof origProps.onScrollBeginDrag === "function"
      ? (origProps.onScrollBeginDrag as (event: unknown) => void)
      : undefined,
  );
  origOnScrollBeginDragLatest.current =
    typeof origProps.onScrollBeginDrag === "function"
      ? (origProps.onScrollBeginDrag as (event: unknown) => void)
      : undefined;

  if (!isWebDiv && ctx && Array.isArray(origProps.data)) {
    ctx.setNativeListData(origProps.data as readonly unknown[]);
  }
  useEffect(() => {
    if (isWebDiv || !ctx) return;
    ctx.setNativeDisengageFollow(() => {
      origOnScrollBeginDragLatest.current?.({ nativeEvent: { contentOffset: { y: 0 } } });
    });
    return () => {
      ctx.setNativeDisengageFollow(null);
    };
  }, [isWebDiv, ctx]);

  const mergedRef = useCallback(
    (node: unknown) => {
      assignRef(origRefLatest.current, node);
      if (isWebDiv) ctxRef.current?.setWebScrollEl(node);
      else ctxRef.current?.setNativeListRef((node as NativeListRefLike | null) ?? null);
    },
    [isWebDiv],
  );

  return origFn(origType, { ...origProps, ref: mergedRef }) as ReactNode;
}

function VividHistorySlotCapture({
  hasOlder,
  canLoad,
  onLoad,
  children,
}: {
  readonly hasOlder: boolean;
  readonly canLoad: boolean;
  readonly onLoad: () => void;
  readonly children: ReactNode;
}) {
  const ctx = useContext(StreamContext);
  useEffect(() => {
    ctx?.setHistoryLoader({ hasOlderHistory: hasOlder, canLoadEarlier: canLoad, onLoadEarlier: onLoad });
    return () => {
      ctx?.setHistoryLoader(null);
    };
  }, [ctx, hasOlder, canLoad, onLoad]);
  return children;
}

type JsxFn = (type: unknown, props: Record<string, unknown>, key?: unknown) => unknown;

interface MutableJsxRuntime {
  jsx: JsxFn;
  jsxs: JsxFn;
  [key: symbol]: unknown;
}

type PatchHandler = (
  orig: JsxFn,
  origJsx: JsxFn,
  type: unknown,
  props: Record<string, unknown>,
  key?: unknown,
) => unknown;

interface PatchState {
  active: boolean;
  nextId: number;
  handlers: Array<{ id: number; fn: PatchHandler }>;
}

function resolveMutableJsxRuntime(): MutableJsxRuntime | null {
  const candidates: MutableJsxRuntime[] = [];
  let cur: unknown = jsxRuntimeNs;
  for (let depth = 0; depth < 5 && cur && typeof cur === "object"; depth += 1) {
    const obj = cur as MutableJsxRuntime & { default?: unknown };
    if (typeof obj.jsx === "function" && typeof obj.jsxs === "function") {
      candidates.push(obj);
    }
    if (obj.default && obj.default !== cur) {
      cur = obj.default;
    } else {
      break;
    }
  }
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const candidate = candidates[i]!;
    const jsxDesc = Object.getOwnPropertyDescriptor(candidate, "jsx");
    const jsxsDesc = Object.getOwnPropertyDescriptor(candidate, "jsxs");
    if (
      jsxDesc &&
      jsxsDesc &&
      (jsxDesc.writable || jsxDesc.configurable) &&
      (jsxsDesc.writable || jsxsDesc.configurable)
    ) {
      return candidate;
    }
  }
  return null;
}

export function installVividlyPromptJump(): () => void {
  const rt = resolveMutableJsxRuntime();
  if (!rt) return () => {};

  const handler: PatchHandler = (orig, origJsx, type, props, key) => {
    if (
      typeof type === "function" &&
      type !== VividStreamBridge &&
      type !== VividScrollCapture &&
      typeof props.agentId === "string" &&
      typeof props.serverId === "string" &&
      Array.isArray(props.items) &&
      "viewportRef" in props &&
      typeof props.revealLoadedMessage === "function" &&
      "visibleMessageIds" in props
    ) {
      return origJsx(
        VividStreamBridge,
        {
          vividAgentId: props.agentId,
          vividItems: props.items,
          vividViewportRef: (props.viewportRef as ViewportRefLike | null) ?? null,
          vividRevealLoadedMessage: props.revealLoadedMessage as (id: string) => void,
          vividVisibleMessageIds: (props.visibleMessageIds as { has?: (id: string) => boolean } | null) ?? null,
          children: orig(type, props, key),
        },
        key,
      );
    }

    const isWebDiv = type === "div" && props["data-testid"] === "agent-chat-scroll";
    const isNativeList =
      !isWebDiv &&
      type !== VividScrollCapture &&
      props.testID === "agent-chat-scroll";
    if (isWebDiv || isNativeList) {
      return origJsx(VividScrollCapture, { origType: type, origProps: props, origFn: orig, isWebDiv }, key);
    }

    if (
      type !== VividHistorySlotCapture &&
      typeof props.onLoadEarlier === "function" &&
      typeof props.hasOlderHistory === "boolean" &&
      typeof props.canLoadEarlier === "boolean" &&
      "paginationState" in props
    ) {
      return origJsx(
        VividHistorySlotCapture,
        {
          hasOlder: props.hasOlderHistory,
          canLoad: props.canLoadEarlier,
          onLoad: props.onLoadEarlier as () => void,
          children: orig(type, props, key),
        },
        key,
      );
    }

    return orig(type, props, key);
  };

  const existing = rt[PATCH_KEY] as PatchState | undefined;
  if (existing && Array.isArray(existing.handlers)) {
    const id = existing.nextId++;
    existing.handlers.push({ id, fn: handler });
    existing.active = true;
    return () => {
      existing.handlers = existing.handlers.filter((h) => h.id !== id);
      existing.active = existing.handlers.length > 0;
    };
  }

  const state: PatchState = {
    active: true,
    nextId: 2,
    handlers: [{ id: 1, fn: handler }],
  };
  const origJsx = rt.jsx;
  const origJsxs = rt.jsxs;

  const wrap = (orig: JsxFn): JsxFn =>
    function vividPromptJumpJsx(type: unknown, props: Record<string, unknown>, key?: unknown): unknown {
      if (!state.active || state.handlers.length === 0 || !props || typeof props !== "object") {
        return orig(type, props, key);
      }
      const activeHandler = state.handlers[state.handlers.length - 1]!.fn;
      return activeHandler(orig, origJsx, type, props, key);
    };

  try {
    rt.jsx = wrap(origJsx);
    rt.jsxs = wrap(origJsxs);
    rt[PATCH_KEY] = state;
  } catch {
    // Non-writable jsx-runtime fallback.
  }

  return () => {
    state.handlers = state.handlers.filter((h) => h.id !== 1);
    state.active = state.handlers.length > 0;
  };
}
