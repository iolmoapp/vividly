Vividly redraws agent thinking and tool-call rows in Paseo chats as compact, color-coded activity rows with live status indicators, step durations, and collapsible turn summary bars across desktop, web, iOS, and Android.

Finished runs fold into a single summary bar displaying step count, a proportional category bar, color-coded counts per kind, failure badges, elapsed duration, five-block file diffstats, and per-turn token totals. Tap any summary bar to reveal the changed-files list and every step inside it. Activity headers and fold summaries show durations only without wall-clock timestamps, and summaries stay isolated per agent so forked conversations and split panes each render their own counts, durations, and token totals.

## What the rows show

Expanded thinking rows display each reasoning paragraph as a numbered step timeline with completion indicators and whole-step windowing. Expanded tool rows show syntax-highlighted shell commands with ANSI-colored output and exit codes, numbered file reads, inline diffs, previews of local images the agent read, and structured views for Paseo, GitHub, and Exa tool results. Claude Code background-task notices and Pi extension notices render as short localized cards colored by outcome. Plan cards, task lists, permission prompts, system messages, and other plugins' cards are left untouched and act as fold boundaries.

## Setup

Requires Paseo 0.21.6 or later on both daemon and app. No initial setup is needed. Open Vividly settings from the sidebar, the Command Center, or Settings -> Plugins -> Vividly to adjust preferences with a live preview. Settings are stored on the daemon and sync across connected devices.

## Settings and capabilities

- Chat display: choose Collapse turns (default), Collapse tool calls, or Full, applied independently of Paseo's native Chat setting.
- Expand latest action while running: keep the newest active step visible and expanded with live output following while a turn runs, including below a compacted summary bar in Collapse turns.
- Window size: limit expanded output lines or thinking steps from 1 to 500 (default 10), or leave empty to show full output.
- Auto-expand errors: off by default so failed runs stay collapsed behind their summary bar. When on, Collapse turns surfaces failed actions collapsed directly below the summary bar, while Collapse tool calls keeps failed actions expanded.
- Pin this turn's prompt: pin the current turn's prompt above long stretches of activity once the original message scrolls away.
- Appearance and animations: choose compact (4 px gap) or standard (10 px gap) row density, idle row fading strength (30%, 45%, 65%, or 100%), shell command title coloring (when open or always), and one of five running animations (Spinner, Sparkle, Orb, Dot grid snake, or Dot grid twinkle).
- Custom hex colors: override any status color, the running animation color, or any of the 16 action category colors with #RRGGBB hex values (pre-filled with Vivid defaults and resettable at any time).
- Typography, output following, and wrapping: configure a custom monospace font list, text size, line spacing, per-area live output following (command output, worktree and subagent logs, task lists, browser), and per-area line wrapping (diffs, code and files, command line and output).
- Language: defaults to Follow system, with built-in English and Simplified Chinese catalogs plus drop-in custom JSON translations in `~/.paseo/plugin-data/vividly/locales/`.

## Data, permissions, and limits

To fold and time rows, the server reads viewed agent timelines inside the daemon and sends the client a compact fold index containing row positions, end times, kinds, statuses, categories, tool call and turn IDs, text lengths, short hashes of thinking text and changed file paths, line-change counts, failed command exit codes, and watched turn token totals. The index carries no raw prompts, paths, commands, or outputs; the pinned prompt text is fetched separately when needed.

Local image previews read only regular files up to 3 MB, with links resolved, inside the agent's working directory, the system temporary directory, or the Paseo worktree root (`$PASEO_HOME/worktrees` or `~/.paseo/worktrees`).

Vividly makes no outbound network requests, spawns no external processes, reads no credentials, and writes only locale templates and language state under `~/.paseo/plugin-data/vividly/`. Client detail views, syntax highlighting, animations, and Pi notice readers load on demand from bundled lazy chunks served over plugin RPC.

Known limits:

- Paseo delegates each timeline item to the first matching transformer by plugin ID, so disable other thinking and tool-call redraw plugins (such as Vivid Activity) when using Vividly.
- Because Paseo records step completion times rather than start times, step durations are estimated from the preceding step's completion within the same turn.
- Manual fold and expand toggles persist for the current client session only.
