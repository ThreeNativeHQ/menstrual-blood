# PRD-059 — The game UI is a package that any Blood renderer can use

**Status:** NOT STARTED
**Priority:** P2 — the UI works only inside BloodVolt today, and ThreeBlood has no UI (AC-2).
**Complexity:** 9 (HIGH)
**Owner:** João
**Depends on:** PRD-037, PRD-038, PRD-039
**Release:** [v0.4.0](../../releases/v0.4.0.md)
**Lane:** Opus 5.6 high, branch `ui-package`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## TLDR

One package does the UI work. An app gives it a `.uxml` file with Tailwind classes and gets triangles back. **Phase 1 decides first if we build it from our code or on a project that exists.**

| Consumer | Its work (the goal, not proven) |
|---|---|
| A BloodVolt game | Nothing. The same files and the same Unity names |
| A ThreeBlood app | At most 10 lines for a screen with a button |
| An app with its own renderer | Send the input, draw a few batches with one documented shader, upload the letter texture and its own images |

## Why this exists

**AIs already know Tailwind.** An AI can write a game screen from memory, without a new API to learn (João, 2027-01-02). That is the main reason. The others support it:

| Reason | Evidence |
|---|---|
| **An AI can correct its own mistake.** A wrong class stops the build with the file, the line and the nearest name | AC-6 of [PRD-037](../done/PRD-037-game-ui.md) |
| **It looks like Tailwind without a browser**, on the web and native | 405 of 405 boxes are within 1 pixel of Tailwind in Chromium (PRD-037, AC-5) |
| **It is cheap in a game.** A still screen uploads nothing | 0 bytes in 60 still frames (PRD-037, AC-8) |

On 2027-01-02, four models wrote seven menus with Tailwind classes in `.uxml` without our documentation. Five files used version 3 names. The two of Opus 5.6 used version 4 names, which our build rejects. The files were not kept, so this is a hint and not proof.

These are not reasons: "Blood has no UI toolkit" and "no Blood UI works with any renderer". Both exist.

## Context

João, 2027-01-02: move the Tailwind port to its own package and repository, and use it in ThreeBlood too. "It should be a more complete solution." "Any architecture that would give any consumer as little work as possible, UI related."

### What exists already

