import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";
import { activitySettings } from "../shared/settings";

const host = vi.hoisted(() => ({ settings: {} as any, stateSlots: null as unknown[] | null, stateCursor: 0 }));
vi.mock("@getpaseo/plugin/client", () => ({ useSettings: () => host.settings }));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: "Icon", TextInput: "TextInput" }));
vi.mock("@getpaseo/plugin/client/ui", () => ({ SettingsAction: "SettingsAction", SettingsCard: "SettingsCard", SettingsInput: "SettingsInput", SettingsRow: "SettingsRow", SettingsSection: "SettingsSection", SettingsSelect: "SettingsSelect", SettingsSwitch: "SettingsSwitch" }));
vi.mock("react-native", () => ({
  Pressable: "Pressable",
  Text: "Text",
  View: "View",
  ScrollView: "ScrollView",
  AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
}));
vi.mock("./language-settings", () => ({ LanguageSettings: () => null }));
vi.mock("./i18n-client", () => ({ useI18n: () => undefined }));
vi.mock("./kit", () => ({ toneColor: () => "#ffffff", isDarkTheme: () => true, aria: () => ({}) }));
vi.mock("./loader-preview", () => ({ LoaderPreview: () => null, loaderLabels: { spinner: "转圈", sparkle: "星芒", orb: "光球", snake: "点阵 · 蛇形", matrix: "点阵 · 闪烁" } }));
vi.mock("./settings-preview-rows", () => ({ PreviewPanel: () => null }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useCallback: (fn: unknown) => fn,
  useEffect: () => undefined,
  useMemo: (compute: () => unknown) => compute(),
  useState: (value: unknown) => {
    if (!host.stateSlots) return [typeof value === "function" ? (value as () => unknown)() : value, () => undefined];
    const index = host.stateCursor++;
    if (!(index in host.stateSlots)) host.stateSlots[index] = typeof value === "function" ? (value as () => unknown)() : value;
    return [
      host.stateSlots[index],
      (next: unknown) => {
        host.stateSlots![index] = typeof next === "function" ? (next as (prev: unknown) => unknown)(host.stateSlots![index]) : next;
      },
    ];
  },
}));
vi.mock("./typography", async (original) => ({ ...await original<typeof import("./typography")>(), useTypography: () => ({ scale: 1, line: 1 }) }));

import { ActivitySettings, type SettingsActions } from "./settings";
import { PlainDetail } from "./activity-lazy";

