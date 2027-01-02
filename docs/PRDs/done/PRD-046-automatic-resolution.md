# PRD-046 — A game keeps its frame rate by drawing fewer pixels

**Status:** DONE
**Priority:** P2 — on a weak graphics card a game can only be slow, because `Camera.allowDynamicResolution` is stored and does nothing (AC-1, AC-3).
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** PRD-045
**Lane:** branch `automatic-resolution`, Opus 5.6 high: it changes the path of each camera to the screen. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

| Fact | Source |
|---|---|
| `Camera.allowDynamicResolution` is a stored value without an effect | `src/render/settings.blood:136` |
| `ScalableBufferManager` has 3 members and 0 are done | `api/unity/api.json`, `docs/api/status.svg` |
| `AdaptivePerformance.AdaptiveResolution` is the public name of the automatic form | `api/unity/api.json` |
| A camera without a render target draws straight to the canvas. The overlay UI draws after all cameras | `src/player.blood`, `renderCamera` and `canvasOverlay` |
| ThreeRT takes a step back when a step did not help | its public documentation |

## Solution

1. `ScalableBufferManager.ResizeBuffers(widthScale, heightScale)` sets the scale. A camera with `allowDynamicResolution` then draws to a smaller part of an own target, and one copy with a linear filter fills its rectangle on the screen. The UI keeps all its pixels.
2. At scale 1, or without the flag on the camera, the path of today stays: no target and no copy.
3. The target has the full size one time, and a smaller scale uses a part of it. A change of the scale then allocates nothing.
4. The automatic form is off by default, as in Unity. `AdaptiveResolution` lowers the scale only when the limit of PRD-045 is `GPU`, keeps a minimum, and takes a step back when the time did not improve.

Mouse positions, `Screen.width`, `Camera.pixelWidth` and rays keep the values that the Unity player gives. The oracle decides them.

## Non-Goals

- Upscaling with a neural network or with earlier frames.
- The other scalers of `AdaptivePerformance`, such as shadows and level of detail.

## Acceptance Criteria

- [x] AC-1 [local]: With scale 0.5 on a scene that the pixels limit, `gpuFrameTime` falls by at least 40%, and the text of the UI is the same pixel for pixel. — proof: `node test/dynamicResolution.mjs` — Evidence: 2027-01-01, desktop (RTX 2080 under `desk.sh`), exit 0: 434 layers over the whole screen take 23.17 ms of `gpuFrameTime` at the scale 1 and 5.78 ms at 0.5, 75% less. The text has 0 changed pixels in 4 of the 5 picture scenes, in Chrome and in the Linux player. In the bloom scene the text blends over a glow that is up to 8 of 255 levels brighter at 0.5: 3 pixels of the letters cross the brightness 200.
- [x] AC-2 [local]: The public sizes, the scale factors, their limits and the rays from the mouse agree with the Unity player at scales 1, 0.7 and 0.5. — proof: `node test/dynamicResolution.mjs` with a recording of `tools/oracle/run` — Evidence: 2027-01-01: 728 numbers of `test/golden/dynamicResolution/values.json` agree: 20 factors and their limits, `pixelWidth`, `scaledPixelWidth`, `Screen.width`, and the rays, viewport points and world points of screen positions at 1, 0.7 and 0.5, for a whole and a fractional rectangle. Recorded in a Linux Vulkan player with `test/dynamicResolution/unity` (exit 0, 1 case, failed False). Red before: `s10partray[0] is -0.1121, Unity gives -0.11197`, because rays and world points use whole pixels of a fractional rectangle.
- [x] AC-3 [local]: With a goal of 60 frames and a load that needs about 70% of the pixels, the automatic form reaches the goal within 3 seconds and then changes at most one time in 10 seconds. When the load ends, the scale returns to 1. — proof: `node test/dynamicResolution.mjs` — Evidence: 2027-01-01, the same run: a load of 23.2 ms at the scale 1 reaches the goal of 16.7 ms after 1.66 s, at the scale 0.65 with 12.8 ms. No other change until the end of the 13 s. Without the load the scale returns to 1 after 0.58 s. An earlier run on a quieter card reached it after 1.32 s at the scale 0.75.
- [x] AC-4 [local]: A game that the processor limits keeps scale 1. — proof: `node test/dynamicResolution.mjs` — Evidence: 2027-01-01, the same run: a script of 20 ms (`cpuFrameTime` 20.03 ms) keeps the scale 1 with 0 changes, and the limit is `CPU`.
- [x] AC-5 [local]: Two cameras with different rectangles, a camera stack, post effects and a resize of the window draw correctly at scale 0.5, in the Linux player and in Chrome. — proof: `node test/dynamicResolution.mjs` and a look at the pictures — Evidence: 2027-01-01: Chrome and the Linux player agree with their own picture at the scale 1: the mean of the 8 x 8 blocks differs by 0.73 to 1.30 levels, 6.17 in the bloom scene. Looked at each picture: three cameras with rectangles (red at the upper right, green at the lower left), a stack (yellow block over the bars, GL lines over both), bloom with ACES, a window that changes from 1280 x 720 to 960 x 540, and the tone mapping of the renderer. Places and colors stay, edges are coarser, a GL line is two screen pixels wide. The Linux pictures have the pixels of the Chrome pictures, but for a rounding difference in the bloom scene.
- [x] AC-6 [local]: With the feature off, a frame has the same graphics commands as before. — proof: `node test/dynamicResolution.mjs` — Evidence: 2027-01-01: `test/golden/dynamicResolution/off.json` has the commands of a frame of `main` without this PRD (4820bff, recorded again after the merge): stack 107, bloom 193, plain 48, tone mapping 48. Without the flag each frame has the same list, with its numbers. With the flag at the scale 1 the three scenes without a chain have it too. 22 frames with a new scale each make no texture and no pipeline, and the same buffers as 22 frames of a fixed scale. Red before: an object that `ResizeBuffers` made too early moved one uniform by 80 bytes.