| Project | What it does | What it lacks for us |
|---|---|---|
| [hematite](https://github.com/Morphexe/hematite) (MIT) | **The closest one.** Game UI for any renderer: layout, input, a command buffer and a letter atlas | It takes HTML and CSS. No Tailwind classes, no Unity elements. Its README says that it is early, developed on Windows and tested on Linux. The browser is not checked |
| `pkg/ui` of Blood | A complete toolkit. It can also run without a window and give its drawing data to a host (`ui.web`) | No Tailwind classes, no `.uxml`, no Unity elements. In the browser, its JavaScript draws the text |
| [blood-tailwind](https://github.com/jamesward/blood-tailwind) (Apache 2.0) | Makes CSS text from Tailwind 4 classes | No layout and no drawing. Not tried with hematite, and it gives Tailwind 4 |

An app without its own renderer should use `pkg/ui`, and a web page should use `blood-tailwind`.

### What our code needs from the engine

Read in the code on 2027-01-02. Count again after PRD-039 merges.

- **Size:** `tailwind.blood` (795 lines) uses only `std`. The tree, drawing, events, `.uxml` reader and text are about 2,900 lines in the namespace `UnityEngine`.
- **Events call the Unity elements:** `UIElements.EventBase`, `Component`, `uiClick`, `Toggle`, `Slider` and `SliderInt` (`events.blood:41`, `:216-290`). The tree frees `ChangeList` and `UnityEvent` values (`tree.blood:271-276`).
- **One global state:** `stateRoot(37)` (`tree.blood:178-188`). Two screens of two owners are not possible.
- **Engine reads:** `Screen`, `Time`, `inputState`, `KeyCode`, the axes `Submit` and `Cancel`, `uiDocuments`, the panel settings and `componentCount(109)`.
- **Shared with the Canvas:** the clip code and the overlay scene (`src/canvas/draw.blood`), `textCode`, and the font functions of `tools/codecs/font.c`.
- **A special shader:** the color is packed in the `z` of each vertex (`draw.blood:96`, `:951`). Each image has its own texture, so there are several batches.
- **Fonts:** `tools/resources` writes them into `src/ui/fonts.blood` only when a game uses the UI. Without that step there is no text.
- **Class check:** it is in `tools/lower/main.blood`. At run time, a wrong class is ignored without a message.
- **C libraries:** `tools/link-c` adds Yoga and the font functions to the private `std` of one build. ThreeBlood has no such step for them.

## Solution

```text
 .uxml + classes ─┐
 input, size, time ┴─> [ UI package ] ──> batches + letter texture + events
                                               │
                 ThreeBlood add-on <───────────┤ ready: meshes, shader, host input
                        │                      │
                 BloodVolt: Unity names        └──> another renderer: one draw function
```

1. **The package** has the class parser and its checker, the `.uxml` reader, the tree, the layout, the text, the events, the triangles and the font. It imports no engine and no renderer. The caller owns the state.
2. **The direction turns around.** The package reports events and changes, and `src/ui/` calls the Unity types from them.
3. **The ThreeBlood add-on** makes meshes from the batches and reads the input of the ThreeBlood hosts. Its names follow Three.js, for example `addEventListener`.
4. **BloodVolt** keeps only the Unity names in `src/ui/`. It gets the package through the pinned ThreeBlood, so there is one copy.
5. **All UI work of PRD-039 moves too**, with text input and a "show the keyboard" output.
6. **An app without a UI pays nothing:** no font, no UI code and no Yoga.

Phase 1 fixes the names of the calls. This PRD proposes none, because the listener form is not proven in the compiler.

## Non-Goals

- New elements, new classes or Tailwind 4 names. The version 4 names are a small change of their own.
- Web pages, and apps without a renderer.
- The Canvas and `RectTransform` of Unity.

## Acceptance Criteria

- [ ] AC-1 [local] A BloodVolt game with a UI needs no change. Its pictures equal those of `main` pixel for pixel, and its input works in the browser, on Linux and on Android. — proof: `node test/ui.mjs`, `ui-input.mjs`, `canvas.mjs`, `language.mjs` and `forms.mjs`, then `node test/cli.mjs package`, `clean` and `export`, with no changed assertion. Pictures: `UI_SHEETS=<folder> node test/ui.mjs pictures` on `main` and on the branch, and `cmp` finds no different PNG. Run `main` two times first, to show that its files are stable. Systems: `test/platforms/build <target> out ui`, then `node test/platforms.mjs ui <target> out pictures` for `linux-x64` and `android-arm64`, and `node test/platforms.mjs ui web out pictures` — Evidence: pending.
- [ ] AC-2 [local] A ThreeBlood example shows a `.uxml` menu that matches its reference picture. A real mouse click and a real tap through the host call the app, in the browser and on Linux. All its UI lines, with frame and resize, are at most 10. — proof: a new `test/ui.mjs` in ThreeBlood — Evidence: pending.
- [ ] AC-3 [local] A program that depends only on the package gets the boxes of all screens of `test/golden/ui/tailwind.json` within 1 pixel. The pictures of its own draw function pass `test/ui/compare.mjs` for `hud` and `shapes`. — proof: the test of the package — Evidence: pending.
- [ ] AC-4 [local] A wrong class and an unknown element stop the build of a ThreeBlood app, and the program of AC-3 gets them as a message. Each has the file, the line and the nearest name. — proof: the `check` part of both tests — Evidence: pending.
- [ ] AC-5 [local] CPU p50 and GPU p50 of the `ui` case are not above `main` in three alternating pairs, and a still screen uploads 0 bytes. The comparison with Unity is not part of this. — proof: in a checkout of `main` and in the branch, in turn, three times: delete `docs/performance/rows/blood-player-ui-*.json`, because the tool skips a case that has rows. Then run `tools/speed-gate blood ui --runs 1` and record the p50 values of the new row. Do not commit these rows. After that, `node test/ui.mjs still` — Evidence: pending.
- [ ] AC-6 [local] A BloodVolt game and a ThreeBlood app without a UI grow by at most 1%. — proof: `node test/ui.mjs unused`, and the size of `app.wasm` of both before and after — Evidence: pending.

## Blocked on

- The run on macOS and iOS — unblocked by a Mac, or by paid GitHub jobs.
- The name of the new repository and its public release — unblocked by João. The proposal is `blood-game-ui`. The UI code is public already in this repository.
- The ThreeBlood release that has the add-on — unblocked by João.

## Integration Ledger

| Capability | Reachable consumer | Replaces / disposition | Evidence |
|---|---|---|---|
| UI package | `src/player.blood:37` → `uiFrame` → the package | The engine-free part of `src/ui/` moves. No copy stays | AC-1, AC-3 |
| ThreeBlood add-on | The frame of a ThreeBlood app → add-on → the package | Takes the mesh code of `src/ui/draw.blood`. BloodVolt calls it too | AC-1, AC-2 |
| Class and element check | `tools/lower` in both projects → the checker of the package | The check in `tools/lower/main.blood` moves | AC-4 |
| Yoga, font functions, fonts | `tools/libraries`, `tools/package`, `tools/resources`, and the build tools of ThreeBlood | Phase 1 decides who owns `font.c`, because the Canvas uses it too | AC-1, AC-6 |

## Decisions

- 2027-01-02 (João): a complete UI package, and not only the class parser.
- 2027-01-02 (João): ThreeBlood gets it too. It is an add-on, because Three.js has no such API.
- 2027-01-02 (João): the plan stays open for a later release. The agent chose v0.4.0, after PRD-039, because both change the same files.
- 2027-01-02 (agent): cut inside BloodVolt first, and make the new repository after that. The existing tests then prove the cut.
- 2027-01-02 (agent): Tailwind stays at 3.4, so the reference results stay valid.
- 2027-01-02 (judge, fresh agent): rejected the first text. This text has the changes: real proofs for AC-1 and AC-5, the couplings, the C libraries, AC-6, and hematite. The judge then approved it with four corrections to the proofs and to the check of Phase 1, and they are in this text.

## Execution Phases

#### Phase 1: Decide what to build on
**Status:** NOT STARTED
**Files:** none that stay. Spikes outside the engines, and the results in this PRD
**Implementation:** at most one day for each step.
1. **Base:** port the reference screen `mainmenu` by hand to hematite and to `pkg/ui`, with the values of Tailwind 3.4. Draw it in the browser and on Linux. One of them becomes the base only if all of these are true:
   - All boxes are within 1 pixel of `test/golden/ui/tailwind.json`.
   - The text comes out as triangles and a letter atlas. JavaScript draws no text.
   - The CPU time for one changed label is not above that of our code on the same screen, measured in the same way.
   - The Unity names are still possible on it.
2. **C libraries:** a clean program depends on a package with Yoga and `font.c`, and builds for the browser, Linux, Windows and Android. Record each line that the consumer adds. More than one dependency line: stop and ask João.
3. **Listeners:** a compiler example shows which form works, a function or a lambda that holds a value.
- [ ] The base, the owner of `font.c`, the listener form and the public names are under Decisions, each with its measured result — proof: the spike commands and results in this PRD — covers the risks of AC-2, AC-3 and AC-5.

#### Phase 2: The UI runs without `UnityEngine`, inside this repository
**Status:** NOT STARTED
**Files:** a new package folder, `src/ui/`, `src/canvas/`, `tools/workspace`, `tools/lower/`, `tools/resources`, `tools/libraries`, `tools/package`, `test/`
**Implementation:** these steps are for our own code as the base. With another base, rewrite this phase first.
1. Write the program of AC-3 first. It shapes the interface before ThreeBlood does.
2. Turn the calls to the Unity elements around, and give the state to the caller.
3. Replace the engine reads with one input value for each frame: pointers, wheel, keys, gamepad, text, size, scale, safe area and time.
4. Move the code, the checker and the font. The Canvas uses the clip code from the package.
5. Measure the speed. If it is slower, stop and ask João.
- [ ] The program of AC-3 builds with the package as its only dependency, and BloodVolt passes its tests on the same code — proof: the commands of AC-1, AC-3 and AC-5 — covers AC-1, AC-3, AC-5.

#### Phase 3: Its own repository, and ThreeBlood shows a screen
**Status:** NOT STARTED
**Files:** the new repository. In ThreeBlood: `vendor/`, the add-on, `tools/workspace`, `tools/web/build`, `tools/native/build`, `tools/package`, `tools/lower/`, one example and its test. Here: `tools/threeblood.version`, `src/ui/`
**Implementation:**
1. Write a PRD in ThreeBlood for its part, with a line in its release file. The work there follows its rules.
2. Make the repository from the folder, with the licenses of Yoga, stb, Inter and Tailwind.
3. Write its README. It opens with the reason: "**AIs already know Tailwind. Now they can build your game UI with it.**" Then it shows the program of AC-3, the supporting reasons with their proof, and when hematite, `pkg/ui` or `blood-tailwind` is the better choice.
4. Copy the package into ThreeBlood with its commit, and write the add-on.
5. After the ThreeBlood release, pin it here as its own change, with the pictures and the benchmarks before and after. Then use the add-on here, and delete the folder of Phase 2 and the mesh code.
- [ ] The ThreeBlood example works, and BloodVolt uses the same copy — proof: the commands of AC-1, AC-2, AC-4 and AC-6 — covers AC-1, AC-2, AC-4, AC-6.

## Risks

- **Duplicate work:** hematite with Tailwind classes could reach the same goal with less code of ours. Phase 1 answers this before anything moves.
- **Large change to working code:** BloodVolt games gain nothing directly, so AC-1 and AC-5 stop a worse result.
- **A new ThreeBlood version brings all its other changes too**, for example a new Blood compiler.
