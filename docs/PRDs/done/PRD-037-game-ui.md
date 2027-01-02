# PRD-037 — A HUD from a UXML file with Tailwind classes

**Status:** DONE
**Priority:** P2 — A game had no buttons and no menu before this.
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** PRD-016, PRD-012, PRD-032. PRD-036 merges first, because it edits `tools/workspace` too. PRD-035 follows Phase 1, because its Mac download must include Yoga
**Lane:** Opus 5.6 high, branch `game-ui`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

The engine has a Canvas, fonts and `RectTransform`, but no widgets. An AI must be able to write a screen from memory, as short text and without an editor.

```xml
<!-- assets/Resources/menu.uxml -->
<ui:UXML xmlns:ui="UnityEngine.UIElements">
  <ui:VisualElement class="absolute inset-0 flex flex-col items-center justify-center gap-4 p-safe">
    <ui:Label name="score" text="Gems: 0" class="text-3xl font-bold text-white" />
    <ui:Button name="play" text="Play" class="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700" />
  </ui:VisualElement>
</ui:UXML>
```
```rust
let doc = gameObject.AddComponent<UIDocument>()
doc.visualTreeAsset = Resources.Load<VisualTreeAsset>("menu")
doc.rootVisualElement.Q<Button>("play").clicked += this.StartGame
```

Checked on 2026-12-31:

- **Yoga 3.2.1 works with our Wasm SDK.** It adds 64 KB (`-Oz`) or 97 KB (`-O3`), 26 or 31 KB gzipped. Natively, 200 elements with one change take 20 µs (machine load 15).
- **Yoga builds and runs on each system that this PC can build for.** One test program gave the right layout on Linux, with the old toolchain of the Linux download (glibc 2.14 is enough) and on Windows in Wine. For Android it builds and links. For macOS and iOS it is untested.
- **It needs two small changes for the download.** The Debian 10.2 headers in `tools/package` have no `std::bit_cast`, so four lines use `__builtin_bit_cast`. The download has no C++ library, so a file of about 25 lines gives `operator new`, `operator delete` and seven `std` functions.
- **Callbacks look possible.** Blood cannot store a closure that captures `this`. The build already makes a `__dispatch(component, method)` for each script (`tools/lower/scripts.blood:209`), but only for methods without other parameters. Read, not run.
- **Density is ignored today.** Both hosts send the display scale (record 29, word 5), and `screenRecord` does not read it. The browser opens at CSS size (`host/web/gpu/main.js:33`), so a phone page is not sharp.
- **The notch is unknown today.** `Screen.safeArea` is always the full screen (`src/input/screen.blood:10`).
- **The current platform test cannot prove phone UI.** It draws 1280×720 at scale 1 without a window and sends no input.
- **Engine text is 2 to 3 pixels narrower than Chromium at 18 px** in 3 of 5 strings (judge, with Noto Sans).

## Solution

- **API:** Unity names for elements and code. Tailwind 3.4 names and values for classes, because AIs know that version best.
- **Two references:** Unity decides the tree, `Q`, events and styles set in code. Tailwind decides classes and the default look, so a `Button` without classes is plain, as after the Tailwind reset.
- **Elements:** `VisualElement`, `Label`, `Button`, `Image`, `Toggle`, `Slider`, `ScrollView`, plus `UIDocument`, `VisualTreeAsset` and `Q`. All are Copy handles to packed rows.
- **Classes:** flex, gap, spacing, size, position, color, text, border, rounded, opacity, overflow, `hover:` `active:` `focus:` `disabled:`, `sm:` to `xl:`, `p-safe`, and values such as `w-[120px]`. `flex` means a row, as on the web. Each class is parsed once, when it is set.
- **Check at build time:** an unknown class is an error in a `.uxml` file and in a literal `AddToClassList("…")`. The error has the file, the line and the nearest name. To find an element, use `name`. The parser is one Blood file in `tools/lower/` that the build copies into the engine, so the cached build tool is never stale.
- **Drawing:** rounded boxes and borders are triangles with a soft 1-pixel edge, in the overlay pass of `src/canvas/draw.blood`. No new renderer and no new shader.
- **Transparency:** colors blend in linear space, as in Unity and our Canvas. `bg-black/50` over white is therefore lighter than on a web page.
- **Size:** one Tailwind pixel is one density-independent pixel, from the scale that the hosts send. The browser draws at device pixels.
- **Font:** a small Latin font (Inter, OFL license) in two weights. A game can set its own.

## Non-Goals

