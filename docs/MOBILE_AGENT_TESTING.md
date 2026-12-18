# Mobile agent and E2E testing tools

**Honest status: none of these were run.** The build workspace has Node and Java but no Android emulator or iOS simulator, and the app has no UI yet. This file records the plan so it can be run on a computer with an emulator.

| Tool | What it is | Use for | Notes |
|---|---|---|---|
| Maestro (`mobile-dev-inc/maestro`) | YAML UI flows, Android and iOS | Repeatable E2E regression in CI | Preferred by Expo. Start here. |
| mobile-mcp (`mobile-next/mobile-mcp`) | MCP server that lets an AI agent drive a device/emulator | Exploratory "click every path" testing by Claude | Needs adb or Xcode tools. |
| mobile-use (`minitap-ai/mobile-use`) | Natural-language mobile agent (Python 3.12+) | Goal-based exploratory tests | Needs an LLM API key (keep in env, never in repo). |
| mobilerun (`droidrun/mobilerun`) | LLM agent for Android/iOS | QA exploration | Same device needs. |

Verify licence, maintenance and permissions of each before use; they control a device and send screenshots to a model.

## Flows to write when screens exist (`e2e/`)
1. First launch, set 8-on/6-off night roster, save, calendar shows overnight shifts.
2. Kill app mid-workout, relaunch, set data still there.
3. Airplane mode on: every feature works.
4. Change device time zone and clock: shifts stay on the same wall-clock times.
5. Export backup, wipe, restore, data identical.
6. Rotate and tablet size, large font, dark mode, no clipped text.
7. Deny/accept notification permission.

## CI plan
Add an Android emulator job (GitHub Actions) only after the first screens exist. Keep it disabled until then.
