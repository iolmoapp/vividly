import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { todoKey, toolKey } from "../shared/fold";
import { FOLD_RENDERER_KIND, TODO_RENDERER_KIND } from "../shared/timeline";
import { foldRuntime } from "./fold-runtime";
import { transformTodo, transformToolCall } from "./transform";

const todoItem = (text: string, completed = false) => ({
  type: "todo" as const,
  items: [{ text, completed, status: completed ? ("completed" as const) : ("in_progress" as const) }],
});

const toolItem = (callId: string) => ({
  type: "tool_call" as const,
  callId,
  name: "Read",
  status: "completed" as const,
  error: null,
  detail: { type: "read" as const, filePath: "/repo/a.ts", content: "ok" },
});

describe("transformTodo", () => {
  beforeEach(() => {
    foldRuntime.setSettings({ enabled: true, chatDisplay: "collapse_turns", foldTodos: true, scope: "all" });
  });

  afterEach(() => {
    foldRuntime.configure(null);
    foldRuntime.setSettings({ enabled: true, chatDisplay: "collapse_turns", foldTodos: true, scope: "all" });
  });

  it("hides interleaved todo rows when collapsed and hands them back to Paseo when expanded", async () => {
    const t1 = toolItem("todo-test-1");
    const d1 = todoItem("Build feature", false);
    const t2 = toolItem("todo-test-2");
    const d1Key = todoKey(d1.items);

    foldRuntime.configure({
      rpc: vi.fn(async () => ({
        status: "ok" as const,
        epoch: "ep-todo-1",
        rows: [
          { s: 1, at: 1000, k: "b" as const, w: "user_message" },
          { s: 2, at: 2000, k: "t" as const, key: toolKey(t1.callId), st: "completed" as const, look: "read" as const },
          { s: 3, at: 3000, k: "d" as const, key: d1Key, look: "plan" as const, w: "todo" },
          { s: 4, at: 4000, k: "t" as const, key: toolKey(t2.callId), st: "completed" as const, look: "read" as const },
          { s: 5, at: 5000, k: "b" as const, w: "assistant_message" },
        ],
        startCursor: { epoch: "ep-todo-1", seq: 1 },
        endCursor: { epoch: "ep-todo-1", seq: 5 },
        hasOlder: false,
        hasNewer: false,
        reset: false,
        running: false,
      })),
      nudge: vi.fn(),
    });

    // Initial projection registers seen keys.
    transformToolCall({ item: t1, phase: "complete" } as never);
    transformTodo({ item: d1, phase: "complete" });
    transformToolCall({ item: t2, phase: "complete" } as never);

    foldRuntime.acquire("agent-todo-1");
    await vi.waitFor(() => {
      expect(foldRuntime.debugAgent("agent-todo-1")?.loaded).toBe(true);
    });

    // Collapsed: anchor becomes FoldRow, interleaved todo is hidden ({ items: [] }).
    const headCollapsed = transformToolCall({ item: t1, phase: "complete" } as never);
    expect(headCollapsed?.items.map((item) => item.kind)).toEqual([FOLD_RENDERER_KIND]);
    expect(transformTodo({ item: d1, phase: "complete" })).toEqual({ items: [] });

    // Expanded: interleaved todo returns undefined so Paseo renders its native diffed task row.
    foldRuntime.toggle("agent-todo-1", "2", true, toolKey(t1.callId));
    expect(transformTodo({ item: d1, phase: "complete" })).toBeUndefined();

    // Turning foldTodos off restores standalone behavior immediately.
    foldRuntime.setSettings({ foldTodos: false });
    expect(transformTodo({ item: d1, phase: "complete" })).toBeUndefined();
    expect(foldRuntime.debugAgent("agent-todo-1")?.plan?.segments).toHaveLength(2);

    foldRuntime.release("agent-todo-1");
  });

  it("renders fallback TodoRow alongside FoldRow only when a todo row is the anchor of an expanded segment", async () => {
    const d1 = todoItem("Plan first", false);
    const t1 = toolItem("todo-anchor-1");
    const d1Key = todoKey(d1.items);

    foldRuntime.configure({
      rpc: vi.fn(async () => ({
        status: "ok" as const,
        epoch: "ep-todo-2",
        rows: [
          { s: 1, at: 1000, k: "b" as const, w: "user_message" },
          { s: 2, at: 2000, k: "d" as const, key: d1Key, look: "plan" as const, w: "todo" },
          { s: 3, at: 3000, k: "t" as const, key: toolKey(t1.callId), st: "completed" as const, look: "read" as const },
          { s: 4, at: 4000, k: "b" as const, w: "assistant_message" },
        ],
        startCursor: { epoch: "ep-todo-2", seq: 1 },
        endCursor: { epoch: "ep-todo-2", seq: 4 },
        hasOlder: false,
        hasNewer: false,
        reset: false,
        running: false,
      })),
      nudge: vi.fn(),
    });

    transformTodo({ item: d1, phase: "complete" });
    transformToolCall({ item: t1, phase: "complete" } as never);

    foldRuntime.acquire("agent-todo-2");
    await vi.waitFor(() => {
      expect(foldRuntime.debugAgent("agent-todo-2")?.loaded).toBe(true);
    });

    // Collapsed anchor: only FoldRow.
    const collapsed = transformTodo({ item: d1, phase: "complete" });
    expect(collapsed?.items.map((item) => item.kind)).toEqual([FOLD_RENDERER_KIND]);

    // Expanded anchor: FoldRow + fallback TodoRow.
    foldRuntime.toggle("agent-todo-2", "2", true, d1Key);
    const expanded = transformTodo({ item: d1, phase: "complete" });
    expect(expanded?.items.map((item) => item.kind)).toEqual([FOLD_RENDERER_KIND, TODO_RENDERER_KIND]);

    foldRuntime.release("agent-todo-2");
  });
});
