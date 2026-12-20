import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import type { ReactNode } from "react";
import { ScrollView, Text, View, type TextStyle } from "react-native";
import { CATEGORY_COLOR_KEYS } from "../shared/colors";
import { STRENGTH_OPACITY, activitySettings, type ChatDisplay, type CustomColors, type LoaderKind, type PaletteMode } from "../shared/settings";
import { PIN_COLLAPSED_LINES } from "../shared/prompt-pin";
import { densityMetrics, type DensityMetrics } from "../shared/density";
import { foldCountParts, foldTitle, formatFoldDuration } from "../shared/fold";
import { formatDuration } from "../shared/timing";
import { looks, statusLooks, type LookKey, type RowStatus } from "../shared/vivid-model";
import { formatReasoningMeta, type ActivityPalette } from "../shared/presentation";
import { buildActivityStyles, type ActivityStyles } from "./activity-styles";
import { DiffBlock, ReasoningStep } from "./activity-details";
import { DiffBlocks, Glyph } from "./diffstat";
import { hue, isDarkTheme, withAlpha } from "./kit";
import { vividSyntaxColors } from "./syntax-colors";
import { emphasizeShellHead, highlightCodeSync, type HighlightToken } from "./highlight";
import type { SettingsActions } from "./settings";
import { typesetStyle, useTypography } from "./typography";
import { DiffPills, lookColor, runningAnimationColor, statusColor } from "./vivid";
import { t } from "../shared/text";

export interface PreviewPanelProps {
  theme: PluginTheme;
  paletteFor: (theme: PluginTheme, mode: PaletteMode, customColors?: CustomColors) => ActivityPalette;
  actions: SettingsActions;
  compact: boolean;
  native?: boolean;
}

const SAMPLE_COMMAND = 'echo "$(git rev-parse --short HEAD)" && npm ci --omit=dev || true # smoke';
const SAMPLE_HEREDOC_COMMAND = 'cat <<CFG && npm ci --omit=dev || true # demo';
const SAMPLE_QUESTION = () => t("settings.previewQuestion");
const reasoningSample = () => t("settings.previewReasoning").split("\n");
const SAMPLE_LIVE_OUTPUT = [
  "[1/16] checking workspace config...",
  "[2/16] resolving dependencies...",
  "[3/16] building client/vivid.tsx...",
  "[4/16] building client/activity.tsx...",
  "[5/16] building client/fold-row.tsx...",
  "[6/16] building client/settings.tsx...",
  "[7/16] building ui chunk...",
  "[8/16] building pi chunk...",
  "[9/16] building fx chunk...",
  "[10/16] typecheck passed (0 errors)",
  "[11/16] lint passed (0 errors)",
  "[12/16] running shared tests (312 passed)",
  "[13/16] running client tests (264 passed)",
  "[14/16] running server tests (188 passed)",
  "[15/16] running hermesc bytecode check...",
  "export function renderApp(root: HTMLElement) { mount(<Application theme={theme} routes={routes} store={store} middlewares={[logger, router]} />, root); } // app bootstrap entry point",
];

interface PreviewValues {
  strength: "dim" | "faded" | "soft" | "full";
  chatDisplay: ChatDisplay;
  tailFollow: boolean;
  tailLines: number | null;
  autoExpandErrors: boolean;
  loader: LoaderKind;
  customColors: CustomColors;
}