function controls(node: ReactNode): Array<{ type: unknown; props: any }> {
  if (node == null || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap(controls);
  const element = node as ReactElement<any>;
  if (typeof element.type === "function") return controls((element.type as (props: any) => ReactNode)(element.props));
  return [element, ...controls(element.props?.children)];
}
const settle = async () => { for (let n = 0; n < 5; n++) await Promise.resolve(); };

describe("lazy activity surfaces", () => {
  let actions: SettingsActions;
  beforeEach(() => {
    host.stateSlots = null;
    host.stateCursor = 0;
    host.settings = { status: "ready", values: activitySettings.schema.parse({}), revision: "revision-1", saving: false, save: vi.fn(async () => true) };
    actions = { onFoldSettings: vi.fn() };
  });
  const renderSettings = () => controls(ActivitySettings({ theme: { colors: { foreground: "#fff", foregroundMuted: "#888", surface0: "#111", surface2: "#222", border: "#333" } }, actions } as any));

  it("places Chat display first, removes Sidebar / Takeover / Expansion, and forwards display & live switches to foldRuntime", async () => {
    const rendered = renderSettings();
    const sections = rendered.filter((entry) => entry.type === "SettingsSection").map((entry) => entry.props.title);
    expect(sections[0]).toBe("对话显示");
    expect(sections).toEqual(["对话显示", "外观与配色", "自定义十六进制配色", "字体与排版", "输出与滚动", "预览"]);
    expect(rendered.some((entry) => entry.props.label === "显示侧边栏入口")).toBe(false);
    expect(rendered.some((entry) => entry.props.label === "接管")).toBe(false);
    expect(rendered.some((entry) => entry.props.label === "每轮结束后显示时间" || entry.props.label === "Show turn end time")).toBe(false);

    const chatSelect = rendered.find((entry) => entry.type === "SettingsSelect" && entry.props.label === "对话显示")!;
    expect(chatSelect.props.options.map((opt: { value: string }) => opt.value)).toEqual(["full", "collapse_tool_calls", "collapse_turns"]);
    chatSelect.props.onValueChange("collapse_tool_calls");
    await settle();
    expect(host.settings.save).toHaveBeenCalledWith(expect.objectContaining({ chatDisplay: "collapse_tool_calls" }), "revision-1");
    expect(actions.onFoldSettings).toHaveBeenCalledWith({ chatDisplay: "collapse_tool_calls" });

    const liveSwitch = rendered.find((entry) => entry.type === "SettingsSwitch" && entry.props.label === "运行时展开最新操作")!;
    liveSwitch.props.onValueChange(true);
    await settle();
    expect(host.settings.save).toHaveBeenCalledWith(expect.objectContaining({ thoughtTailFollow: true }), "revision-1");
    expect(actions.onFoldSettings).toHaveBeenCalledWith({ showLatestLive: true });
  });

  it("saves autoExpandErrors across all Chat display modes and keeps window size enabled (1–500 or empty = full)", async () => {
    const rendered = renderSettings();
    const errorSwitch = rendered.find((entry) => entry.type === "SettingsSwitch" && entry.props.label === "自动展开错误步骤")!;
    expect(errorSwitch.props).toMatchObject({ value: false, disabled: false });
    errorSwitch.props.onValueChange(true);
    await settle();
    expect(host.settings.save).toHaveBeenCalledWith(expect.objectContaining({ autoExpandErrors: true }), "revision-1");
    expect(actions.onFoldSettings).toHaveBeenCalledWith({ autoExpandErrors: true });

    const windowInput = rendered.find((entry) => entry.type === "SettingsInput" && entry.props.label === "窗口大小")!;
    expect(windowInput.props).toMatchObject({ initialValue: "10", disabled: false, error: null });

    host.settings.values = { ...host.settings.values, thoughtTailLines: null };
    const unlimitedRendered = renderSettings();
    const emptyWindow = unlimitedRendered.find((entry) => entry.type === "SettingsInput" && entry.props.label === "窗口大小")!;
    expect(emptyWindow.props).toMatchObject({ initialValue: "", error: null });
  });

  it("exposes custom hex color inputs (Vivid defaults) including running animation and supports reset", async () => {
    let rendered = renderSettings();
    const animInput = rendered.find((entry) => entry.type === "TextInput" && entry.props.accessibilityLabel === "运行中动画颜色")!;
    expect(animInput.props.value).toBe("#60A5FA");
    const resetAction = () => rendered.find((entry) => entry.type === "SettingsAction" && entry.props.actionLabel === "重置颜色")!;
    expect(resetAction().props.disabled).toBe(true);

    host.settings.values = { ...host.settings.values, customColors: { runningAnimation: "#FF00AA" } };
    rendered = renderSettings();
    expect(rendered.find((entry) => entry.type === "TextInput" && entry.props.accessibilityLabel === "运行中动画颜色")!.props.value).toBe("#FF00AA");
    expect(resetAction().props.disabled).toBe(false);
    resetAction().props.onPress();
    await settle();
    expect(host.settings.save).toHaveBeenCalledWith(expect.objectContaining({ customColors: {} }), "revision-1");
  });

  it("renders the category summary toggle below the 16 category colors once expanded", () => {
    host.stateSlots = [];
    const renderStateful = () => {
      host.stateCursor = 0;
      return renderSettings();
    };
    const isCategoryToggle = (entry: { type: unknown; props: any }) =>
      entry.type === "Pressable" && typeof entry.props.onPress === "function" &&
      controls(entry.props.children).some((child) => child.type === "Text" && child.props.children === "操作类别");

    let rendered = renderStateful();
    const collapsedToggle = rendered.find(isCategoryToggle)!;
    expect(collapsedToggle).toBeDefined();
    expect(rendered.some((entry) => entry.type === "TextInput" && entry.props.accessibilityLabel === "思考")).toBe(false);

    // Click "Show all 16 categories": 16 category rows appear ABOVE the summary toggle.
    collapsedToggle.props.onPress();
    rendered = renderStateful();
    const canceledIdx = rendered.findIndex((entry) => entry.type === "TextInput" && entry.props.accessibilityLabel === "已取消");
    const firstCategoryIdx = rendered.findIndex((entry) => entry.type === "TextInput" && entry.props.accessibilityLabel === "思考");
    const lastCategoryIdx = rendered.findIndex((entry) => entry.type === "TextInput" && entry.props.accessibilityLabel === "其他");
    const expandedToggleIdx = rendered.findIndex(isCategoryToggle);
    const resetIdx = rendered.findIndex((entry) => entry.type === "SettingsAction" && entry.props.actionLabel === "重置颜色");

    expect(canceledIdx).toBeGreaterThan(-1);
    expect(firstCategoryIdx).toBeGreaterThan(canceledIdx);
    expect(lastCategoryIdx).toBeGreaterThan(firstCategoryIdx);
    expect(expandedToggleIdx).toBeGreaterThan(lastCategoryIdx);
    expect(resetIdx).toBeGreaterThan(expandedToggleIdx);
  });

  it("does not apply unsaved settings when a concurrent revision loses", async () => {
    host.settings.save.mockResolvedValue(false);
    const rendered = renderSettings();
    rendered.find((entry) => entry.type === "SettingsSelect" && entry.props.label === "对话显示")!.props.onValueChange("full");
    rendered.find((entry) => entry.type === "SettingsSwitch" && entry.props.label === "运行时展开最新操作")!.props.onValueChange(true);
    await settle();
    expect(actions.onFoldSettings).not.toHaveBeenCalled();
  });

  it("saves the code font only through Apply and only when it is a plain font list", async () => {
    host.settings.values = { ...host.settings.values, monoFont: '"JetBrains Mono"' };
    let rendered = renderSettings();
    const apply = () => rendered.find((entry) => entry.type === "SettingsAction" && entry.props.actionLabel === "应用")!;
    expect(rendered.find((entry) => entry.props.label === "字体" && "initialValue" in entry.props)!.props).toMatchObject({ initialValue: '"JetBrains Mono"', error: null });
    expect(apply().props.disabled).toBe(true);
    rendered.find((entry) => entry.props.label === "字号")!.props.onValueChange("large");
    rendered.find((entry) => entry.props.label === "行距")!.props.onValueChange("double");
    await settle();
    expect(host.settings.save).toHaveBeenCalledTimes(1);
    expect(host.settings.save).toHaveBeenCalledWith(expect.objectContaining({ textSize: "large", monoFont: '"JetBrains Mono"' }), "revision-1");
    host.settings.values = { ...host.settings.values, monoFont: "Mono; } body {" };
    rendered = renderSettings();
    expect(rendered.find((entry) => entry.props.label === "字体" && "initialValue" in entry.props)!.props.error).toBe("只能填字体名（字母、数字、空格和 . _ + -），用逗号分隔，最多 200 个字符。");
    expect(apply().props.disabled).toBe(true);
  });

  it("shows readable plain text before detail code loads, including file bodies and empty-output commands", () => {
    const text = (props: any) => PlainDetail(props).props.children;
    expect(text({ data: { detail: { type: "shell", output: "", command: "npm run check" } } })).toBe("npm run check");
    expect(text({ data: { detail: { type: "read", content: "const answer = 42" } } })).toBe("const answer = 42");
    expect(text({ data: { detail: { type: "edit", unifiedDiff: "-old\n+new" } } })).toBe("-old\n+new");
    expect(text({ text: "\u001b[31m思考中\u001b[0m" })).toBe("思考中");
    expect(text({ text: "x".repeat(10_000) })).toHaveLength(4000);
    expect(text({})).toBe("正在加载详情…");
  });
});
