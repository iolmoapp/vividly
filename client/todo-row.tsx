import { useI18n } from "./i18n-client";
import { t } from "../shared/text";
import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useMemo, useState } from "react";
import { Pressable, Text, View, type TextStyle, type ViewStyle } from "react-native";
import type { TodoItemData } from "../shared/timeline";
import { STRENGTH_OPACITY } from "../shared/settings";
import { usePalette, useStrength } from "./activity";
import { densityMetrics, useDensity, useFoldRow } from "./density";
import { aria, isDarkTheme, withAlpha } from "./kit";
import { useCustomColors } from "./settings-hooks";
import { lookColor, statusColor } from "./vivid";
import { cuiTextEscape, pmonoViewEscape } from "./web";

/**
 * Lightweight fallback renderer used only when a `todo` snapshot is the very first row (anchor) of an expanded fold
 * segment—Paseo's transformer contract only allows returning plugin items alongside the FoldRow summary. Non-anchor
 * todo rows return `undefined` when expanded so Paseo renders its native diffed task events directly.
 */
export function TodoRow({ agentId, item, theme, layout, timestamp }: PluginTimelineItemProps<TodoItemData>) {
  useI18n();
  const data = item.data;
  useFoldRow(agentId, data.fold, "completed", timestamp);
  const palette = usePalette(theme);
  const customColors = useCustomColors();
  const metrics = densityMetrics(useDensity(), layout.compact, layout.platform !== "web");
  const strength = useStrength();
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const total = data.items.length;
  const done = data.items.filter((entry) => entry.completed || entry.status === "completed").length;
  const active = data.items.find((entry) => entry.status === "in_progress");
  const summaryText = active
    ? `${active.activeForm || active.text} (${done}/${total})`
    : total > 0
      ? t("childSummary.completed", { done, total })
      : "";
  const iconColor = palette.mode === "soft"
    ? theme.colors.foregroundMuted
    : palette.mode === "theme"
      ? theme.colors.accent
      : lookColor(theme, "plan", "solid", customColors);
  const titleColor = palette.mode === "soft"
    ? theme.colors.foreground
    : palette.mode === "theme"
      ? theme.colors.accent
      : lookColor(theme, "plan", "text", customColors);
  const quiet = strength !== "full" && !expanded && !hovered;

  const styles = useMemo(() => ({
    card: { marginHorizontal: 0, marginTop: metrics.marginTop, marginBottom: metrics.marginBottom } satisfies ViewStyle,
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: metrics.gap,
      minHeight: metrics.rowMinHeight,
      paddingVertical: metrics.rowPaddingVertical,
      paddingLeft: layout.compact ? 6 : 8,
      paddingRight: 6,
      minWidth: 0,
      borderRadius: 8,
    } satisfies ViewStyle,
    tile: {
      width: metrics.tile,
      height: metrics.tile,
      borderRadius: 6,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: withAlpha(iconColor.startsWith("#") ? iconColor : "#888888", isDarkTheme(theme) ? 0.2 : 0.13),
    } satisfies ViewStyle,
    title: { color: titleColor, fontSize: 13, fontWeight: "700", lineHeight: metrics.lineHeight, flexShrink: 0 } satisfies TextStyle,
    summary: { color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: metrics.lineHeight, flexShrink: 1, minWidth: 0 } satisfies TextStyle,
    list: {
      paddingLeft: (layout.compact ? 6 : 8) + metrics.tile + metrics.gap,
      paddingRight: 8,
      paddingTop: 4,
      paddingBottom: 4,
      gap: 4,
    } satisfies ViewStyle,
    entry: { flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 } satisfies ViewStyle,
    entryText: { color: theme.colors.foreground, fontSize: 12, lineHeight: 16, flexShrink: 1, minWidth: 0 } satisfies TextStyle,
    entryDone: { color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 16, textDecorationLine: "line-through", flexShrink: 1, minWidth: 0 } satisfies TextStyle,
  }), [iconColor, layout.compact, metrics, theme, titleColor]);

  return (
    <View {...pmonoViewEscape} style={[styles.card, quiet ? { opacity: STRENGTH_OPACITY[strength] } : null]}>
      <Pressable
        accessibilityRole="button"
        {...aria({ expanded })}
        disabled={total === 0}
        onPress={() => setExpanded((value) => !value)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        style={styles.row}
      >
        <View style={styles.tile}>
          <Icon name="ListChecks" size={Math.round(metrics.tile * 0.62)} color={iconColor} />
        </View>
        <Text {...cuiTextEscape} numberOfLines={1} style={styles.title}>{t("modelLabel.tasks")}</Text>
        {summaryText ? <Text {...cuiTextEscape} numberOfLines={1} style={styles.summary}>{summaryText}</Text> : null}
        <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 2 }} />
        {total > 0 ? <Icon name={expanded ? "ChevronDown" : "ChevronRight"} size={12} color={theme.colors.foregroundMuted} /> : null}
      </Pressable>
      {expanded && total > 0 ? (
        <View style={styles.list}>
          {data.items.map((entry, index) => {
            const isDone = entry.completed || entry.status === "completed";
            const isActive = !isDone && entry.status === "in_progress";
            const markColor = isDone
              ? statusColor(theme, "completed", "solid", customColors)
              : isActive
                ? statusColor(theme, "running", "solid", customColors)
                : theme.colors.foregroundMuted;
            return (
              <View key={`${index}-${entry.text}`} style={styles.entry}>
                <Icon name={isDone ? "CircleCheck" : isActive ? "LoaderCircle" : "Circle"} size={12} color={markColor} />
                <Text {...cuiTextEscape} numberOfLines={2} style={isDone ? styles.entryDone : styles.entryText}>
                  {entry.text}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