function Dot({ color, size = 12 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/** 类别 tile：淡色调底 + lucide 图标（镜像真实行的 CategoryTile，遵循自定义色）。 */
function Tile({ theme, look, size, customColors }: { theme: PluginTheme; look: LookKey; size: number; customColors?: CustomColors }) {
  const meta = looks[look];
  const color = lookColor(theme, look, "solid", customColors);
  return (
    <View style={{ width: size, height: size, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: withAlpha(color.startsWith("#") ? color : "#888888", isDarkTheme(theme) ? 0.2 : 0.13), flexShrink: 0 }}>
      <Icon name={meta.icon} size={Math.round(size * 0.62)} color={color} />
    </View>
  );
}

/** 软色状态丸（镜像真实行的 StatusPill）。 */
function Pill({ color, soft, text }: { color: string; soft: string; text: string }) {
  return (
    <View style={{ height: 18, paddingHorizontal: 6, borderRadius: 9, justifyContent: "center", backgroundColor: soft, flexShrink: 0 }}>
      <Text numberOfLines={1} style={{ color, fontSize: 11, fontWeight: "700" }}>{text}</Text>
    </View>
  );
}

/** Mirrors real StatusMark without registering live motion hooks; uses actions.LoaderMark for running rows. */
function PreviewStatusMark({
  theme,
  status,
  size,
  loader,
  customColors,
  Mark,
}: {
  theme: PluginTheme;
  status: RowStatus;
  size: number;
  loader: LoaderKind;
  customColors: CustomColors;
  Mark?: SettingsActions["LoaderMark"];
}) {
  const box = { width: size, height: size, alignItems: "center" as const, justifyContent: "center" as const, flexShrink: 0 };
  if (status === "running") {
    const color = runningAnimationColor(theme, customColors, "solid");
    return (
      <View style={box}>
        {Mark ? <Mark kind={loader} size={size} color={color} /> : <Icon name="LoaderCircle" size={size} color={color} />}
      </View>
    );
  }
  const color = statusColor(theme, status, "solid", customColors);
  if (status === "canceled") {
    return <View style={box}><Icon name="CircleSlash2" size={size - 2} color={color} /></View>;
  }
  return (
    <View style={box}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
        <Icon name={statusLooks[status].icon} size={Math.round(size * 0.62)} color="#ffffff" />
      </View>
    </View>
  );
}

/** 行头命令的语法色段（真 Prism bash 语法；vivid 派生 12 色 + 首词粗体/注释斜体）。 */
function shellSegments(command: string, theme: PluginTheme): ReactNode | null {
  const lines = highlightCodeSync(command, "shell", vividSyntaxColors(theme));
  const line = lines && emphasizeShellHead(lines)?.[0];
  if (!line || line.length <= 1) return null;
  return (
    <>
      {line.map((token, index) => (
        <Text key={index} style={shellTokenStyle(token)}>{token.content}</Text>
      ))}
    </>
  );
}

function shellTokenStyle(token: HighlightToken) {
  if (!token.color && !token.fontStyle) return null;
  return {
    ...(token.color ? { color: token.color } : null),
    ...(token.fontStyle && token.fontStyle & 1 ? { fontStyle: "italic" as const } : null),
    ...(token.fontStyle && token.fontStyle & 2 ? { fontWeight: "700" as const } : null),
  };
}

function idleOpacity(values: Pick<PreviewValues, "strength">, opts: { expanded?: boolean } = {}): number | null {
  if (values.strength === "full") return null;
  if (opts.expanded) return null;
  return STRENGTH_OPACITY[values.strength];
}

function card(children: ReactNode, opacity: number | null, styles: ActivityStyles): ReactNode {
  return <View style={[styles.card, opacity != null ? { opacity } : null]}>{children}</View>;
}

/** Mirrors real TurnTokens under the last summary bar of a finished turn. */
function TokensReplica({ theme, indent }: { theme: PluginTheme; indent: number }) {
  const parts = [
    { hueName: "blue" as const, text: t("fold.tokensIn", { count: "12k" }) },
    { hueName: "teal" as const, text: t("fold.tokensCached", { count: "80k" }) },
    { hueName: "violet" as const, text: t("fold.tokensOut", { count: "2.4k" }) },
  ];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingLeft: indent, paddingRight: 6, paddingTop: 2, paddingBottom: 2, minWidth: 0 }}>
      <Glyph name="Coins" color={hue(theme, "amber")} />
      <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 11, lineHeight: 15, flexShrink: 1, minWidth: 0 }}>
        {t("fold.turn")}
        {parts.map((part, index) => (
          <Text key={part.hueName}>
            {index > 0 ? t("ui.metaSeparator") : "  "}
            <Text style={{ color: hue(theme, part.hueName, "text"), fontWeight: "700", fontVariant: ["tabular-nums"] }}>{part.text}</Text>
          </Text>
        ))}
      </Text>
    </View>
  );
}