- `PanelSettings` and `ProgressBar`.
- Text input with the phone keyboard ([PRD-039](../unity-api/PRD-039-touch-controls.md)).
- USS files, CSS grid, transitions, drag and drop.
- UI in the 3D world.
- uGUI and IMGUI.
- Lambdas that capture a local. For a list, one method reads `evt.currentTarget`.
- Input, the notch and the proof on each system. They are [PRD-038](PRD-038-ui-input.md).

## Acceptance Criteria

- [x] AC-1 [local] `+= this.StartGame`, `AddListener(this.StartGame)` and a method with an event parameter reach the right script, and do nothing after it is destroyed. — proof: `node test/ui.mjs listeners` — Evidence: ok. `clicked +=`, `-=`, `AddListener` and `RegisterValueChangedCallback` take a method or a lambda, each script gets its own call, and a destroyed script gets none.
- [x] AC-2 [local] Yoga links for the browser, Linux, Windows and Android, from the clone and from the download, with its license. — proof: `node test/cli.mjs package`, `clean` and `export` — Evidence: 2026-12-31: `package`, `clean` and `export` exit 0. In a clean Debian 12, the browser page and the Linux player that the download builds show a red box at the size that Yoga gives it. The Windows program and `libmain.so` of Android contain the text of Yoga, and `LICENSE-Yoga` is in the web, Linux and Windows folders and in the package.
- [x] AC-3 [local] Labels at all Tailwind sizes, at scale 1 and 3, are sharp and within 1 pixel of the width in Chromium. — proof: `node test/ui.mjs text`, `pictures` and `dense` — Evidence: ok. 130 texts, at most 0.014 pixels from the width in Chromium. At 3 pixels for each point, the 13 sizes have at least 90% of the full pixels of Chromium and bounds within 1 pixel, in the browser and on Linux. At scale 1, the widths are checked for the 13 sizes, and `pictures` compares the ink and the bounds of the 13 sizes with Chromium (`letters-1x`, 96 pictures in all, 0 faults on 2027-01-01). A page at ratio 3 has a canvas of 1170 by 2532 pixels (red: 390 by 844), and a click at (100, 200) arrives at pixel (300, 1931).
- [x] AC-4 [local] Tree, `Q`, class list and styles set in code equal Unity. — proof: `node test/ui.mjs unity` against `tools/oracle/run` — Evidence: ok. 37 of 37 lines of `test/ui/unity/Tree.cs` are equal: tree, `Q`, classes, 15 boxes with styles in code, resolved values, `Slider` and `Toggle` events.
- [x] AC-5 [local] The 10 collected screens at 3 sizes have the boxes of real Tailwind in Chromium within 1 pixel. — proof: `node test/ui.mjs tailwind` — Evidence: ok. 405 of 405 boxes of 10 screens at 1280x720, 1920x1080 and 390x844.
- [x] AC-6 [local] A misspelled class in UXML and one in Blood code each stop the build with file, line and a suggestion. — proof: `node test/ui.mjs check` — Evidence: ok. `text-slate-20` in hud.uxml:2:28 and `hiden` in main.blood each stop the build with the place and the nearest class. The corrected files build.
- [x] AC-7 [local] In the browser and on Linux, 99% of the pixels inside each UI box are within 8 levels and no pixel is wrong (a color that no neighbor has in the other picture), text excluded. The ink of each text has the same bounds within 1 pixel and the same amount within 10%. Opaque screens are compared with Chromium, translucent ones with Unity. The test also writes one sheet for each screen: reference, ours, difference (text included), for a person to look at. — proof: `node test/ui.mjs pictures` — Evidence: ok. 11 screens, 88 pictures, 0 faults in the browser and on Linux. `node test/ui.mjs compare`: five damaged pictures fail.
- [x] AC-8 [local] A still UI uploads 0 bytes and builds nothing. — proof: `node test/ui.mjs still` — Evidence: ok. 60 still frames: 0 bytes and 0 builds. One changed text: 6,432 bytes and 1 build (4,199,872 bytes before only new letters went to the atlas), with the same picture as a full upload.
- [x] AC-9 [local] 200 elements with one changed label in each frame take at most half the CPU time of the Unity release player. — proof: `tools/speed-gate`, new case — Evidence: ok. `tools/speed-gate --round ui` on 7a145ce, 2027-01-01, 3 quiet runs for each engine on cores 6-11,18-23: CPU p50 0.0918 ms against 0.2350 ms, 2.56x, runs at most 1% apart. **The GPU takes longer: p50 0.174 ms against 0.152 ms (15% more).** The tool prints `MISSED` for its GPU rule of drawn cases. This criterion is about CPU time only.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| UI screen | `UIDocument.visualTreeAsset` → `src/ui/` → overlay pass in `Player.frame` | New. Reuses the fonts and the overlay scene of `src/canvas/` | AC-4, AC-5, AC-7 |
| `.uxml` file | `Resources.Load<VisualTreeAsset>` → `src/assets/resources.blood` | New file kind | AC-5 |
| Script method as a listener | `tools/lower` → `__dispatch` of the script | Extends `UnityEvent.bind` | AC-1 |
| Class check | `tools/lower/build` | New build error | AC-6 |
| Yoga | `tools/libraries`, `tools/package` | New library | AC-2 |

