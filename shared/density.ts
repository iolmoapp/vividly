import type { Density } from "./settings";

/**
 * 本地补丁：行密度与行距。
 *
 * 行距的来源（Paseo 0.11.1 `agent-stream/view.tsx`、`spacing.ts`）：每条时间线条目都包在 `StreamItemWrapper` 里，
 * 外边距 `marginBottom = getGapBetweenStreamItems(上, 下)`。Paseo 自己的工具行、思考行、任务行之间是 0，
 * 插件行（kind "plugin"）不算「工具序列」，与任何邻居之间一律 16px；最后一条、或下面挂着本轮页脚时是 0。
 * 这 16px 在插件之外，插件改不了；插件能做的是在自己的行上用负外边距把它吃掉一部分，再收紧行本身的高度和留白。
 */
export const STREAM_ROW_GAP = 16;

export interface DensityMetrics {
  dense: boolean;
  /** Pulls the row up into the host gap above it. */
  marginTop: number;
  /** Pulls the next row up; small enough to keep clear of the turn footer (13px below the last row → 7px). */
  marginBottom: number;
  /** Native inverted timeline: the live tail row gets no host gap, so it brings its own (same visual gap as between rows). */
  tailMarginTop: number;
  rowMinHeight: number;
  rowPaddingVertical: number;
  tile: number;
  gap: number;
  lineHeight: number;
  /** Header padding of the non-vivid palettes. */
  plainPaddingVertical: number;
}

const cache = new Map<string, DensityMetrics>();

/**
 * Visual gap between two plugin rows:
 * - Paseo <=0.22.x (`zeroHostGap = false`): 16 + marginTop + marginBottom → compact 4px, standard 10px.
 * - Paseo >=0.23.0 (`zeroHostGap = true`): Paseo stacks plugin-projected work rows with 0 gap, so margins are
 *   positive (+2 / +5) to yield the exact same 4px compact / 10px standard spacing without row overlap.
 * `native`: the phone/tablet app, whose list cells may clip children at their bounds; rows there stay tall enough that
 * any negative margins on older hosts only reach into their own empty edge.
 */
export function densityMetrics(
  density: Density,
  compactLayout: boolean,
  native = compactLayout,
  zeroHostGap = false,
): DensityMetrics {
  const id = `${density}|${compactLayout ? 1 : 0}|${native ? 1 : 0}|${zeroHostGap ? 1 : 0}`;
  const cached = cache.get(id);
  if (cached) return cached;
  const metrics = computeMetrics(density, compactLayout, native, zeroHostGap);
  cache.set(id, metrics);
  return metrics;
}

function computeMetrics(
  density: Density,
  compactLayout: boolean,
  native: boolean,
  zeroHostGap: boolean,
): DensityMetrics {
  const dense = density === "compact";
  // Paseo >=0.23.0 stacks plugin-projected tool/thought/todo rows with 0 host gap; use positive margins directly.
  // Older hosts (<=0.22.x) inject STREAM_ROW_GAP (16px) between plugin rows; pull into that gap symmetrically.
  const hostGap = zeroHostGap ? 0 : STREAM_ROW_GAP;
  const marginTop = zeroHostGap ? (dense ? 2 : 5) : dense ? -6 : -3;
  const marginBottom = zeroHostGap ? (dense ? 2 : 5) : dense ? -6 : -3;
  return {
    dense,
    marginTop,
    marginBottom,
    tailMarginTop: hostGap + marginTop,
    rowMinHeight: dense ? (compactLayout || native ? 30 : 24) : compactLayout ? 32 : 30,
    rowPaddingVertical: dense ? 1 : 3,
    tile: dense ? 18 : 20,
    gap: compactLayout ? (dense ? 5 : 6) : dense ? 7 : 8,
    lineHeight: dense ? 16 : 18,
    plainPaddingVertical: dense ? 0 : 2,
  };
}