/** Mirrors real FoldRow (Layers tile, proportional LookBar, colored counts, diffstat, status mark, expanded band). */
function FoldReplica({
  theme,
  metrics,
  compact,
  values,
  Mark,
  mode,
  steps,
  hidden,
  counts,
  failed = 0,
  durationMs = null,
  files = 0,
  added = 0,
  removed = 0,
  expanded,
  showingErrors = false,
  tokens = false,
}: {
  theme: PluginTheme;
  metrics: DensityMetrics;
  compact: boolean;
  values: PreviewValues;
  Mark?: SettingsActions["LoaderMark"];
  mode: "done" | "earlier";
  steps: number;
  hidden: number;
  counts: ReadonlyArray<readonly [LookKey, number]>;
  failed?: number;
  durationMs?: number | null;
  files?: number;
  added?: number;
  removed?: number;
  expanded: boolean;
  showingErrors?: boolean;
  tokens?: boolean;
}) {
  const done = mode === "done";
  const status: RowStatus = !done ? "running" : failed > 0 ? "failed" : "completed";
  const quiet = values.strength !== "full" && done && !expanded && !showingErrors;
  const tileColor = statusColor(theme, status, "solid", values.customColors);
  const bandColor = statusColor(theme, done ? (status === "failed" ? "failed" : "completed") : "running", "solid", values.customColors);
  const okText = statusColor(theme, "completed", "text", values.customColors);
  const okFill = statusColor(theme, "completed", "solid", values.customColors);
  const failText = statusColor(theme, "failed", "text", values.customColors);
  const failFill = statusColor(theme, "failed", "solid", values.customColors);
  const failSoft = statusColor(theme, "failed", "soft", values.customColors);
  const parts = foldCountParts(counts);
  const duration = done ? formatFoldDuration(durationMs) : null;
  const indent = (compact ? 6 : 8) + metrics.tile + metrics.gap;
  const numberStyle: TextStyle = { fontSize: 12, lineHeight: metrics.lineHeight, fontWeight: "700", fontVariant: ["tabular-nums"] };

  return (
    <View style={{ marginTop: 6, marginBottom: 6, ...(quiet ? { opacity: STRENGTH_OPACITY[values.strength] } : null) }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: metrics.gap,
          minHeight: metrics.rowMinHeight,
          paddingVertical: metrics.rowPaddingVertical,
          paddingLeft: compact ? 6 : 8,
          paddingRight: 6,
          minWidth: 0,
          borderRadius: 8,
          overflow: "hidden",
          backgroundColor: expanded ? withAlpha(bandColor, isDarkTheme(theme) ? 0.1 : 0.07) : "transparent",
        }}
      >
        <View
          style={{
            width: metrics.tile,
            height: metrics.tile,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: withAlpha(tileColor.startsWith("#") ? tileColor : "#888888", isDarkTheme(theme) ? 0.2 : 0.13),
            flexShrink: 0,
          }}
        >
          <Icon name="Layers" size={Math.round(metrics.tile * 0.62)} color={tileColor} />
        </View>
        <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "700", lineHeight: metrics.lineHeight, flexShrink: 0 }}>
          {foldTitle({ mode, steps, hidden })}
        </Text>
        {!compact && counts.length > 0 ? (
          <View style={{ flexDirection: "row", width: 44, height: 6, borderRadius: 3, overflow: "hidden", gap: 1, flexShrink: 0 }}>
            {counts.map(([look, n]) => (
              <View key={look} style={{ flexGrow: n, flexShrink: 1, backgroundColor: lookColor(theme, look, "solid", values.customColors) }} />
            ))}
          </View>
        ) : null}
        <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: metrics.lineHeight, flexShrink: 1, minWidth: 0 }}>
          {parts.map((part, index) => (
            <Text key={part.look}>
              {index > 0 ? t("ui.metaSeparator") : ""}
              <Text style={{ color: lookColor(theme, part.look, "text", values.customColors), fontWeight: "600" }}>{part.text}</Text>
            </Text>
          ))}
        </Text>
        <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 2 }} />
        {files > 0 ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
            {!compact ? <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: metrics.lineHeight }}>{t("fold.files", { count: files })}</Text> : null}
            {added > 0 ? <Text style={[numberStyle, { color: okText }]}>+{added}</Text> : null}
            {removed > 0 ? <Text style={[numberStyle, { color: failText }]}>−{removed}</Text> : null}
            <DiffBlocks theme={theme} added={added} removed={removed} addedColor={okFill} removedColor={failFill} />
          </View>
        ) : null}
        {failed > 0 ? <Pill color={failText} soft={failSoft} text={t("ui.failed2", { count: failed })} /> : null}
        {duration ? <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: metrics.lineHeight, fontVariant: ["tabular-nums"], flexShrink: 0 }}>{duration}</Text> : null}
        <PreviewStatusMark theme={theme} status={status} size={14} loader={values.loader} customColors={values.customColors} Mark={Mark} />
        <Icon name={expanded ? "ChevronDown" : "ChevronRight"} size={12} color={theme.colors.foregroundMuted} />
      </View>
      {tokens ? <TokensReplica theme={theme} indent={indent} /> : null}
    </View>
  );
}

