# PRD-059 — The game UI is a package that any Blood renderer can use

**Status:** NOT STARTED
**Priority:** P2 — the UI works only inside BloodVolt today, and ThreeBlood has no UI (AC-2).
**Complexity:** 9 (HIGH)
**Owner:** João
**Depends on:** PRD-037, PRD-038
**Release:** [v0.3.0](../../releases/v0.3.0.md)
**Lane:** Opus 5.6 high, branch `ui-package`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## TLDR

One package does all the UI work. An app gives it a `.uxml` file with Tailwind classes and gets triangles back.

| Consumer | Its work |
|---|---|
| A BloodVolt game | Nothing. The same files and the same Unity names |
| A ThreeBlood app | One line to show a screen, one line for each event |
| An app with its own renderer | Send the input, draw one list of triangles, upload one texture |

## Why this exists

**AIs already know Tailwind.** An AI can write a game screen from memory, without a new API to learn (João, 2027-01-02). That is the main reason. The others support it:

| Reason | Evidence |
|---|---|
| **An AI can correct its own mistake.** A wrong class stops the build with the file, the line and the nearest name | AC-6 of [PRD-037](../done/PRD-037-game-ui.md) |
| **It looks like Tailwind without a browser**, on the web and native | 405 of 405 boxes of 10 screens are within 1 pixel of Tailwind in Chromium (PRD-037, AC-5) |
| **It is cheap in a game.** A still screen uploads nothing | 0 bytes in 60 still frames (PRD-037, AC-8) |
| **We found no other Blood project that does this.** `blood-tailwind` makes CSS, and `pkg/ui` has no Tailwind classes | The table under Context |

A small test on 2027-01-02 supports the main reason: four models wrote seven game menus with Tailwind classes in `.uxml`, without our documentation. It also shows a limit. Five files used version 3 names, and the two of Opus 5.6 used version 4 names, which our build rejects today.

"Blood has no UI toolkit" is not a reason, because `pkg/ui` exists.

## Context

João, 2027-01-02: move the Tailwind port to its own package and repository, and use it in ThreeBlood too. "It should be a more complete solution." "Any architecture that would give any consumer as little work as possible, UI related."

Read in the code on 2027-01-02. Nothing was built or run for this plan.

- **The class parser alone is not a UI.** `src/ui/tailwind.blood` (795 lines) uses only `std`. It returns style numbers and draws nothing.
- **The rest is about 2,900 lines:** `tree.blood` (983), `draw.blood` (1,047), `events.blood` (702), `uxml.blood` (120) and `text.blood` (74). They are in the namespace `UnityEngine`.
- **Few engine values enter it:** the screen size, scale and safe area, the time, the input state, and the question if a script is alive.
- **Few engine parts leave it:** the letter texture, and the meshes that `uiFrame` and `uiPatch` make with ThreeBlood.
- **It shares the clip code with the Canvas** (`ClipVert`, `ClipCell`, `CanvasPending` in `src/canvas/draw.blood`).
- **It needs two C libraries:** Yoga for the layout (`tools/yoga`) and the font functions in `tools/codecs/font.c`.

What exists already:

| Project | Why it does not replace this |
|---|---|
| [blood-tailwind](https://github.com/jamesward/blood-tailwind) | Makes CSS text for a browser, from Tailwind 4. We need numbers for a renderer |
| `pkg/ui` of Blood | A complete toolkit with its own windows and renderers. It has no Tailwind classes, no `.uxml` and no Unity elements. **An app without its own renderer should use it.** It can also run without a window and give its drawing data to a host (`ui.web`), so Phase 1 checks it first |

So this package is for apps that already draw with their own renderer: games first, then 3D tools and editors.

## Solution

```text
 .uxml + classes ─┐
 input, size, time ┴─> [ UI package ] ──> triangles + letter texture + events
                                               │
                 ThreeBlood add-on <───────────┤ ready: meshes, texture, host input
                        │                      │
                 BloodVolt: Unity names        └──> another renderer: one draw function
```

1. **The package** has the parser, the `.uxml` reader, the tree, the layout, the text, the events and the triangles. It imports no engine and no renderer.
2. **The ThreeBlood add-on** turns the triangles into meshes and reads the input of the ThreeBlood hosts. ThreeBlood has the one pinned copy of the package in `vendor/`, as it does for `blood-3d-formats`.
3. **BloodVolt** gets the package through ThreeBlood, so it has no second copy to update. `src/ui/` keeps only the Unity names: `elements.blood`, `style.blood` and `listeners.blood`.

Proposed calls. Phase 1 fixes the final names:

```blood
// A ThreeBlood app
let hud = UI.new(renderer, "hud.uxml")
hud.on("play", "click", { e => startGame() })
hud.setText("score", "120")

// An app with its own renderer, in each frame
let frame = ui.frame(Input { width, height, scale, time, pointers, keys })
if frame.changed { upload(frame) }
for batch in frame.batches { draw(batch) }
```

Rules that keep the consumer's work small:

- **Defaults for all:** the font, the scale, the focus keys and the gamepad work without settings.
- **A still screen costs nothing.** `frame` says what changed, down to the range of vertices, so the partial uploads of today stay.
- **A wrong class stops the build** with the file, the line and the nearest name, also in ThreeBlood.
- **The package brings its C libraries** for each target. The consumer compiles no C code.

## Non-Goals

- New elements, new classes or Tailwind 4 names. This PRD moves code. The version 4 names are a small change of their own.
- Web pages, and apps without a renderer.
- The Canvas and `RectTransform` of Unity.
- The text field of [PRD-039](PRD-039-touch-controls.md).

## Acceptance Criteria

- [ ] AC-1 [local] A BloodVolt game with a UI needs no change, and its screens are the same. — proof: `node test/ui.mjs` with all its parts, also `pictures`, in the browser and on Linux — Evidence: pending.
- [ ] AC-2 [local] A ThreeBlood example shows a `.uxml` menu, and a click on its button calls the app, in the browser and on Linux. Its UI code has at most 10 lines. — proof: a new `test/ui.mjs` in ThreeBlood — Evidence: pending.
- [ ] AC-3 [local] A program without ThreeBlood and without BloodVolt gets the boxes of the 10 reference screens within 1 pixel, and its own draw function shows one of them. — proof: the test of the new repository, with `test/golden/ui/tailwind.json` — Evidence: pending.
- [ ] AC-4 [local] A misspelled class stops the build of a ThreeBlood app with the file, the line and a suggestion. — proof: the `check` part of the ThreeBlood test — Evidence: pending.
- [ ] AC-5 [local] The UI is not slower than on `main` in three alternating pairs, and a still screen uploads 0 bytes. — proof: `tools/speed-gate --round ui` and `node test/ui.mjs still` — Evidence: pending.

## Blocked on

- The run on macOS and iOS — unblocked by a Mac, or by paid GitHub jobs.
- The name and the public release of the new repository — unblocked by João. The proposal is `blood-game-ui`, private at first. `blood-ui` is taken on GitHub, and `ui` is the name of the Blood package.

## Integration Ledger

| Capability | Reachable consumer | Replaces / disposition | Evidence |
|---|---|---|---|
| UI package | `src/player.blood:37` → `uiFrame` → the package | The engine-free part of `src/ui/` moves. No copy stays | AC-1, AC-3 |
| ThreeBlood add-on | The frame of a ThreeBlood app → add-on → the package | Takes the mesh code of `src/ui/draw.blood`. BloodVolt calls it too | AC-1, AC-2 |
| Class check | `tools/lower/build` in both projects | Reads the parser from the pinned package | AC-4 |
| Yoga and font libraries | `tools/libraries`, `tools/package` | They come from the package | AC-1, AC-3 |

## Decisions

- 2027-01-02 (João): a complete UI package, and not only the class parser.
- 2027-01-02 (João): ThreeBlood gets it too. It is an add-on beside the Three.js names, because Three.js has no such API.
- 2027-01-02 (agent): cut inside BloodVolt first, and make the new repository after that. The existing tests then prove the cut before a second project depends on it.
- 2027-01-02 (agent): Tailwind stays at 3.4, so the reference results stay valid.

## Execution Phases

#### Phase 1: The UI runs without `UnityEngine`, inside this repository
**Status:** NOT STARTED
**Files:** a new package folder, `src/ui/`, `src/canvas/draw.blood`, `tools/workspace`, `tools/lower/build`, `test/language.mjs`
**Implementation:**
1. Check `pkg/ui` without a window as the base: one reference screen, its boxes and its speed. Write the result under Decisions. Continue with our code unless `pkg/ui` gives the same boxes at the same speed.
2. Move the parser, the `.uxml` reader, the tree, the text, the events and the triangles to the folder.
3. Replace the reads of `Screen`, `Time` and `inputState` with one input value for each frame.
4. Keep script ownership out: a listener has an owner number, and the engine answers if that owner is alive.
5. Move the clip code to the package. The Canvas uses it from there.
6. Measure the speed here. Stop and ask João if it is slower.
- [ ] The package has no `UnityEngine` and no `three` name, and the UI tests pass on it — proof: `node test/ui.mjs`, `tools/speed-gate --round ui` — covers AC-1, AC-5.

#### Phase 2: ThreeBlood shows a screen with one line
**Status:** NOT STARTED
**Files:** the new repository, and in ThreeBlood `vendor/`, `src/addons/`, `tools/lower/`, `test/ui.mjs` and one example. Here: `tools/threeblood.version`, `src/ui/`
**Implementation:**
1. Make the repository from the folder, with the licenses of Yoga, stb, Inter and Tailwind.
2. Copy it into ThreeBlood with the commit in its README, and write the add-on.
3. Release ThreeBlood, pin that version here as its own change, and delete the folder of Phase 1 and the mesh code.
- [ ] The ThreeBlood example works, and BloodVolt uses the same copy — proof: `node test/ui.mjs` in both projects — covers AC-1, AC-2, AC-4.

#### Phase 3: Another renderer can use it
**Status:** NOT STARTED
**Files:** the new repository: one example, its test and the README
**Implementation:** write a small example with its own draw function, and a README. The README opens with the reason, then shows the example: "**AIs already know Tailwind. Now they can build your game UI with it.** Write a screen with Tailwind classes, and get triangles for your own renderer. No browser and no CSS." After that it gives the supporting reasons of [Why this exists](#why-this-exists), each with its proof. It also says when `pkg/ui` or `blood-tailwind` is the better choice.
- [ ] The example builds from a clean clone and passes its test — proof: the test command of the new repository — covers AC-3.

## Risks

- **Duplicate work:** `pkg/ui` of Blood is larger and maintained by others. If it passes the check of Phase 1, only the classes, the `.uxml` reader and the Unity names stay ours.
- **C libraries in a package:** it is not proven that a Blood package can bring Yoga for each target without work for the consumer. Phase 1 tries it first.
- **Listeners:** the build makes a call for each script method (`tools/lower`). ThreeBlood apps have no such scripts, so they use a function or a lambda.
- **Open UI work:** PRD-039 edits the same files. Merge one of them before the other starts.
