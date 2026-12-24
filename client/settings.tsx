import { LanguageSettings } from "./language-settings";
import { t } from "../shared/text";
import { PreviewPanel } from "./settings-preview-rows";
import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import {
  useSettings,
  type PluginSurfaceProps,
  type SettingsState,
} from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/react-native";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import {
  CATEGORY_COLOR_KEYS,
  customHexFor,
  defaultVividHex,
  normalizeHex,
  STATUS_COLOR_KEYS,
  type CustomColorKey,
  type CustomColors,
} from "../shared/colors";
import {
  activitySettings,
  chatDisplaySchema,
  commandColorsSchema,
  densitySchema,
  LOADER_KINDS,
  loaderSchema,
  MAX_WINDOW_LINES,
  MIN_WINDOW_LINES,
  strengthSchema,
  type ChatDisplay,
  type Density,
  type LoaderKind,
  type PaletteMode,
  type Strength,
} from "../shared/settings";
import type { ActivityPalette } from "../shared/presentation";
import { looks } from "../shared/vivid-model";
import { aria, isDarkTheme, toneColor } from "./kit";
import { cmonoTextEscape } from "./web";
import { LoaderPreview, loaderLabels } from "./loader-preview";
import { LINE_SPACINGS, monoFontStack, TEXT_SIZES, type LineSpacing, type TextSize } from "../shared/typography";
import { typesetStyle, useTypography } from "./typography";

export interface SettingsActions {
  onFoldSettings(value: {
    enabled?: boolean;
    chatDisplay?: ChatDisplay;
    showLatestLive?: boolean;
    autoExpandErrors?: boolean;
    foldTodos?: boolean;
    foldAcrossReplies?: boolean;
  }): void;
  /** 0.8.0: the resident's running mark (client/vivid.tsx LoaderMark), so the previews use the fx chunk it loads. */
  LoaderMark?: ComponentType<{ kind: LoaderKind; size: number; color: string }>;
}

type ReadySettings = Extract<SettingsState<typeof activitySettings.schema>, { status: "ready" }>;

const chatDisplayOptions = [
  { value: "full", get label() { return t("settings.chatDisplayFull"); } },
  { value: "collapse_tool_calls", get label() { return t("settings.chatDisplayCollapseToolCalls"); } },
  { value: "collapse_turns", get label() { return t("settings.chatDisplayCollapseTurns"); } },
];

const chatDisplayDescriptions: Record<ChatDisplay, string> = {
  get full() { return t("settings.chatDisplayFullHint"); },
  get collapse_tool_calls() { return t("settings.chatDisplayCollapseToolCallsHint"); },
  get collapse_turns() { return t("settings.chatDisplayCollapseTurnsHint"); },
};

const densityOptions = [
  { value: "compact", get label() { return t("settings.compact"); } },
  { value: "standard", get label() { return t("settings.standard"); } },
];

const densityDescriptions: Record<Density, string> = {
  get compact() { return t("settings.shorterRowsWith4Px"); },
  get standard() { return t("settings.theSameRowHeightAnd"); },
};

/** 档位标签用百分比，各语言通用；说明走文案。 */
const strengthOptions = [
  { value: "dim", label: "30%" },
  { value: "faded", label: "45%" },
  { value: "soft", label: "65%" },
  { value: "full", label: "100%" },
];

const strengthDescriptions: Record<Strength, string> = {
  get dim() { return t("settings.strengthDim"); },
  get faded() { return t("settings.strengthFaded"); },
  get soft() { return t("settings.strengthSoft"); },
  get full() { return t("settings.strengthFull"); },
};

function colorLabel(key: CustomColorKey): string {
  switch (key) {
    case "runningAnimation":
      return t("settings.colorRunningAnimation");
    case "running":
      return t("modelRowStatus.running");
    case "waiting":
      return t("settings.colorWaiting");
    case "completed":
      return t("modelRowStatus.completed");
    case "failed":
      return t("modelRowStatus.failed");
    case "canceled":
      return t("modelRowStatus.canceled");
    default:
      return looks[key].label;
  }
}