/** Completed thinking row: collapsed to 1 line in Collapse tool calls, expanded step timeline in Full. */
function ReasoningReplica({ theme, palette, styles, values, metrics, compact }: { theme: PluginTheme; palette: ActivityPalette; styles: ActivityStyles; values: PreviewValues; metrics: DensityMetrics; compact: boolean }) {
  const expanded = values.chatDisplay === "full";
  const opacity = values.strength === "full" || expanded ? null : STRENGTH_OPACITY[values.strength];
  const steps = reasoningSample();
  const limit = values.tailLines;
  const shown = limit === null ? steps : steps.slice(0, limit);
  const tag = limit === null ? t("settings.previewFull") : `${t("settings.previewWindow")} ${limit}`;
  const meta = formatReasoningMeta(steps.length, 78);
  return card(
    <>
      <View style={[styles.headerButton, { paddingLeft: compact ? 6 : 8 }]}>
        <Tile theme={theme} look="think" size={metrics.tile} customColors={values.customColors} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap, flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", lineHeight: metrics.lineHeight, flexShrink: 1, minWidth: 0 }}>
            {t("ui.thoughtFor", { time: formatDuration(6600) })}
          </Text>
          <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: metrics.lineHeight, flexShrink: 30, minWidth: 0 }}>
            {meta}
          </Text>
        </View>
        {expanded ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, flexShrink: 0 }}>{tag}</Text> : null}
        <Icon name={expanded ? "ChevronDown" : "ChevronRight"} size={12} color={theme.colors.foregroundMuted} />
      </View>
      {expanded ? (
        <View style={styles.details}>
          <View style={styles.stepList}>
            {shown.map((step, index) => (
              <ReasoningStep
                key={`preview-step-${index}`}
                index={index}
                text={step}
                active={false}
                last={index === shown.length - 1}
                theme={theme}
                palette={palette}
                styles={styles}
              />
            ))}
          </View>
        </View>
      ) : null}
    </>,
    opacity,
    styles,
  );
}

