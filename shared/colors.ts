import type { Hue, LookKey, RowStatus } from "./vivid-model";
import { looks, statusLooks } from "./vivid-model";

export const STATUS_COLOR_KEYS = [
  "runningAnimation",
  "running",
  "waiting",
  "completed",
  "failed",
  "canceled",
] as const;

export const CATEGORY_COLOR_KEYS = [
  "think",
  "read",
  "list",
  "edit",
  "write",
  "shell",
  "search",
  "web",
  "browser",
  "agent",
  "plan",
  "ask",
  "mcp",
  "paseo",
  "skill",
  "other",
] as const satisfies readonly LookKey[];

export const CUSTOM_COLOR_KEYS = [...STATUS_COLOR_KEYS, ...CATEGORY_COLOR_KEYS] as const;

export type StatusColorKey = (typeof STATUS_COLOR_KEYS)[number];
export type CustomColorKey = (typeof CUSTOM_COLOR_KEYS)[number];
export type CustomColors = Partial<Record<CustomColorKey, string>>;

/** Matches client/kit.tsx Vivid palette: [lightHex, darkHex]. */
export const VIVID_HUE_HEX: Record<Hue, readonly [light: string, dark: string]> = {
  blue: ["#3B82F6", "#60A5FA"],
  sky: ["#0284C7", "#38BDF8"],
  cyan: ["#0891B2", "#22D3EE"],
  teal: ["#0D9488", "#2DD4BF"],
  green: ["#059669", "#34D399"],
  lime: ["#65A30D", "#A3E635"],
  amber: ["#D97706", "#FBBF24"],
  orange: ["#EA580C", "#FB923C"],
  red: ["#F43F5E", "#FB7185"],
  pink: ["#EC4899", "#F472B6"],
  fuchsia: ["#D946EF", "#E879F9"],
  violet: ["#8B5CF6", "#A78BFA"],
  indigo: ["#6366F1", "#818CF8"],
  gray: ["#71717A", "#A1A1AA"],
};

const HEX6 = /^#?([0-9a-f]{6})$/i;
const HEX3 = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i;

/** Normalizes `#rgb`, `rgb`, `#rrggbb`, or `rrggbb` to uppercase `#RRGGBB`; null if invalid. */
export function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim();
  const full = HEX6.exec(trimmed);
  if (full) return `#${full[1]!.toUpperCase()}`;
  const short = HEX3.exec(trimmed);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toUpperCase();
  return null;
}

export function statusColorKey(status: RowStatus): Exclude<StatusColorKey, "runningAnimation"> {
  return status === "question" ? "waiting" : status;
}

/** Vivid default hex for any customizable color key on light or dark themes. */
export function defaultVividHex(key: CustomColorKey, dark: boolean): string {
  const index = dark ? 1 : 0;
  if (key === "runningAnimation" || key === "running") return VIVID_HUE_HEX.blue[index];
  if (key === "waiting") return VIVID_HUE_HEX.amber[index];
  if (key === "completed") return VIVID_HUE_HEX.green[index];
  if (key === "failed") return VIVID_HUE_HEX.red[index];
  if (key === "canceled") return VIVID_HUE_HEX.gray[index];
  const hueName = looks[key].hue;
  return VIVID_HUE_HEX[hueName][index];
}

export function defaultStatusHue(status: RowStatus): Hue | "muted" {
  return statusLooks[status].hue;
}

export function customHexFor(customColors: CustomColors | undefined, key: CustomColorKey): string | null {
  if (!customColors) return null;
  const value = customColors[key];
  return typeof value === "string" ? normalizeHex(value) : null;
}