/** Top-level Chat Display controls: display mode, live-latest toggle, window size, error auto-expand, prompt pin, turn time. */
function ChatDisplayControls({ settings, actions }: { settings: ReadySettings; actions: SettingsActions }) {
  const chatDisplay = settings.values.chatDisplay;
  const showLatestLive = settings.values.thoughtTailFollow;
  const autoExpandErrors = settings.values.autoExpandErrors;
  const foldTodos = settings.values.foldTodos;
  const foldAcrossReplies = settings.values.foldAcrossReplies;
  const savedLines = settings.values.thoughtTailLines;
  const savedStr = savedLines === null ? "" : String(savedLines);
  const [draft, setDraft] = useState(savedStr);
  const [shown, setShown] = useState(savedStr);

  if (shown !== savedStr) {
    setShown(savedStr);
    setDraft(savedStr);
  }

  const trimmed = draft.trim();
  const isEmpty = trimmed === "";
  const parsedNumber = /^\d+$/.test(trimmed) ? Number.parseInt(trimmed, 10) : null;
  const valid = isEmpty || (parsedNumber !== null && parsedNumber >= MIN_WINDOW_LINES && parsedNumber <= MAX_WINDOW_LINES);
  const nextValue: number | null = isEmpty ? null : parsedNumber;

  useEffect(() => {
    if (!valid || nextValue === savedLines || settings.saving) return;
    const timer = setTimeout(() => {
      void settings.save({ ...settings.values, thoughtTailLines: nextValue }, settings.revision);
    }, 500);
    return () => clearTimeout(timer);
  }, [draft, nextValue, savedLines, settings, valid]);

  const changeChatDisplay = (value: string) => {
    const parsed = chatDisplaySchema.safeParse(value);
    if (!parsed.success || parsed.data === chatDisplay) return;
    const next = parsed.data;
    void settings.save({ ...settings.values, chatDisplay: next }, settings.revision).then((saved) => {
      if (saved) actions.onFoldSettings({ chatDisplay: next });
    });
  };
  const changeShowLatest = (value: boolean) => {
    if (value === showLatestLive) return;
    void settings.save({ ...settings.values, thoughtTailFollow: value }, settings.revision).then((saved) => {
      if (saved) actions.onFoldSettings({ showLatestLive: value });
    });
  };
  const changeAutoExpandErrors = (value: boolean) => {
    if (value === autoExpandErrors) return;
    void settings.save({ ...settings.values, autoExpandErrors: value }, settings.revision).then((saved) => {
      if (saved) actions.onFoldSettings({ autoExpandErrors: value });
    });
  };
  const changeFoldTodos = (value: boolean) => {
    if (value === foldTodos) return;
    void settings.save({ ...settings.values, foldTodos: value }, settings.revision).then((saved) => {
      if (saved) actions.onFoldSettings({ foldTodos: value });
    });
  };
  const changeFoldAcrossReplies = (value: boolean) => {
    if (value === foldAcrossReplies) return;
    void settings.save({ ...settings.values, foldAcrossReplies: value }, settings.revision).then((saved) => {
      if (saved) actions.onFoldSettings({ foldAcrossReplies: value });
    });
  };
  const changePin = (value: boolean) => {
    if (value === settings.values.pinPrompt) return;
    void settings.save({ ...settings.values, pinPrompt: value }, settings.revision);
  };

  return (
    <SettingsSection title={t("settings.chatDisplaySection")}>
      <SettingsCard>
        <SettingsSelect
          label={t("settings.chatDisplay")}
          hint={chatDisplayDescriptions[chatDisplay]}
          value={chatDisplay}
          options={chatDisplayOptions}
          disabled={settings.saving}
          onValueChange={changeChatDisplay}
        />
        <SettingsSwitch
          label={t("settings.tailFollow")}
          hint={t("settings.tailFollowHint")}
          value={showLatestLive}
          disabled={settings.saving}
          onValueChange={changeShowLatest}
        />
        <SettingsInput
          key={`win-${savedStr}`}
          label={t("settings.tailLines")}
          hint={t("settings.tailLinesHint")}
          error={valid ? null : t("settings.tailLinesInvalid")}
          initialValue={savedStr}
          placeholder={t("settings.tailLinesPlaceholder")}
          disabled={settings.saving}
          onChangeText={setDraft}
        />
        <SettingsSwitch
          label={t("settings.autoExpandErrors")}
          hint={t("settings.autoExpandErrorsHint")}
          value={autoExpandErrors}
          disabled={settings.saving}
          onValueChange={changeAutoExpandErrors}
        />
        <SettingsSwitch
          label={t("settings.foldTodos")}
          hint={t("settings.foldTodosHint")}
          value={foldTodos}
          disabled={settings.saving}
          onValueChange={changeFoldTodos}
        />
        <SettingsSwitch
          label={t("settings.foldAcrossReplies")}
          hint={t("settings.foldAcrossRepliesHint")}
          value={foldAcrossReplies}
          disabled={settings.saving}
          onValueChange={changeFoldAcrossReplies}
        />
        <SettingsSwitch
          label={t("settings.pinThisTurnSPrompt")}
          hint={t("settings.pinHint")}
          value={settings.values.pinPrompt}
          disabled={settings.saving}
          onValueChange={changePin}
        />
      </SettingsCard>
    </SettingsSection>
  );
}

