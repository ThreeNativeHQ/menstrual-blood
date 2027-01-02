# PRD-016 — Canvas, RectTransform and text

**Status:** DONE. Review round 2 done: scene 16 matches Unity and scenes 0–28 were audited, SortingGroup keys sort groups as units, nested canvases inherit mode/camera and group alpha, moving masks use uniforms, sprite runs merge across orders unless another renderer sits between, and use_font retries after a bad file. João ordered this PRD on 2026-12-30, after v1 was finished; the "AFTER V1" text and the v1 decision below are history
**Priority:** P2 — Menus and a HUD need it.
**Complexity:** 6 (MEDIUM)
**Owner:** João
**Depends on:** PRD-009
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-016.md)

## Context

The engine has no user interface.

## Solution

- `RectTransform` layout with anchors, pivots and offsets. `Canvas` in its three modes, `CanvasGroup`, `CanvasRenderer`, `RectTransformUtility`.
- `Font`, `TextGenerator`, `TextMesh` with a free font. Link `stb_truetype` (github.com/nothings/stb, commit `2186693`, MIT or public domain, 56 KB for Wasm) for glyph metrics and images, as PRD-023 links Box3D, with no call to the host. In a test its advances equal FreeType in 6,110 of 6,110 cases after rounding to 26.6 first and then `(a + 32) >> 6`. It has no safety checks for broken fonts, so load only fonts that ship with the app. Compare glyph pixels and kerning with Unity first, because nobody has done that yet. `stb_rect_pack` can pack the glyph atlas.

**Files this lane owns:** `src/canvas/`, `test/canvas.mjs`, `test/canvas/`, `test/golden/canvas/`, `api/unity/checked/016.txt`

**Not in this PRD:** The uGUI package (`Button`, `Image`) and UI Toolkit. They come after v1.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 016` — Evidence: "PRD-016 is complete", 252 members: 175 compared with Unity in `test/canvas.mjs`, 77 differs lines with a written reason in `api/unity/checked/016.txt` (OS fonts, `Span` corners, atlas UVs, `char`/enum spellings, pop material, canvas layer ids, default TextMesh font).
- [x] AC-2 [local] 40 layouts at 3 screen sizes have the Unity corners within 0.01 units. — proof: `node test/canvas.mjs` — Evidence: `ok 2 - AC-2: 40 layouts at 3 sizes match Unity corners within 0.01` (120 `sWxH.lN` keys of `test/golden/canvas/values.json`, worst corner difference 0.00023 at `s1920x1080.l7`).
- [x] AC-3 [local] 8 pictures of canvases match Unity on 99% of the pixels within 8 levels, text excluded. — proof: `node test/canvas.mjs` — Evidence: 27 pictures now (scenes 0–7, 9–13, 15–28), browser and Linux give the same numbers, worst 0.99828 (scene 10 soft clip), all ≥ 99%; scene 14 is engine-only (overlay not in a camera target), scene 8 is the still-canvas test. The Unity pictures come from a Linux player of the oracle cases (`test/canvas/unity/Pictures.cs`).
- [x] AC-4 [local] A still canvas makes no new vertices. — proof: `node test/canvas.mjs` — Evidence: scene 8, five measured frames after five warm-up frames: `bytes 0, buffers 0, draws 5` on every frame: no upload and no new buffer, and the canvas is still drawn.

## Decisions

- v1 is 3D only (João, 2026-12-29). Sprites were finished with PRD-009 and stay. Canvas, `RectTransform`, fonts, text, `SortingGroup` and `SpriteMask` come after v1, so v1 has no text API. This PRD was ordered on 2026-12-30, after v1 was finished: the text above is history.
- `RectTransform` is component 81 beside the Transform of the GameObject, like the other Unity components. Its data holds the anchors, the pivot, the size and the anchored position; the Transform holds the place of the pivot, which the layout writes. A Transform that the game moved keeps its place and becomes the new anchored position.
- `SortingGroup` is component 108 (the table in `tools/lower/hierarchy.mjs`), because `UnityEngine.Rendering` types were not in the table before.
- Fonts come from `assets/Resources` (`.ttf` or `.otf`, kind 5 in `src/assets/resources.blood`). `Font.CreateDynamicFontFromOSFont` and the OS font lists have no operating system fonts in the browser or the Linux player: they differ (see `api/unity/checked/016.txt`). A new `TextMesh` has a font named `LegacyRuntime.ttf` as in Unity, without glyph data: the engine ships no built-in font, so a text on the default font draws nothing until a font from the app is set.
- The font bytes are drawn with stb_truetype in `tools/codecs/font.c`, linked as the other C code of `tools/codecs` is. Glyph advances equal Unity's at 16, 21 and 32 pixels (rounded to whole pixels); the line box (`height`, `leading`, line step, top y), best-fit size, characters and lines match Unity's numbers for the cases of `test/canvas/unity/Text.cs`. The atlas packing (UVs) differs and is a `differs` line.
- A canvas that did not change is not built again: every setter of a canvas, a canvas group, a canvas renderer, a rect transform and a text mesh sets the dirty flag, and so does a moved Transform of a canvas element (`canvasMoved` in `src/core/transform.blood`).
- Canvas drawing is straight alpha in linear space: the `CanvasRenderer` tint RGB comes from its colour, its alpha is `d.alpha` (`SetColor` also sets alpha, as Unity's `GetColor` reads it), a material colour multiplies, and vertex colours are linearized unless `vertexColorAlwaysGammaSpace` is set.
- Unity's batch editor draws no canvas in play mode, neither through the player loop nor through `Camera.Render`. The pictures therefore come from a Linux player of the oracle cases: `tools/oracle/project/Assets/Oracle.cs` gained `Grab` (reads a camera's target texture after three frames) and `BuildPlayer` (builds the Linux player with the cases and keeps the `Sprites/Default` and `UI/Default` shaders in `Resources`, because a shader only named by `Shader.Find` is stripped from a player). `CanvasRenderer.onRequestRebuild` exists only in the editor, so its case in `CanvasValues.cs` is inside `#if UNITY_EDITOR`. Unity ignores `SetMaterial` at an index past `materialCount`, so `Pictures.cs` sets `materialCount = 1` first.

## Execution Phases

#### Phase 1: Layout and drawing

**Status:** DONE
**Implementation:** `RectTransform`, `Canvas`.

- [x] Corners equal Unity — covers AC-2, AC-3, AC-4.

#### Phase 2: Text

**Status:** DONE
**Implementation:** Fonts and text.

- [x] The work list is complete — covers AC-1.