**Repeat on the merged code.** 2027-01-01, with `main` 03901a3 in the branch, `node test/dynamicResolution.mjs` in one run on the desktop, exit 0: 22.40 to 5.70 ms (75% less), the goal after 1.38 s at the scale 0.75 with 0 later changes, the scale 1 after 0.58 s, and 0 changes for the slow script. The `browser` part also passes on the Intel card of the Debian laptop.

**Where the test runs.** `node test/dynamicResolution.mjs` runs all of it and needs a graphics card. `tools/ci` runs the `browser` part: AC-2, AC-6 and the Chrome pictures of AC-5. The `card` part has the pictures of the Linux player and the times.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Scale by script | `ScalableBufferManager` → `renderCamera` | The stored flag gets its effect | AC-1, AC-2 |
| Automatic scale | `AdaptiveResolution` → the limit of PRD-045 → `ScalableBufferManager` | New, one path to the scale | AC-3, AC-4 |

## Decisions

All 2027-01-01 (engineering).

- With the flag on, three cases use the target and the copy at the scale 1 too, after the first `ResizeBuffers`: a camera with a part of the screen, a camera with a post processing chain of ThreeBlood, and a camera over them. Without it, two faults of `main` show. They stay for a camera without the flag, and the coordinator decides about them:
  - A later camera with a rectangle and an overlay UI clears the whole screen, because a clear of WebGPU has no rectangle.
  - A `RenderPipeline` of ThreeBlood and an overlay UI give a white picture with the UI.
- A camera with a rectangle drew at the wrong height, because Unity counts rows from the bottom and WebGPU from the top. This PRD fixes it for each camera.
- The target of a camera is chosen and bound before its callbacks (review round 1). With a callback of ThreeBlood it takes the colors of the display and has the size of the screen, and it draws into a part. A change of its size inside a frame gave a black picture.
- A camera over another camera uses the target and the samples of the first camera of its stack. Own samples need a copy of color and depth between two targets.
- The cameras of one frame use one scale. A callback that calls `ResizeBuffers` changes the next frame.
- A `GL` or `Graphics` draw on a rectangle outside the one of its camera sends the picture of the camera to the screen first. That draw and the ones after it have all pixels of the screen.
- A camera draws at the full size when a later camera over it keeps its depth (`CameraClearFlags.Nothing`) and cannot use its target: no flag, another rectangle, or a callback after it. The copy to the screen has the color only. Unity does not document this mix (review round 2).
- One copy object for each source and number in a frame. It, the targets and the lens live as long as the app.
- **Open, in ThreeBlood (v1.7.0, and the same code in v1.8.0).** The renderer makes its one output pass again each time the tone mapping of a draw on the screen changes (`src/render/output.blood:118`), and the old pipeline stays in the cache. Measured with the feature off: a `toneMapping` that changes in each frame (ACES and Linear, or ACES and None) adds 1 pipeline, 2 buffers and 2 programs in each frame, 200 in 200 frames. With the feature on, the same happens to a game with a tone mapping and a chain that is on and off, because the copy of a chain picture has no tone mapping (200 pipelines in 200 frames). A chain in each frame, or no chain, stays flat. The engine cannot correct it from outside. Smallest example: in `Update`, `ThreeBlood.renderer().edit { r => r.toneMapping = if Time.frameCount % 2 == 0 { three.ACESFilmicToneMapping } else { three.LinearToneMapping } }`.
- `node test/dynamicResolution.mjs` has 9 scenes for the order of cameras and callbacks. 8 of them were wrong on 926bfa1.
- A post processing chain takes its size from the renderer, so a new scale makes its targets again. The targets of the cameras are made one time. A chain that draws a part of its targets needs work in ThreeBlood.
- A render texture with `useDynamicScale` reports the scaled sizes of Unity, but it draws with all its pixels.
- The automatic form goes to the level that the measured time predicts (at most 90% of the goal) in one step. One level at a time needs up to 9 changes and misses the 3 seconds. A step that does not help goes back, and the wait before the next step doubles from 2 to 64 s.
- There is no provider. `Enabled = true` starts the automatic form, with the limits of a new Unity project when it has none: 0.5 to 1 in 9 levels. It is off by default.
- `tools/oracle/project/manifest.json` has the module `adaptiveperformance`, and `tools/oracle/player` takes `ORACLE_ARGS`.

## Execution Phases

#### Phase 1: A script sets the scale

**Status:** DONE
**Files:** src/render/dynamicResolution.blood (new), src/render/settings.blood, src/player.blood, test/dynamicResolution.mjs (new), test/dynamicResolution/ (new)
**Implementation:** Record Unity first. Reuse the copy in `src/render/blit.blood`.

- [x] The scale makes the frame cheaper, and the sizes and the UI stay correct. — proof: `node test/dynamicResolution.mjs` — covers AC-1, AC-2, AC-5, AC-6.

#### Phase 2: The engine sets the scale

**Status:** DONE
**Files:** src/render/dynamicResolution.blood, tools/api-status.mjs, test/dynamicResolution.mjs

- [x] The goal is reached without constant changes. — proof: `node test/dynamicResolution.mjs` — covers AC-3, AC-4.