/** Visual presentation: row density, finished-row fading, command coloring, running animation. */
function AppearanceControls({ settings, theme, actions }: { settings: ReadySettings; theme: PluginSurfaceProps["theme"]; actions: SettingsActions }) {
  const errorStyle = useMemo(
    () => ({ color: toneColor(theme, "danger"), fontSize: 13, lineHeight: 18 }),
    [theme],
  );
  const changeDensity = (value: string) => {
    const parsed = densitySchema.safeParse(value);
    if (!parsed.success || parsed.data === settings.values.density) return;
    void settings.save({ ...settings.values, density: parsed.data }, settings.revision);
  };
  const changeStrength = (value: string) => {
    const parsed = strengthSchema.safeParse(value);
    if (!parsed.success || parsed.data === settings.values.strength) return;
    void settings.save({ ...settings.values, strength: parsed.data }, settings.revision);
  };
  const changeCommandColors = (value: string) => {
    const parsed = commandColorsSchema.safeParse(value);
    if (!parsed.success || parsed.data === settings.values.commandColors) return;
    void settings.save({ ...settings.values, commandColors: parsed.data }, settings.revision);
  };
  const loader = settings.values.loader;
  const changeLoader = (value: string) => {
    const parsed = loaderSchema.safeParse(value);
    if (!parsed.success || parsed.data === loader) return;
    void settings.save({ ...settings.values, loader: parsed.data }, settings.revision);
  };
  return (
    <SettingsSection title={t("settings.appearanceSection")}>
      <SettingsCard>
        <SettingsSelect
          label={t("settings.rowDensity")}
          hint={densityDescriptions[settings.values.density]}
          value={settings.values.density}
          options={densityOptions}
          disabled={settings.saving}
          onValueChange={changeDensity}
        />
        <SettingsSelect
          label={t("settings.strength")}
          hint={strengthDescriptions[settings.values.strength]}
          value={settings.values.strength}
          options={strengthOptions}
          disabled={settings.saving}
          onValueChange={changeStrength}
        />
        <SettingsSelect
          label={t("settings.commandColors")}
          hint={t("settings.commandColorsHint")}
          value={settings.values.commandColors}
          options={[
            { value: "expanded", get label() { return t("settings.whenOpen"); } },
            { value: "always", get label() { return t("settings.alwaysColored"); } },
          ]}
          disabled={settings.saving}
          onValueChange={changeCommandColors}
        />
        <SettingsSelect
          label={t("settings.runningAnimation")}
          hint={t("settings.loaderHint")}
          value={loader}
          options={LOADER_KINDS.map((kind) => ({ value: kind, label: loaderLabels[kind] }))}
          disabled={settings.saving}
          onValueChange={changeLoader}
        />
        <LoaderPreview
          theme={theme}
          value={loader}
          disabled={settings.saving}
          onChange={changeLoader}
          Mark={actions.LoaderMark}
          customColors={settings.values.customColors}
        />
      </SettingsCard>
      {settings.saveError ? <Text accessibilityRole="alert" style={errorStyle}>{settings.saveError}</Text> : null}
    </SettingsSection>
  );
}

