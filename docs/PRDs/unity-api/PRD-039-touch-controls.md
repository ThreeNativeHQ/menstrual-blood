# PRD-039 — Touch controls: gestures, text field, joystick and vibration

**Status:** NOT STARTED
**Release:** [v0.4.0](../../releases/v0.4.0.md)
**Priority:** P2 — AC-1 to AC-7 are open: a phone game has no text field, no joystick and no vibration today.
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** PRD-038

## Context

João asked for these on 2026-12-31. `Input.touches` already gives all fingers. `TextField`, `TouchScreenKeyboard` and `Handheld.Vibrate` are in the public Unity API (`api/unity/api.json`), and this engine does not have them. Unity has no type for a pinch or a swipe: a game computes them from `Input.touches`.

## Solution

- **Pinch, swipe, long press:** no new API. A game uses `Input.touches`, or `PointerDownEvent` with `schedule.Execute(…).StartingIn(ms)`. `docs/ui.md` has one short example of each.
- **Text field:** `TextField` with `value`, `isPasswordField`, `maxLength` and the change event. It opens the phone keyboard through `TouchScreenKeyboard`. In the browser, a hidden HTML input field opens the keyboard. The focused field stays above the keyboard.
- **Joystick:** one script and one `.uxml` file in `examples/ui`, which a game copies. `OnScreenStick` is in a Unity package that is not in our API list.
- **Vibration:** `Handheld.Vibrate()`. It does nothing on a system without a motor, as in Unity.
- **Horizontal list:** a `ScrollView` with `mode="Horizontal"` scrolls to the side. Today the build stops there.
- **Name of a key:** `KeyCode.ToString()` for a screen that shows the controls. Today the build stops there.
- The ThreeBlood hosts need the keyboard and the vibration calls. The coordinator does that part there and pins a new version.

## Non-Goals

- Text selection with handles, and emoji in the font.
- Input methods for Chinese, Japanese and Korean.
- Vibration patterns.

## Acceptance Criteria

- [ ] AC-1 [local] Pinch, swipe and long press from the examples of `docs/ui.md` give the right value, also with a third finger on the screen. — proof: `node test/ui-input.mjs gestures` — Evidence: pending.
- [ ] AC-2 [local] `TextField` gives the values and the event order of Unity for typing, delete, paste and a limit of characters. — proof: `node test/ui-input.mjs textfield` — Evidence: pending.
- [ ] AC-3 [local] On the Android emulator, a tap on the field opens the keyboard, the text arrives, and the field stays above the keyboard. — proof: `node test/platforms.mjs text` — Evidence: pending.
- [ ] AC-4 [shared] The same on the iOS simulator. — proof: `.github/workflows/platforms.yml` — Evidence: pending.
- [ ] AC-5 [local] The joystick moves a character while a second finger holds a button, and it returns to its center on release. — proof: `node test/ui-input.mjs joystick` — Evidence: pending.
- [ ] AC-6 [local] `Handheld.Vibrate()` reaches the system on Android and in the browser, and does nothing on a desktop. — proof: `node test/platforms.mjs vibrate` — Evidence: pending.
- [ ] AC-7 [local] A horizontal `ScrollView` follows a finger and the wheel, and `KeyCode.ToString()` gives the names of Unity. — proof: `node test/ui-input.mjs sideways` — Evidence: pending.

## Blocked on

- The keyboard in Safari and the feel of the vibration on a real iPhone and a real Android phone — unblocked by João, who tries them once on each.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Text field | `.uxml` → `src/ui/` → keyboard call of the host → change event | New | AC-2, AC-3, AC-4 |
| Vibration | `Handheld.Vibrate` → host | New | AC-6 |
| Gestures, joystick | `Input.touches`, UI events → script of the game | Examples only, no new API | AC-1, AC-5 |

## Decisions

- 2026-12-31 (João): these four are in the plan, after the current work.
- 2027-01-01 (agent): the horizontal list and the name of a key are here because two menus of AI agents used them (PRD-038, AC-7).

## Execution Phases

#### Phase 1: Gestures and joystick

**Status:** NOT STARTED
**Files:** `examples/ui/`, `docs/ui.md`, `test/ui-input.mjs`

- [ ] A character moves with the joystick while another finger holds a button, and a list scrolls to the side — covers AC-1, AC-5, AC-7.

#### Phase 2: Text field and vibration

**Status:** NOT STARTED
**Files:** `src/ui/`, `src/input/`, and the ThreeBlood hosts (the coordinator does that part and pins a new version)

- [ ] A player types a name on a phone — covers AC-2, AC-3, AC-4, AC-6.