/** Mirrors real ColorfulToolCall + VividHeader (tile, label, file/command summary, diff pills, status mark, chevron). */
function ToolReplica({ theme, styles, values, metrics, compact, Mark, look, label, command, commandNode, fileDisplay, stats, timing, state, statusText, expanded, expandable = true, diff, errorLine, expandedBody, chip }: {
  theme: PluginTheme;
  styles: ActivityStyles;
  values: Pick<PreviewValues, "strength" | "customColors" | "loader">;
  metrics: DensityMetrics;
  compact: boolean;
  Mark?: SettingsActions["LoaderMark"];
  look: LookKey;
  label: string;
  command?: string;
  commandNode?: ReactNode;
  fileDisplay?: { dir?: string; base: string };
  stats?: { additions: number; deletions: number };
  timing?: string | null;
  state: "completed" | "failed" | "running";
  statusText?: string;
  expanded?: boolean;
  expandable?: boolean;
  diff?: ReactNode;
  errorLine?: ReactNode;
  expandedBody?: ReactNode;
  chip?: ReactNode;
}) {
  const running = state === "running";
  const open = expanded === true;
  const opacity = running ? null : idleOpacity(values, { expanded: open });
  const failText = statusColor(theme, "failed", "text", values.customColors);
  const failSoft = statusColor(theme, "failed", "soft", values.customColors);
  const runSolid = statusColor(theme, "running", "solid", values.customColors);
  const dark = isDarkTheme(theme);

  const header = (
    <View style={[styles.headerButton, { paddingLeft: compact ? 6 : 8 }]}>
      <Tile theme={theme} look={look} size={metrics.tile} customColors={values.customColors} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: metrics.gap, flexGrow: 1, flexShrink: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600", lineHeight: metrics.lineHeight, flexShrink: 1, minWidth: 0 }}>
          {label}
        </Text>
        {commandNode ? (
          <Text numberOfLines={1} style={styles.summary}>{commandNode}</Text>
        ) : fileDisplay ? (
          <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1000, minWidth: 0 }}>
            {fileDisplay.dir ? <Text numberOfLines={1} style={styles.fileDir}>{fileDisplay.dir}/</Text> : null}
            <Text numberOfLines={1} style={styles.fileName}>{fileDisplay.base}</Text>
          </View>
        ) : command ? (
          <Text numberOfLines={1} style={styles.summary}>{command}</Text>
        ) : null}
      </View>
      {stats ? <DiffPills theme={theme} additions={stats.additions} deletions={stats.deletions} customColors={values.customColors} /> : null}
      {state === "failed" ? <Pill color={failText} soft={failSoft} text={statusText ?? t("ui.failed")} /> : null}
      {chip}
      {timing ? <Text numberOfLines={1} style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: metrics.lineHeight, fontVariant: ["tabular-nums"], flexShrink: 0 }}>{timing}</Text> : null}
      <PreviewStatusMark theme={theme} status={state} size={state === "completed" ? 14 : 16} loader={values.loader} customColors={values.customColors} Mark={Mark} />
      <Icon name={expandable ? (open ? "ChevronDown" : "ChevronRight") : "ChevronRight"} size={12} color={expandable ? theme.colors.foregroundMuted : "transparent"} />
    </View>
  );

  return card(
    <>
      {running ? (
        <View style={{ borderRadius: 8, overflow: "hidden", backgroundColor: withAlpha(runSolid, dark ? 0.1 : 0.06) }}>
          <View style={{ position: "absolute", left: 0, top: 4, bottom: 4, width: 3, borderRadius: 2, backgroundColor: runSolid }} />
          {header}
        </View>
      ) : header}
      {open && errorLine ? <View style={[styles.details, styles.detailsContent]}>{errorLine}</View> : null}
      {open && diff ? <View style={[styles.details, styles.detailsContent]}>{diff}</View> : null}
      {open && expandedBody ? <View style={[styles.details, styles.detailsContent]}>{expandedBody}</View> : null}
    </>,
    opacity,
    styles,
  );
}

function PanelLabel({ theme, children }: { theme: PluginTheme; children: string }) {
  return <Text style={{ color: theme.colors.foregroundMuted, fontSize: 10, letterSpacing: 0.5 }}>{children.toUpperCase()}</Text>;
}

/** 0.11.0:「跟随最新输出」状态行的域清单（预览跟随徽标与设置矩阵共用同一判定）。 */
export function followStatusDomains(values: { followOutput?: Record<string, boolean> }): Array<{ area: string; label: string; on: boolean }> {
  return [
    { area: "shell", label: t("settings.followShell"), on: values.followOutput?.shell ?? true },
    { area: "logs", label: t("settings.followLogs"), on: values.followOutput?.logs ?? true },
    { area: "todo", label: t("settings.followTodo"), on: values.followOutput?.todo ?? true },
    { area: "browser", label: t("settings.followBrowser"), on: values.followOutput?.browser ?? true },
  ];
}