/** One hex color row with a live swatch and a compact #RRGGBB text input. */
function HexColorRow({
  colorKey,
  theme,
  dark,
  savedHex,
  disabled,
  onSave,
}: {
  colorKey: CustomColorKey;
  theme: PluginSurfaceProps["theme"];
  dark: boolean;
  savedHex: string | undefined;
  disabled: boolean;
  onSave: (key: CustomColorKey, hex: string | undefined) => void;
}) {
  const defaultHex = defaultVividHex(colorKey, dark);
  const effectiveSaved = savedHex ?? defaultHex;
  const [draft, setDraft] = useState(effectiveSaved);
  const [shown, setShown] = useState(effectiveSaved);

  if (shown !== effectiveSaved) {
    setShown(effectiveSaved);
    setDraft(effectiveSaved);
  }

  const trimmed = draft.trim();
  const normalized = trimmed === "" ? null : normalizeHex(trimmed);
  const invalid = trimmed !== "" && normalized === null;
  const swatchColor = normalized ?? defaultHex;
  const targetSaved: string | undefined = trimmed === "" ? undefined : (normalized === defaultHex && savedHex === undefined ? undefined : normalized ?? savedHex);

  useEffect(() => {
    if (invalid || disabled || targetSaved === savedHex) return;
    const timer = setTimeout(() => {
      onSave(colorKey, targetSaved);
    }, 450);
    return () => clearTimeout(timer);
  }, [colorKey, disabled, invalid, onSave, savedHex, targetSaved]);

  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 8, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1, minWidth: 0 }}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={{
              width: 18,
              height: 18,
              borderRadius: 5,
              backgroundColor: swatchColor,
              borderWidth: 1,
              borderColor: theme.colors.border,
              flexShrink: 0,
            }}
          />
          <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, flexShrink: 1 }}>
            {colorLabel(colorKey)}
          </Text>
        </View>
        <TextInput
          accessibilityLabel={colorLabel(colorKey)}
          value={draft}
          onChangeText={setDraft}
          editable={!disabled}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={7}
          placeholder={defaultHex}
          placeholderTextColor={theme.colors.foregroundMuted}
          style={{
            width: 92,
            height: 28,
            paddingHorizontal: 8,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: invalid ? toneColor(theme, "danger") : theme.colors.border,
            backgroundColor: theme.colors.surface2,
            color: theme.colors.foreground,
            fontFamily: "monospace",
            fontSize: 12,
            textAlign: "center",
          }}
        />
      </View>
      {invalid ? (
        <Text style={{ color: toneColor(theme, "danger"), fontSize: 11 }}>{t("settings.hexInvalid")}</Text>
      ) : null}
    </View>
  );
}