## Decisions

- 2026-12-31 (João): UI Toolkit elements with Tailwind classes. The [charter](../../../CHARTER.md) has the exception for class names.
- 2026-12-31 (João): a `UIDocument` works without `PanelSettings`. In Unity it shows nothing. There is no editor here to make that asset.
- 2026-12-31 (João): it must work on Linux, Windows, macOS, iPhone and Android. The `platforms` workflow is the proof for macOS and iOS.
- 2026-12-31 (judge, Opus 5.6 high): approved with changes. This text has the changes.
- 2026-12-31 (João): "find a way to verify that we're achieving the same results as the APIs you're targeting, visually". The proof of AC-7 writes a sheet for each screen with the picture of the real API, ours, and the difference. Real Tailwind in Chromium is the reference for classes. The Unity Editor (`tools/oracle/run`) is the reference for elements and for styles set in code.
- 2026-12-31 (João): "write tests to ensure this parity, check pixels, etc." Each sheet is also a test that fails. `node test/ui.mjs compare` proves that the comparison rejects five damaged pictures. The share of 99% alone accepts a button with square corners (99.3%), so AC-7 has the rule for wrong pixels too.
- 2026-12-31 (agent): How AC-7 judges a pixel. A browser mixes sRGB colors, and Unity and this engine mix linear ones. So each screen has two references without text: opaque colors in Chromium (`bg-black/50` becomes `bg-black`), with shadows and gradients, and the real translucent colors in UI Toolkit. The 99% counts all pixels except those between two colors, because Chromium and Unity also differ there. The rule for wrong pixels judges those. Against Chromium it allows the other mix and 0.3 more cover on a thin curved line. The five damaged pictures still fail under this rule. An eleventh screen, `shapes`, has each shadow, gradient, ring and border.
- 2026-12-31 (agent): Known limit. When fixed-width boxes with different borders do not fit in a row, Yoga shrinks them by their full width, and CSS by their width without borders. They differ by some pixels.
- 2027-01-01 (agent, after the review): a page draws each pixel of the screen, as Unity does by default. A phone with 3 pixels for each point shades 9 times the pixels of a page before this PRD. A `Canvas` with a constant pixel size is 3 times smaller there, as in Unity.
- 2027-01-01 (agent, after the review): `Instantiate` gives each clone its own `UnityEvent`, without the listeners that code added. The event is a handle since AC-1, and all clones had the same one.
- 2027-01-01 (agent, after the review): known limit. An element that is removed keeps its memory, because a script can add it again. `docs/ui.md` tells to change a text and not to make a new element each second.
- 2027-01-01 (agent, after the second review): known limit. A copy of an object with a `UnityEvent` keeps the memory of its event after `Destroy`, because two scripts can hold the same event.
- 2027-01-01 (agent): a game that does not use the UI has none of its code (`uiUsed` in `src/ui/fonts.blood`). Before, the sample game was 4.2% larger in the browser.
- 2026-12-31 (agent): the reference has true text widths (`geometricPrecision`). Chromium on Linux rounds each letter to a whole pixel (160 instead of 154.5 at 12 px), other systems do not. So the letters of a UI text advance by fractions of a pixel.

