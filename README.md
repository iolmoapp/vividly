# Vividly

Color-coded, folding, timed activity rows for every [Paseo](https://paseo.sh) agent chat — with three independent display modes, mode-aware error surfacing, full `#RRGGBB` hex color customization, Forkly-safe per-agent summaries, and live preview across Desktop, Web, iOS, and Android.

![Vividly Hero](assets/hero.png)

## Features

- **Three independent Chat display modes:** Choose **Collapse turns** (default), **Collapse tool calls**, or **Full** right inside Vividly — applied independently of Paseo's native Chat setting.
- **Mode-aware error surfacing:** Failed runs stay cleanly collapsed behind their summary bar by default (with a red failure badge). Turn on **Auto-expand errors** to surface failed actions **collapsed** right below the turn summary in **Collapse turns**, or keep failed actions **expanded** with full error output in **Collapse tool calls**.
- **Expand latest action while running + Window size:** Keep the newest active step visible and expanded while a turn runs (even below a compacted summary bar in **Collapse turns**), and cap every expanded action's output lines or thinking steps from `1–500` (default `10`, or blank for full output).
- **Rich, duration-only rows:** Wall-clock timestamps are omitted so every row and summary stays focused on step durations (`16 sec`, `Thought for 6.6 sec`), proportional category bars, five-block file diffstats (`+19 −18 ▮▮▮▮▯`), and per-turn token totals (`in · cached · out`).
- **Step-by-step thinking timelines:** Expanded thinking rows render every reasoning paragraph as a numbered step timeline (`Step 1..N`) with green completion indicators and clean whole-step windowing.
- **Full `#RRGGBB` hex color customization & 5 running animations:** Customize every status color, the running animation color (Spinner, Sparkle, Orb, Dot grid snake, Dot grid twinkle), and all **16 action categories** with live swatches, one-click reset to Vivid defaults, and a real-time side-by-side preview.
- **Forkly-safe per-agent folding:** Structural fold roles stay decoupled from per-agent summary metadata so forked chats, split panes, and rewinds keep independent step counts, durations, and tokens.
- **Desktop, Web, iOS & Android:** 100% React Native & Paseo UI components with Hermes bytecode verification and on-demand lazy chunks (`ui`, `pi`, `fx`) so the mobile timeline stays lightweight.
- **Localization built in:** Defaults to **Follow system**, ships with **English** and **简体中文**, and supports drop-in custom JSON translations in `~/.paseo/plugin-data/vividly/locales/`.

![Three Chat Display Modes and Mode-Aware Errors](assets/modes.png)

![Full Hex Color Customization and Live Preview](assets/settings.png)

![Built for Desktop, Web, and Mobile with Forkly-Safe Summaries](assets/platforms.png)

## Chat Display Modes & Error Behavior

| Chat Display Mode | Turn Summary Bar | Normal Actions | Auto-Expand Errors OFF | Auto-Expand Errors ON |
| --- | --- | --- | --- | --- |
| **Collapse turns** *(default)* | Collapsed | Hidden inside summary | Hidden inside summary | Failed rows shown below summary (**collapsed**) |
| **Collapse tool calls** | Expanded | Visible (1-line collapsed) | Collapsed (1-line) | Failed rows kept **expanded** |
| **Full** | Expanded | Expanded | Expanded | Expanded |

## Requirements

- Paseo `>=0.21.6` (daemon & app)
- Disable other timeline-redraw plugins (such as Vivid Activity) when running Vividly so only one plugin transforms thinking and tool-call rows

## Installation

Install directly from GitHub:

```bash
paseo plugin add git:iolmoapp/vividly
```

Or once approved in the Paseo plugin marketplace:

```bash
paseo plugin add iolmoapp/vividly
```

## Development

```bash
npm install
npm run build:chunks
npm run check
npm run typecheck
npm run lint
npm test
paseo plugin reload vividly
```

## License & Attribution

MIT License — Copyright (c) 2026 Olmo Pallaroni.

Derived in part from [Vivid Activity](https://github.com/zhjiang22/paseo-plugins/tree/main/vivid-activity) by zhjiang22 and Colorful Agent Activity by Matt Cowger, with fold change summaries adapted from [paseo-chat-polish](https://github.com/lthieu96/paseo-chat-polish) by Hieu Le. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