/** Per-status, running-animation, and per-category customizable #RRGGBB hex colors (Vivid defaults). */
function CustomColorsControls({ settings, theme }: { settings: ReadySettings; theme: PluginSurfaceProps["theme"] }) {
  const dark = isDarkTheme(theme);
  const customColors: CustomColors = settings.values.customColors ?? {};
  const [showCategories, setShowCategories] = useState(false);

  const saveColor = useCallback((key: CustomColorKey, hex: string | undefined) => {
    const next: CustomColors = { ...settings.values.customColors };
    if (hex === undefined) delete next[key];
    else next[key] = hex;
    void settings.save({ ...settings.values, customColors: next }, settings.revision);
  }, [settings]);

  const hasCustom = Object.values(customColors).some(Boolean);
  const resetColors = () => {
    if (!hasCustom || settings.saving) return;
    void settings.save({ ...settings.values, customColors: {} }, settings.revision);
  };

  return (
    <SettingsSection title={t("settings.customColorsSection")}>
      <SettingsCard>
        <SettingsRow label={t("settings.statusColorsGroup")} hint={t("settings.customColorsHint")} />
        {STATUS_COLOR_KEYS.map((key) => (
          <HexColorRow
            key={key}
            colorKey={key}
            theme={theme}
            dark={dark}
            savedHex={customColors[key]}
            disabled={settings.saving}
            onSave={saveColor}
          />
        ))}
        {showCategories
          ? CATEGORY_COLOR_KEYS.map((key) => (
              <HexColorRow
                key={key}
                colorKey={key}
                theme={theme}
                dark={dark}
                savedHex={customColors[key]}
                disabled={settings.saving}
                onSave={saveColor}
              />
            ))
          : null}
        <Pressable
          accessibilityRole="button"
          {...aria({ expanded: showCategories })}
          onPress={() => setShowCategories((prev) => !prev)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderTopWidth: 1,
            borderTopColor: theme.colors.border,
            gap: 8,
          }}
        >
          <View style={{ flexShrink: 1, gap: 4 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>
              {t("settings.categoryColorsGroup")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {CATEGORY_COLOR_KEYS.map((key) => (
                <View
                  key={key}
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    backgroundColor: customHexFor(customColors, key) ?? defaultVividHex(key, dark),
                  }}
                />
              ))}
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
              {showCategories ? t("settings.hideCategoryColors") : t("settings.showCategoryColors", { count: CATEGORY_COLOR_KEYS.length })}
            </Text>
            <Icon name={showCategories ? "ChevronUp" : "ChevronRight"} size={14} color={theme.colors.foregroundMuted} />
          </View>
        </Pressable>
        <SettingsAction
          label={t("settings.resetColors")}
          actionLabel={t("settings.resetColorsAction")}
          disabled={settings.saving || !hasCustom}
          onPress={resetColors}
        />
      </SettingsCard>
    </SettingsSection>
  );
}

const textSizeLabels: Record<TextSize, () => string> = {
  small: () => t("settings.sizeSmall"),
  standard: () => t("settings.sizeStandard"),
  large: () => t("settings.sizeLarge"),
  larger: () => t("settings.sizeLarger"),
};

const lineSpacingLabels: Record<LineSpacing, () => string> = {
  compact: () => t("settings.compact"),
  standard: () => t("settings.standard"),
  relaxed: () => t("settings.relaxed"),
};

