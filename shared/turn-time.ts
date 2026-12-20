import { z } from "zod";

/**
 * Optional standalone turn-end timestamp row (controlled by `turnTime`, off by default).
 * Activity rows and fold summaries intentionally omit wall-clock timestamps and show durations only.
 */
export const TURN_TIME_RENDERER_KIND = "vividly-turn-time";
export const TURN_TIME_RENDERER_VERSION = 1;

export const turnTimeDataSchema = z.object({
  at: z.number().nonnegative(),
  turnId: z.string().max(200).nullable(),
  outcome: z.enum(["completed", "failed", "canceled"]),
});

export type TurnTimeData = z.output<typeof turnTimeDataSchema>;

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function formatTurnTime(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return "";
  const date = new Date(at);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}