export function PreviewPanel({ theme, paletteFor, actions, compact, native }: PreviewPanelProps) {
  const settings = useSettings(activitySettings);
  const type = useTypography();
  const ready = settings.status === "ready";
  const values = ready ? settings.values : null;
  const metrics = densityMetrics(values?.density ?? "compact", compact, native ?? false);
  if (!ready || !values) {
    return (
      <View style={{ gap: 6 }}>
        <PanelLabel theme={theme}>{t("settings.preview")}</PanelLabel>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{t("settings.readingSettings")}</Text>
      </View>
    );
  }
  const customColors = values.customColors ?? {};
  const palette = paletteFor(theme, "vivid", customColors);
  const styles = buildActivityStyles(theme, palette, metrics, type);
  styles.card = { ...styles.card, marginTop: 6, marginBottom: 6 };
  const previewValues: PreviewValues = {
    strength: values.strength,
    chatDisplay: values.chatDisplay,
    tailFollow: values.thoughtTailFollow,
    tailLines: values.thoughtTailLines,
    autoExpandErrors: values.autoExpandErrors,
    loader: values.loader,
    customColors,
  };
  const isCollapseTurns = values.chatDisplay === "collapse_turns";
  const actionsOpen = values.chatDisplay === "full";
  const failedOpen = actionsOpen || (values.autoExpandErrors && values.chatDisplay === "collapse_tool_calls");
  const runningOpen = actionsOpen || values.thoughtTailFollow;
  const showCollapsedTurnError = isCollapseTurns && values.autoExpandErrors;
  const showLiveRunningRow = !isCollapseTurns || values.thoughtTailFollow;
  const failedColored = values.commandColors === "always" || failedOpen;
  const collapsedColored = values.commandColors === "always";
  const runningColored = values.commandColors === "always" || runningOpen;
  const wrapCode = values.wrapLines?.code ?? false;
  const wrapOutput = values.wrapLines?.output ?? false;
  const followShell = values.followOutput?.shell ?? true;
  const longCode = "export function renderApp(root: HTMLElement) { mount(<Application theme={theme} routes={routes} store={store} middlewares={[logger, router]} />, root); } // app bootstrap entry point";
  const longOutput = "error: command failed after 3 retries — ELIFECYCLE Command failed with exit code 1 in ./packages/vividly (webpack compile step overflow) at runCommand (node:internal/cli/run.ts:214:5)";
  const longSnapshot = "page snapshot: heading vividly · button new workspace · button settings · textbox window size · button reload · link pull request 1 · 86 more nodes...";
  const liveLimit = values.thoughtTailLines;
  const liveOutputLines = liveLimit === null
    ? SAMPLE_LIVE_OUTPUT
    : values.thoughtTailFollow
      ? SAMPLE_LIVE_OUTPUT.slice(Math.max(0, SAMPLE_LIVE_OUTPUT.length - liveLimit))
      : SAMPLE_LIVE_OUTPUT.slice(0, liveLimit);
  const liveWindowTag = liveLimit === null ? t("settings.previewFull") : `${t("settings.previewWindow")} ${liveLimit}`;
  const monoMuted = typesetStyle<TextStyle>({ color: theme.colors.foregroundMuted, fontFamily: "monospace", fontSize: 11, lineHeight: 16 }, type);
  const longLine = (text: string, wrap: boolean, extra?: TextStyle) => wrap ? (
    <Text selectable style={[monoMuted, { flexShrink: 1 }, extra]}>{text}</Text>
  ) : (
    <ScrollView horizontal nestedScrollEnabled style={styles.codeScroll}>
      <Text selectable style={[monoMuted, extra]}>{text}</Text>
    </ScrollView>
  );
  const shellCommandNode = failedColored ? shellSegments(SAMPLE_COMMAND, theme) : null;
  const collapsedErrorCommandNode = collapsedColored ? shellSegments(SAMPLE_COMMAND, theme) : null;
  const heredocCommandNode = collapsedColored ? shellSegments(SAMPLE_HEREDOC_COMMAND, theme) : null;
  const runningShellNode = runningColored ? shellSegments(SAMPLE_COMMAND, theme) : null;
  const failText = statusColor(theme, "failed", "text", customColors);
  const failSoft = statusColor(theme, "failed", "soft", customColors);
  const runText = statusColor(theme, "running", "text", customColors);
  const runSoft = statusColor(theme, "running", "soft", customColors);
  const indent = (compact ? 6 : 8) + metrics.tile + metrics.gap;
  const toolValues = { strength: values.strength, customColors, loader: values.loader };
  const diffDetail = { type: "edit", filePath: "/demo/src/app.ts", oldString: `const a = ${"lorem-ipsum-dolor.".repeat(16)}\nconst b = 1;`, newString: "const a = 1;\nconst b = 2;" } as const;
  const finishedCounts: ReadonlyArray<readonly [LookKey, number]> = [
    ["shell", 2],
    ["read", 1],
    ["edit", 1],
    ["think", 1],
    ["search", 1],
    ["browser", 1],
  ];
  const failedCommandDetail = (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
          <Icon name="SquareTerminal" size={12} color={theme.colors.foregroundMuted} />
          <Text style={styles.detailLabel}>{t("ui.command")}</Text>
        </View>
        <Pill color={failText} soft={failSoft} text={t("ui.exitCode", { code: 1 })} />
      </View>
      {longLine(`$ ${SAMPLE_COMMAND}`, wrapOutput, { color: theme.colors.foreground })}
      <Text style={styles.detailLabel}>{t("ui.output")}</Text>
      {longLine(longOutput, wrapOutput, { color: failText })}
    </View>
  );
  const runningCommandRow = (
    <ToolReplica
      theme={theme}
      styles={styles}
      values={toolValues}
      metrics={metrics}
      compact={compact}
      Mark={actions.LoaderMark}
      look="shell"
      label={t("modelLook.shell")}
      command={SAMPLE_COMMAND}
      commandNode={runningShellNode}
      state="running"
      expanded={runningOpen}
      expandedBody={longLine(liveOutputLines.join("\n"), wrapOutput)}
      chip={
        <>
          {runningOpen ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, flexShrink: 0 }}>{liveWindowTag}</Text> : null}
          {followShell ? <Pill color={runText} soft={runSoft} text={t("settings.previewFollow")} /> : null}
        </>
      }
    />
  );

  return (
    <View>
      {values.pinPrompt ? (
        <View style={[styles.section, { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: theme.colors.surface1, marginBottom: metrics.marginTop + 4 }]}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, fontWeight: "600" }}>{t("settings.previewPinned")}</Text>
          <Text numberOfLines={PIN_COLLAPSED_LINES} style={{ color: theme.colors.foreground, fontSize: 12, lineHeight: 17, marginTop: 2 }}>{SAMPLE_QUESTION()}</Text>
        </View>
      ) : null}

      {isCollapseTurns ? (
        <>
          {/* Collapse turns: finished turns compact into single summary bars; only errors surface collapsed below when Auto-expand errors is on. */}
          <FoldReplica
            theme={theme}
            metrics={metrics}
            compact={compact}
            values={previewValues}
            Mark={actions.LoaderMark}
            mode="done"
            steps={5}
            hidden={5}
            counts={[["edit", 2], ["read", 2], ["think", 1]]}
            files={2}
            added={19}
            removed={6}
            durationMs={16_000}
            expanded={false}
          />
          <FoldReplica
            theme={theme}
            metrics={metrics}
            compact={compact}
            values={previewValues}
            Mark={actions.LoaderMark}
            mode="done"
            steps={7}
            hidden={7}
            counts={finishedCounts}
            files={1}
            added={2}
            removed={1}
            failed={1}
            durationMs={38_000}
            expanded={false}
            showingErrors={showCollapsedTurnError}
            tokens
          />
          {showCollapsedTurnError ? (
            <ToolReplica
              theme={theme}
              styles={styles}
              values={toolValues}
              metrics={metrics}
              compact={compact}
              Mark={actions.LoaderMark}
              look="shell"
              label={t("modelLook.shell")}
              command={SAMPLE_COMMAND}
              commandNode={collapsedErrorCommandNode}
              state="failed"
              statusText={t("ui.exitCode", { code: 1 })}
              timing={formatDuration(3100)}
              expanded={false}
            />
          ) : null}
          {/* Live running turn: either one compacted bar, or earlier bar + expanded latest running command when Expand latest is on. */}
          <FoldReplica
            theme={theme}
            metrics={metrics}
            compact={compact}
            values={previewValues}
            Mark={actions.LoaderMark}
            mode="earlier"
            steps={3}
            hidden={showLiveRunningRow ? 2 : 3}
            counts={showLiveRunningRow ? [["read", 1], ["think", 1]] : [["read", 1], ["think", 1], ["shell", 1]]}
            expanded={false}
          />
          {showLiveRunningRow ? runningCommandRow : null}
        </>
      ) : (
        <>
          {/* Collapse tool calls / Full: expanded summary header followed by every action (collapsed to 1 line vs expanded). */}
          <FoldReplica
            theme={theme}
            metrics={metrics}
            compact={compact}
            values={previewValues}
            Mark={actions.LoaderMark}
            mode="done"
            steps={7}
            hidden={7}
            counts={finishedCounts}
            files={1}
            added={2}
            removed={1}
            failed={1}
            durationMs={38_000}
            expanded
            tokens
          />
          <ReasoningReplica theme={theme} palette={palette} styles={styles} values={previewValues} metrics={metrics} compact={compact} />
          <ToolReplica theme={theme} styles={styles} values={toolValues} metrics={metrics} compact={compact} Mark={actions.LoaderMark} look="read" label={t("modelLabel.read")} fileDisplay={{ dir: "…/demo/src", base: "app.ts" }} timing={formatDuration(1000)} state="completed" expanded={actionsOpen} expandedBody={longLine(longCode, wrapCode)} />
          <ToolReplica theme={theme} styles={styles} values={toolValues} metrics={metrics} compact={compact} Mark={actions.LoaderMark} look="edit" label={t("modelLabel.edit")} fileDisplay={{ dir: "…/demo/src", base: "app.ts" }} stats={{ additions: 2, deletions: 1 }} state="completed" expanded={actionsOpen} diff={<DiffBlock detail={diffDetail} palette={palette} styles={styles} />} />
          <ToolReplica theme={theme} styles={styles} values={toolValues} metrics={metrics} compact={compact} Mark={actions.LoaderMark} look="search" label={t("modelLabel.search")} command="vivid preview coverage" state="completed" expandable={false} />
          <ToolReplica theme={theme} styles={styles} values={toolValues} metrics={metrics} compact={compact} Mark={actions.LoaderMark} look="browser" label={t("modelPaseo.navigateBrowser")} command="https://app.paseo.sh/workspace" state="completed" expanded={actionsOpen} expandedBody={longLine(longSnapshot, wrapCode)} />
          <ToolReplica
            theme={theme}
            styles={styles}
            values={toolValues}
            metrics={metrics}
            compact={compact}
            Mark={actions.LoaderMark}
            look="shell"
            label={t("modelLook.shell")}
            command={SAMPLE_COMMAND}
            commandNode={shellCommandNode}
            state="failed"
            statusText={t("ui.exitCode", { code: 1 })}
            timing={formatDuration(3100)}
            expanded={failedOpen}
            errorLine={failedCommandDetail}
          />
          <ToolReplica theme={theme} styles={styles} values={toolValues} metrics={metrics} compact={compact} Mark={actions.LoaderMark} look="shell" label={t("modelLook.shell")} command={SAMPLE_HEREDOC_COMMAND} commandNode={heredocCommandNode} state="completed" />
          <FoldReplica
            theme={theme}
            metrics={metrics}
            compact={compact}
            values={previewValues}
            Mark={actions.LoaderMark}
            mode="earlier"
            steps={2}
            hidden={2}
            counts={[["think", 1], ["shell", 1]]}
            expanded
          />
          {runningCommandRow}
        </>
      )}

      {(() => {
        const active = followStatusDomains(values).filter((domain) => domain.on);
        if (active.length === 0) return null;
        return (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, paddingLeft: indent, paddingRight: 6, paddingTop: 6 }}>
            <Text style={{ color: runText, fontSize: 11, fontWeight: "700" }}>{t("settings.previewFollow")}:</Text>
            {active.map((domain) => (
              <Pill key={domain.area} color={runText} soft={runSoft} text={domain.label} />
            ))}
          </View>
        );
      })()}
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center", paddingLeft: indent, paddingTop: 6 }}>
        {CATEGORY_COLOR_KEYS.map((category) => <Dot key={category} color={lookColor(theme, category, "solid", customColors)} size={12} />)}
      </View>
    </View>
  );
}