/** 0.9.0 (issue #3): font family, size and line spacing of the rows' code text (shared/typography.ts). */
function FontControls({ settings, theme }: { settings: ReadySettings; theme: PluginSurfaceProps["theme"] }) {
  const saved = settings.values.monoFont;
  const [draft, setDraft] = useState(saved);
  const [shown, setShown] = useState(saved);
  if (shown !== saved) {
    setShown(saved);
    setDraft(saved);
  }
  const valid = monoFontStack(draft) !== null;
  const type = useTypography();
  const preview = useMemo(
    () => typesetStyle({ color: theme.colors.foreground, fontFamily: "monospace", fontSize: 12, lineHeight: 17 }, type),
    [theme.colors.foreground, type],
  );
  const apply = () => {
    const value = draft.trim();
    if (!valid || value === saved) return;
    void settings.save({ ...settings.values, monoFont: value }, settings.revision);
  };
  const change = (key: "textSize" | "lineSpacing", options: readonly string[]) => (value: string) => {
    if (!options.includes(value) || value === settings.values[key]) return;
    void settings.save({ ...settings.values, [key]: value }, settings.revision);
  };
  return (
    <SettingsSection title={t("settings.codeFont")}>
      <SettingsCard>
        <SettingsInput
          key={saved}
          label={t("settings.fontFamily")}
          hint={t("settings.fontFamilyHint")}
          error={valid ? null : t("settings.fontFamilyInvalid")}
          initialValue={saved}
          placeholder={'"JetBrains Mono", monospace'}
          disabled={settings.saving}
          onChangeText={setDraft}
        />
        <SettingsAction
          label={t("settings.applyFont")}
          actionLabel={t("settings.apply")}
          disabled={settings.saving || !valid || draft.trim() === saved}
          onPress={apply}
        />
        <SettingsSelect
          label={t("settings.textSize")}
          hint={t("settings.textSizeHint")}
          value={settings.values.textSize}
          options={TEXT_SIZES.map((size) => ({ value: size, label: textSizeLabels[size]() }))}
          disabled={settings.saving}
          onValueChange={change("textSize", TEXT_SIZES)}
        />
        <SettingsSelect
          label={t("settings.lineSpacing")}
          value={settings.values.lineSpacing}
          options={LINE_SPACINGS.map((spacing) => ({ value: spacing, label: lineSpacingLabels[spacing]() }))}
          disabled={settings.saving}
          onValueChange={change("lineSpacing", LINE_SPACINGS)}
        />
        <SettingsRow label={t("settings.codeFontPreview")}>
          <Text {...cmonoTextEscape} style={preview}>{"src/app.ts  +12 −3\n$ npm test -- --watch=false"}</Text>
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}

/** 0.11.0：「输出与滚动」——跟随矩阵（followOutput）与长行折行矩阵（wrapLines）的逐域开关。 */
function ScrollControls({ settings }: { settings: ReadySettings }) {
  const changeFollow = (area: "shell" | "logs" | "todo" | "browser") => (value: boolean) => {
    if (value === settings.values.followOutput[area]) return;
    void settings.save({ ...settings.values, followOutput: { ...settings.values.followOutput, [area]: value } }, settings.revision);
  };
  const changeWrap = (area: "diff" | "code" | "output") => (value: boolean) => {
    if (value === settings.values.wrapLines[area]) return;
    void settings.save({ ...settings.values, wrapLines: { ...settings.values.wrapLines, [area]: value } }, settings.revision);
  };
  const followRows: Array<{ area: "shell" | "logs" | "todo" | "browser"; label: string }> = [
    { area: "shell", label: t("settings.followShell") },
    { area: "logs", label: t("settings.followLogs") },
    { area: "todo", label: t("settings.followTodo") },
    { area: "browser", label: t("settings.followBrowser") },
  ];
  const wrapRows: Array<{ area: "diff" | "code" | "output"; label: string }> = [
    { area: "diff", label: t("settings.wrapDiff") },
    { area: "code", label: t("settings.wrapCode") },
    { area: "output", label: t("settings.wrapOutput") },
  ];
  return (
    <SettingsSection title={t("settings.expandScrollSection")}>
      <SettingsCard>
        <SettingsRow label={t("settings.followGroup")} hint={t("settings.followHint")} />
        {followRows.map((row) => (
          <SettingsSwitch key={row.area} label={row.label} value={settings.values.followOutput[row.area]} disabled={settings.saving} onValueChange={changeFollow(row.area)} />
        ))}
        <SettingsRow label={t("settings.wrapGroup")} hint={t("settings.wrapHint")} />
        {wrapRows.map((row) => (
          <SettingsSwitch key={row.area} label={row.label} value={settings.values.wrapLines[row.area]} disabled={settings.saving} onValueChange={changeWrap(row.area)} />
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}

export function DisplaySettings({
  theme,
  actions,
  paletteFor,
  layout,
  scroll,
}: PluginSurfaceProps & {
  actions: SettingsActions;
  paletteFor: (theme: PluginSurfaceProps["theme"], mode: PaletteMode, customColors?: CustomColors) => ActivityPalette;
  scroll?: boolean;
}) {
  const settings = useSettings(activitySettings);
  const textStyle = useMemo(() => ({ color: theme.colors.foreground }), [theme.colors.foreground]);
  const [paneWidth, setPaneWidth] = useState(0);
  const onPaneLayout = useCallback((event: LayoutChangeEvent) => setPaneWidth(event.nativeEvent.layout.width), []);
  if (settings.status === "loading") return <Text style={textStyle}>{t("settings.readingSettings")}</Text>;
  if (settings.status === "error") {
    return (
      <SettingsSection title={t("settings.vividActivity")}>
        <Text style={textStyle}>{settings.error}</Text>
        <SettingsAction label={t("ui.settings")} actionLabel={t("ui.readAgain")} onPress={settings.reload} />
      </SettingsSection>
    );
  }
  if (settings.status === "invalid") {
    return (
      <SettingsSection title={t("settings.vividActivity")}>
        <Text style={textStyle}>{settings.error}</Text>
        <SettingsAction label={t("settings.savedSettings")} actionLabel={t("settings.restoreDefaults")} onPress={settings.reset} />
        <SettingsAction label={t("settings.savedSettings")} actionLabel={t("ui.readAgain")} onPress={settings.reload} />
      </SettingsSection>
    );
  }
  const compact = layout?.compact ?? false;
  const SPLIT_MIN_WIDTH = 860;
  const split = !compact && paneWidth >= SPLIT_MIN_WIDTH;
  const controls = (
    <>
      <ChatDisplayControls settings={settings} actions={actions} />
      <AppearanceControls settings={settings} theme={theme} actions={actions} />
      <CustomColorsControls settings={settings} theme={theme} />
      <FontControls settings={settings} theme={theme} />
      <ScrollControls settings={settings} />
      <LanguageSettings />
    </>
  );
  const preview = theme ? <PreviewPanel theme={theme} paletteFor={paletteFor} actions={actions} compact={compact} native={layout?.platform !== "web"} /> : null;
  const previewSection = (
    <SettingsSection title={t("settings.preview")}>
      <SettingsCard>{preview}</SettingsCard>
    </SettingsSection>
  );
  if (split) {
    const pane = (children: ReactNode, key: string) =>
      scroll ? (
        <ScrollView key={key} style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ paddingBottom: 24 }}>
          {children}
        </ScrollView>
      ) : (
        <View key={key} style={{ flex: 1, minWidth: 0 }}>
          {children}
        </View>
      );
    return (
      <View style={{ flex: 1, flexDirection: "row", gap: 16 }} onLayout={onPaneLayout}>
        {pane(controls, "controls")}
        {pane(previewSection, "preview")}
      </View>
    );
  }
  const stacked = (
    <>
      {controls}
      {previewSection}
    </>
  );
  if (scroll) {
    return (
      <ScrollView style={{ flex: 1, minHeight: 0 }} onLayout={onPaneLayout} contentContainerStyle={{ paddingBottom: 24 }}>
        {stacked}
      </ScrollView>
    );
  }
  return (
    <View onLayout={onPaneLayout}>
      {stacked}
    </View>
  );
}

export function ActivitySettings(props: PluginSurfaceProps & {
  actions: SettingsActions;
  paletteFor: (theme: PluginSurfaceProps["theme"], mode: PaletteMode, customColors?: CustomColors) => ActivityPalette;
  scroll?: boolean;
}) {
  return <><DisplaySettings {...props} scroll={props.scroll ?? false} /></>;
}
