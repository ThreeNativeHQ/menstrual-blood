# PRD-012 — Input, screen, cursor and application

**Status:** DONE
**Priority:** P1 — A game needs keys and a screen.
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** PRD-004
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-012.md)

## Context

ThreeBlood delivers key, pointer and wheel records with each frame. From 1.1.0 it also has window calls, and records for pointer movement, focus, gamepads, the window and the graphics adapter.

## Solution

- `Input`: keys, mouse, axes with the default input settings of a new project (gravity, sensitivity, snap, dead zone), buttons, touches, joystick, text.
- `KeyCode` with all values. `Screen`, `Cursor`, `Display`, `Resolution`, `SystemInfo`, `Application` with its events.

**Files this lane owns:** `src/input/`, `test/input.mjs`, `test/input/`, `test/golden/input/`, `api/unity/checked/012.txt`

**Not in this PRD:** The Input System package.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 012` — Evidence: 2026-12-30: the command prints "PRD-012 is complete" and exits 0. All 348 members are checked or have a written reason; 35 skipped members each have a reason. `SystemInfo.graphicsMemorySize` is checked by `test/input.mjs` (8438 MB on the Linux player, 128 MB in the browser).
- [x] AC-2 [local] A recorded key and mouse script gives the Unity values of `GetKey`, `GetKeyDown`, `GetAxis` and `GetAxisRaw` for 300 frames. — proof: `node test/input.mjs` — Evidence: 330 key and mouse frames and 20 touch frames equal Unity.
- [x] AC-3 [local] Browser and Linux give the same input log for the same events. — proof: `node test/input.mjs` — Evidence: the browser and the Linux host wrote the same for each of 106 events.

## Decisions

- **Unity references.** The legacy `Input` class reads no injected events in a player, so `test/input/player/run` builds a Linux player, runs it on a virtual display and sends real X events to it. Touches use `Input.SimulateTouch`, which only the Editor has.
- **Records are the only source.** `Input` reads the frame records of ThreeBlood once for each frame, into columns that stay. A frame without listeners allocates nothing.
- **Kept as Unity does it:** one change for each finger and frame, both directions held keep the axis value, `GetButtonUp` is true when one of two held keys of a button goes up.
- **Not copied:** a release and a new press of a held key in one frame gives no `GetKeyDown` in the Unity player. The probe saw this only with XTest. The Editor also reports a mouse position of 2^30 when the last finger is canceled. The engine keeps the position of the finger.
- **`SystemInfo`** answers what the engine and ThreeBlood decide: formats, features and the WebGPU default limits, because both hosts ask for no other. `test/input.mjs` compares each answer with the Unity Editor, and `test/input/systeminfo.json` holds those that differ. A format that is true is created, and a refused one stops.
- **Desktop setters:** `Screen.orientation`, `Screen.sleepTimeout`, `Screen.brightness`, `Input.compensateSensors` and `Application.backButtonLeavesApp` ignore a write, as the Linux player does.
- **`Application.Quit`** takes effect at the end of the frame: `wantsToQuit`, then `quitting`. Linux ends the process with the exit code. A browser page stays and runs no more scripts.
- **Platform values** come from `tools/platform` (C calls in the copy of `std` of a build). A browser build has no imports, so paths and names are empty or `n/a` there.
- **`tools/lower`** lowered a property write only for `Time`, and no call on a static property. `Cursor.lockState = x`, `Input.compass.enabled = true`, `Input.location.Start()` and `Input.touches.Length` now build.
- **`Application.backgroundLoadingPriority`** starts as `BelowNormal`. The Unity player gave `BelowNormal` in some records and `Normal` in others, so the test compares only the write and read back.
- **`RefreshRate` 0/0** compares above every rate and equal to itself, as Unity does.
- **Open members wait, they are not skipped.** `skip` is only for a member with no meaning here.
- **Mouse look.** Under a lock, the movement record gives the delta: a quarter of the raw movement, y up, as the Unity player counts it. The lock starts in the middle of the screen, and the first movement after it gives no delta. A browser locks at the next click or key.
- **Gamepads.** The default rows of a new project: the left stick with the dead value 0.19, the rest of the way counts from 0 to 1, and buttons 0 to 3. The buttons have the numbers of the Unity Linux player. The player kept the guide button held after its release, until the right stick button. The engine does not copy that.
- **Focus.** A lost focus clears the input without a `GetKeyUp`, as Unity.
- **Screen.** A full screen window has the size of the monitor, and the engine draws at that size. Unity keeps the asked size there and scales it up. Before the first window record, the canvas stands for the monitor.
- **`Display.main.Activate()`** goes to full screen, as the Linux player does.
- **`SystemInfo.graphicsShaderLevel`** is 45: WebGPU has compute shaders, and no tessellation or geometry shaders.
- **`SystemInfo.processorFrequency`** is the top clock from sysfs. Unity gave 3600 on a CPU with a top clock of 4954, and the source of that number is unknown.
- **AC-3 compares what each event wrote**, not frame by frame. A loaded PC can take the parts of one event, such as the two notches of a wheel click, in one frame or in two.
- **The test app stops its frame rows at the end of their buffer.** The Linux runs have thousands of frames. Rows past the end damaged the heap, and the host then stopped with a segmentation fault: in `Player.frame`, in a callback, or in the graphics driver.
- **A built web page keeps the keys of the game** (`tools/web/keys.js`), as `WebGLInput.captureAllKeyboardInput` of Unity: Tab, Space, the arrows, Backspace, quick find and F1 do not leave or scroll the page. Keys with Ctrl or Meta, F5, F11, F12 and the keys of a field of the page stay with the browser. Without it, Tab moved the focus to the browser, and ThreeBlood 1.1.0 then releases all keys.
- **Graphics memory** comes from ThreeBlood 1.2.2 record 30: the sum of the device-local Vulkan heaps on Linux (8438 MB on the RTX 2080), and 128 MB in a browser, as Unity documents for WebGPU.
- **The gamepad in the oracle** is a virtual `/dev/uinput` pad with made up USB ids (`test/input/player/pad.py`).

### ThreeBlood 1.1.2 (ua006d)

Record 30 ends in the PCI device ID and the minimum subgroup size. Record 29 puts the monitor name after the mode list. The Node player replay matches the Unity player fixture for device 7815, subgroup 32 and monitor “screen” in eight window states. Browser fields withheld by the host remain zero or empty.

Linux mouse look must now match one movement of (0.75, −0.25). The strict check passed on Linux with Xvfb and llvmpipe. The test no longer divides by an inferred event count.

**A move without a window manager is not reported.** On a virtual display without a window manager, `windowPosition` moves the window after some size changes, but the host sends no new record 29. `Screen.mainWindowPosition` then keeps the old value. Not checked under a window manager.

Lane 006b added `Display.colorBuffer`, `Display.depthBuffer` and `Screen.SetMSAASamples`, and `test/render.mjs` compares them.

### Open members

- **`SystemInfo.graphicsMemorySize` is answered.** ThreeBlood 1.2.2 record 30 carries the graphics memory. The Linux host sums the device-local Vulkan heaps (8438 MB on the NVIDIA RTX 2080); a browser hides the heaps and returns 128 MB, as Unity documents for WebGPU. `test/input.mjs` checks both.

## Execution Phases

#### Phase 1: Input

**Status:** DONE
**Implementation:** Keys, axes, mouse, touch.

- [x] The script equals Unity — covers AC-2, AC-3.

#### Phase 2: Screen and application

**Status:** DONE
**Implementation:** The rest of the work list.

- [x] The work list is complete — covers AC-1. 348 of 348 members checked or skipped.