- 2027-01-01 (coordinating session): AC-9 is ticked on CPU time. The GPU miss is written openly, `ui` stays in the drawn cases and the GPU rule stays.
- 2027-01-01 (agent): Open point. The GPU draws the 200 elements in 0.174 ms against 0.152 ms of Unity, so `tools/speed-gate` still says `MISSED` for this case.
- 2027-01-01 (review 1 of PR 6): three faults are fixed, each with a test that was red first. A screen that is replaced, off or destroyed is freed at the end of the frame (`node test/ui.mjs unity`: 200 replacements keep the same rows, Yoga nodes and listener lists). A background that is removed from an `Image` goes (`node test/ui.mjs changes`). `overflow-hidden` also cuts the text of its own element (`node test/ui.mjs pictures`, the screen `clip`: 728 wrong pixels before).
- 2027-01-01 (agent): Unity gives a document a new root each time an asset is assigned, also the same asset (measured with `tools/oracle/run`), so this engine does too. Known limit: a script that holds an element of the old screen reads it as empty and cannot move it to the new screen. Unity keeps that element as it was.
- 2027-01-01 (review 2 of PR 6): three faults are fixed, each with a test that was red first. An old handle reaches only row 0, which is made blank at each use, so `Q`, a text, a class, a child and a listener change nothing (`node test/ui.mjs unity`). The bar of a hidden scroll view goes (`node test/ui.mjs changes`). The class check reads class attributes and class list calls only, with both quotes (`node test/ui.mjs check`).
- 2027-01-01 (review 2): each use of a handle from a script goes through `uiRow`. The uses of `uiAt` are for handles that the tree holds: `uiReap`, `uiFree`, `uiDetach`, `uiInsert` (after `uiRow`), `find` (after `uiRow` in `Q`), `uiClone` (a new element), the style, layout and draw passes, and `uiUpdate` (after its own generation check).
- 2027-01-01 (review 3 of PR 6): the class check of Blood code walks the parsed calls, also with `className:` (`node test/ui.mjs check`). A class list over two lines keeps each class (`node test/ui.mjs unity`: the box was 800x0, and it is 96x40). Known limit: a game with its own function of one of these four names gets no check of that name.
- 2027-01-01 (review 4 of PR 6): the class check reads `className` only, and only a whole text literal (`node test/ui.mjs check`). An old handle allocates nothing, and a remove or a click only looks (`node test/ui.mjs unity`: 200 screen changes with 2000 `clicked -=` and 4000 callbacks each keep the same memory).
- 2027-01-01 (review 4): each allocation in `src/ui`, who frees it, and an old handle.
  - The row and Yoga node of an element: `uiFree` frees them with its screen. An element that no screen holds keeps its row (known limit). An old handle makes none. `CloneTree` into an old element does nothing.
  - The event of a button and the callback list of a toggle or slider: `uiFree`. An old handle makes none.
  - Classes, inline values and children of a row: they go with the row. Row 0 is never written.
  - The lists `touched`, `stale` and `dead`: emptied in the same frame. `free`: at most one entry per row. The `gen` of a row only counts.
  - Meshes, materials and geometry: `uiBuild` disposes them when a batch goes or changes. An old handle draws nothing.
  - The atlas texture: one for the game, used again. Fonts and the `Ui` state: one for the game.
  - A parsed `.uxml` tree: one per loaded file, held by the asset. Handles do not make them.
- 2027-01-01 (review 5 of PR 6): a script reads a row through `uiRow` and changes it through `uiChange` (or asks `gone` first), which does nothing for an old element. `node test/ui.mjs unity` calls each public changing function on old elements for 60 idle frames: no build, no upload (a build counts both), no new row, Yoga node or listener, and the same memory. Before the fix it built 60 times. It also fails when a public setter has no line in it. The current screen gets no work, so its picture stays.
- 2027-01-01 (review 6 of PR 6): a setter compares before it writes, so that a HUD that sets its values in Update builds nothing. `node test/ui.mjs unity` calls each changing function on an element of the screen with the value that it has already, in 60 frames: no build. Red before the fix for nine calls (toggle, slider, image, and `Add` or `Insert` of a child that is in that place). `Image.image` also compares the size of the texture, which `Texture2D.LoadImage` changes in place (review 7). The same calls run a second time on elements with a child and on hidden elements, where a function can return early (review 8: an `Image` with a child built in each frame). Left out, because each call is a new change: `MarkDirtyRepaint`, `ToggleInClassList`, `CloneTree`, `RemoveAt`.
- 2027-01-01 (agent): The fixes run in a steady frame (each handle now has a generation, and the patch of a label checks `overflow-hidden`), so the CPU result of AC-9 is measured again.

## Execution Phases

#### Phase 1: The four risks

**Status:** DONE
**Files:** `tools/lower/`, `tools/yoga/`, `tools/libraries`, `tools/workspace`, `tools/package`, `src/state.blood` (64 slots), `src/input/screen.blood`. First, collect 10 menus and HUDs from agents that get no documentation. They choose the classes and become the test screens.

- [x] Listeners, Yoga, text and density work in small programs — covers AC-1, AC-2, AC-3.

#### Phase 2: Tree, classes and layout

**Status:** DONE
**Files:** `src/ui/`, `src/assets/resources.blood`, `tools/lower/` (bare `UIElements` names)

- [x] The collected screens have the boxes of Tailwind — covers AC-4, AC-5, AC-6.

#### Phase 3: Drawing and speed

**Status:** DONE
**Files:** `src/ui/draw.blood`, `src/canvas/draw.blood`, `src/player.blood`, `examples/ui/`

- [x] `examples/ui` draws its screens in the browser and on Linux — covers AC-7, AC-8, AC-9.
