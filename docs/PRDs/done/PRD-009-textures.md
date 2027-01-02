# PRD-009 — Textures, render textures and sprites

**Status:** DONE
**Priority:** P1 — Materials and 2D games need them.
**Complexity:** 5 (MEDIUM)
**Owner:** João
**Depends on:** PRD-006
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-009.md)

## Context

ThreeBlood loads and uploads textures. The Unity types do not exist.

## Solution

- `Texture2D` with formats, mipmaps, `SetPixels`, `GetPixels`, `Apply`, `ReadPixels`, `LoadImage`, `EncodeToPNG`. `Cubemap`, `Texture3D`, `Texture2DArray`.
- `RenderTexture` with descriptors, depth, anti-aliasing, `GetTemporary` and `active`. Rows start at the bottom, as in Unity.
- `Sprite` and `SpriteRenderer`: rectangles, pivots, borders, sliced and tiled modes, sorting layers and orders, masks.

**Files this lane owns:** `src/textures/`, `test/textures.mjs`, `test/textures/`, `test/golden/textures/`, `api/unity/checked/009.txt`

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 009` — Evidence: "PRD-009 is complete". 319 members: 267 compared with Unity, 52 skipped with a written reason in `api/unity/checked/009.txt`.
- [x] AC-2 [local] Pixels after set, get, mipmaps, filter and wrap modes equal Unity within 1 level. — proof: `node test/textures.mjs` — Evidence: 8 value groups equal Unity: enum 21, img 17, dxt 48, mip 9, rt 38, spr 36, tex 160, vol 36.
- [x] AC-3 [local] 12 pictures with sprites and render textures match Unity on 99% of the pixels within 8 levels, browser and Linux. — proof: `node test/textures.mjs` — Evidence: 13 pictures, the worst has 99.73% of the pixels within 8 levels. Browser and Linux give the same numbers. Picture 12 also checks `ReadPixels`.
- [x] AC-4 [local] 1,000 sprites with one texture draw in at most 4 draw calls. — proof: `node test/textures.mjs` — Evidence: 3 draw calls on each of 3 frames. Frame time was not measured.

## Decisions

- A texture, a sprite and a render texture are handles into one table. Pixels stay in the format of the texture, and `Apply` uploads them.
- `ReadPixels` reads the active render texture. WebGPU gives pixels back later, so the texture has them some frames after the call. It does not read the screen.
- `LoadImage` reads JPG with Wuffs. `EncodeToJPG` uses stb_image_write, and `Compress` uses stb_dxt. PNG and TGA are Blood code. The bytes of a JPG or DXT file differ from Unity, so the test compares what each one loses against the source picture. PNG files are compared after decompression. Interlaced PNG is not read.
- The C code is linked with `tools/link-c` into the copy of `std` in the build folder, and a `codeclib` package holds the archives (`tools/codecs/`).
- `SpriteMeshType.Tight` gives the full rectangle.
- `SpriteMask` is after v1. As Unity does with no mask, a sprite with `VisibleInsideMask` is hidden and the others show.
- Sprites sort by `sortingOrder`, then by world z, which is right for a camera that looks along z. Only the Default sorting layer exists: `sortingLayerID` and `sortingLayerName` are open members of PRD-006.
- Texture memory starts with the byte 0xCD, as Unity reports it. Mip bytes are within 1 level.
- A render texture has 1 or 4 samples (WebGPU). `anisoLevel` and the global limits are stored and have no effect. The `RenderTexture` constructors with `GraphicsFormat` or a mip count are not there.

## Execution Phases

#### Phase 1: Textures

**Status:** DONE
**Implementation:** Data, upload, read back and render textures.

- [x] Pixels equal Unity — covers AC-2.

#### Phase 2: Sprites

**Status:** DONE
**Implementation:** Sprites and their renderer.

- [x] The work list is complete — covers AC-1, AC-3, AC-4.
