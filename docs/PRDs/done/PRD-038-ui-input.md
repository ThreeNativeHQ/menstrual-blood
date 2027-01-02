# PRD-038 — A menu that works on every system

**Status:** DONE
**Priority:** P2
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** [PRD-037](PRD-037-game-ui.md)
**Lane:** Opus 5.6 high, branch `game-ui-input`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

[PRD-037](PRD-037-game-ui.md) draws screens. A menu also needs input, and it must look and work the same on Linux, Windows, macOS, iPhone, Android and in the browser.

- `Screen.safeArea` is always the full screen (`src/input/screen.blood:10`).
- The platform test draws 1280×720 at scale 1 without a window and sends no input, so it cannot prove a phone UI.

## Solution

- `src/ui/events.blood` turns the pointers, keys and gamepads of `src/input/` into the events of UI Toolkit, in the order of Unity.
- Touch never hovers.
- The ThreeBlood hosts send the safe area. The coordinator does that part there and pins a new version.
- The platform test gets a mode with a real window, the density of the system and a system tap.

## Non-Goals

See [PRD-037](PRD-037-game-ui.md#non-goals).

## Acceptance Criteria

- [x] AC-1 [local] Hover, press, click and disabled give the event order of Unity. — proof: `node test/ui-input.mjs pointer` — Evidence: 2026-12-31: `ok pointer`. 24 steps of a mouse give the events of Unity 6000.5 in the same order (`test/golden/ui/events.json`, written by `test/ui-input/unity/Events.cs`). One named difference: a button also hears its own press without `TrickleDown`.
- [x] AC-2 [local] A tap clicks, a finger that slides off cancels, a drag scrolls a `ScrollView`, and touch leaves no stuck hover. Two buttons held by two fingers (`PointerDownEvent`, `PointerUpEvent`) each get their own events, and one release does not release the other. — proof: `node test/ui-input.mjs touch` — Evidence: 2026-12-31: `ok touch`. Tap, slide off, cancel, drag at 10 points and two held buttons equal Unity. The glide keeps 13.5% of its speed for each second, as in Unity. No hover stays after a tap.
- [x] AC-3 [local] Arrows, Tab and a gamepad move the focus in the order of Unity, and Submit clicks. — proof: `node test/ui-input.mjs focus` — Evidence: 2026-12-31: `ok focus`. Next, Previous and the four directions from eight buttons end on the same element as in Unity, with keys, direction pad and stick. Submit clicks. Named difference: in a list that is longer than its view, each press goes one row on and the view follows.
- [x] AC-4 [local] `Screen.safeArea` and `p-safe` follow the cutout in the browser and on the Android emulator, also after a rotation. — proof: `node test/ui-input.mjs screen` — Evidence: 2027-01-01: `ok screen`. In the browser (`node test/platforms.mjs ui web`) and on an Android 15 emulator at density 2.62 (`ui android-arm64`), the HUD box equals the safe area with a cutout, upright and turned. Insets in pixels, left, top, right, bottom: browser 0,141,0,102 and 141,0,141,63; Android 78,158,78,84 and 126,63,78,84.
- [x] AC-5 [local] In a real window on Linux, in the browser and on the Android emulator at its own density, each button is at the expected place and a system tap on Play starts the game. — proof: `node test/platforms.mjs ui` — Evidence: 2027-01-01: `ui linux-x64` (a real window on a virtual display), `ui web` and `ui android-arm64` pass. PLAY and PLAY AGAIN are within 0.02 points of the expected place at densities 1, 3 and 2.62. A tap of the system on each one starts the game.
- [x] AC-6 [shared] The same on Windows, macOS and the iOS simulator. On iOS, AXe sends the touch through the simulator, because `simctl` has no tap command. — proof: `.github/workflows/platforms.yml` — Evidence: 2027-01-01, `platforms` run 53200480501 on 082bc0c, the final code: 9 of 9 jobs, with the menu tap on `windows`, `apple (macos-arm64)` and `apple (ios-sim-arm64)`.
- [x] AC-7 [local] 4 of 5 new menus from agents without UI documentation build on the first try. — proof: the five recorded runs — Evidence: round 9 on 2027-01-01, built on 5f28c6f: crafting bench, race HUD, daily rewards and character selection build, load game screen does not (`ui:Template` with `ui:Instance`). Rounds 1 to 8 did not reach 4 of 5, see the table.
- [x] AC-8 [local] The sample game without UI does not get slower, and its browser build grows by at most 1%. — proof: `tools/speed-gate` and the size of `app.wasm` — Evidence: 2027-01-01, `main` 47967e9 against 567510e. Frame p50, median of 3 pairs: 0.2987 ms against 0.3007 ms. User instructions of the main thread for each frame: 1.0% fewer (2.35 against 2.37 million, 3 runs each), so the noise of the CPU times (about 20%) is not a cost. `app.wasm` of the sample game: 7,075,866 against 7,089,920 bytes (+0.2%).

## Blocked on

- The menu on a real iPhone and a real Android phone — unblocked by João, who runs it once on each.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| UI events | `scriptFrame` → `src/ui/events.blood` → listener of the game | New. Reads `src/input/` | AC-1, AC-2, AC-3 |
| Safe area | ThreeBlood host → screen record → `Screen.safeArea`, `p-safe` | Replaces the constant answer | AC-4 |
| UI on each system | `test/platforms.mjs ui` | New mode beside `draw` | AC-5, AC-6 |

## Decisions

- 2026-12-31 (João): UI Toolkit elements with Tailwind classes. The [charter](../../../CHARTER.md) has the exception for class names.
- 2026-12-31 (João): a `UIDocument` works without `PanelSettings`. In Unity it shows nothing. There is no editor here to make that asset.
- 2026-12-31 (João): it must work on Linux, Windows, macOS, iPhone and Android. The `platforms` workflow is the proof for macOS and iOS.
- 2026-12-31 (judge, Opus 5.6 high): approved with changes. This text has the changes.
- 2026-12-31 (João): hold-to-move buttons with two fingers are in AC-2. Gestures, the text field, the joystick and vibration are in [PRD-039](../unity-api/PRD-039-touch-controls.md).
- 2026-12-31 (João): the `AGENTS.md` of a new game gets one line that points to `docs/ui.md`. PRD-036 merges first. The session of PRD-036 named the places: the guide list in `tools/cli/engine`, `! -name ui.md` in `tools/package`, the `TextMesh` line of `tools/cli/AGENTS.md` (under 60 lines), and the two guide checks in `test/cli.mjs`.

- 2027-01-01 (agent): the engine accepts `PanelSettings`, `element.schedule`, `ContainsPoint` and `RegisterCallback<E, A>(this.Method, value)`. All five menus of AC-7 used `PanelSettings` from memory, and it stopped each build. A document without it works as before. The sizes of its three scale modes equal Unity (`node test/ui-input.mjs panel schedule`, Unity side in `test/ui-input/panel`).

- 2027-01-01 (agent): on a phone, a game starts on the full screen, under the system bars, as a Unity game does. Before, Android drew the window below the status bar, and a tap landed 128 pixels beside the button. `p-safe` keeps the content off the notch.
- 2027-01-01 (agent): `ProgressBar`, `SliderInt`, `landscape:`, `portrait:`, and a `grid` with equal columns are here, because the agents of AC-7 wrote them from memory. PRD-037 had the grid as a non-goal. The boxes of `test/ui/grid/grid.uxml` equal real Tailwind in Chromium (`node test/ui.mjs tailwind`, 561 boxes in all).
- 2027-01-01 (agent): an unknown element, the attribute `style`, a horizontal `ScrollView` and an `EventSystem` stop the build with the reason. Before, the first two did nothing and gave no message.
- 2027-01-01 (agent): the menus of AC-7 stopped on common Tailwind classes, one or two in each round. All common classes that this renderer can draw are in, and `test/ui/effects` compares them with Tailwind in Chromium. Rotation, skew and blur are not there.

## The rounds of AC-7

Each round has five new menus from five agents. They know the language guide and one sample, and they get no UI documentation. No agent builds. A menu counts when its first build passes. After a round, the engine gets the missing part, and the next round has new agents and new menus.

| Round | First try | What stopped the builds |
|---|---|---|
| 1 | 0 of 5 | `PanelSettings` in all five, `schedule`, `RegisterCallback` with a value, `ContainsPoint` |
| 2 | 0 of 5 | `as Button` for an element, `.Length`, an index of type `i32` (2 menus), `ListView` with `ProgressBar` |
| 3 | 2 of 5 | A `KeyCode` as a number, and `let mut` (2 menus, one of them with a wrong message) |
| 4 | 3 of 5 | `SliderInt` with `landscape:`, `remove` on a list |
| 5 | 3 of 5 | A text parameter in a list, a keyword of the language as a name (`requires`). A third one built, but its horizontal list did not scroll. Today the build stops there. |
| 6 | 3 of 5 | `EventSystem` of the old UI, `grid-cols-2` |
| 7 | 3 of 5 | The classes `italic` and `hover:brightness-125` |
| 8 | 2 of 5 | `CloneTree()` with `PanelSettings.fallbackDpi`, `ToString("F1")` on a number, and a bare `let done = 0` |
| 9 | 4 of 5 | `ui:Template` with `ui:Instance` |

From round 9 the language guide gives `let lives: i32 = 3` and `ToString("N0")`. Two agents of round 9 checked only the XML syntax of their `.uxml` file. No agent built.

## Execution Phases

#### Phase 1: Pointer, touch, keyboard and gamepad

**Status:** DONE
**Files:** `src/ui/events.blood`, `src/input/`

- [x] A menu works with mouse, touch, keys and gamepad — covers AC-1, AC-2, AC-3.

#### Phase 2: The notch

**Status:** DONE
**Files:** `src/input/screen.blood`, and the ThreeBlood hosts (the coordinator does that part and pins a new version)

- [x] Content stays off the notch — covers AC-4.

#### Phase 3: The same menu everywhere

**Status:** DONE
**Files:** `examples/ui/`, `test/platforms.mjs`, `docs/ui.md`, `docs/language.md`

- [x] One menu works on every system — covers AC-5, AC-6, AC-7, AC-8.
