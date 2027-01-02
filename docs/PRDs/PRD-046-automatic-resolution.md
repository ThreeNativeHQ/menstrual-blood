# PRD-046 — A game keeps its frame rate by drawing fewer pixels

**Status:** NOT STARTED
**Priority:** P2 — on a weak graphics card a game can only be slow, because `Camera.allowDynamicResolution` is stored and does nothing (AC-1, AC-3).
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** PRD-045
**Lane:** branch `automatic-resolution`, Opus 5.6 high: it changes the path of each camera to the screen. Follow the [lane rules](../releases/v1.0.0.md#lane-rules).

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

- [ ] AC-1 [local]: With scale 0.5 on a scene that the pixels limit, `gpuFrameTime` falls by at least 40%, and the text of the UI is the same pixel for pixel. — proof: `node test/dynamicResolution.mjs` — Evidence: pending.
- [ ] AC-2 [local]: The public sizes, the scale factors, their limits and the rays from the mouse agree with the Unity player at scales 1, 0.7 and 0.5. — proof: `node test/dynamicResolution.mjs` with a recording of `tools/oracle/run` — Evidence: pending.
- [ ] AC-3 [local]: With a goal of 60 frames and a load that needs about 70% of the pixels, the automatic form reaches the goal within 3 seconds and then changes at most one time in 10 seconds. When the load ends, the scale returns to 1. — proof: `node test/dynamicResolution.mjs` — Evidence: pending.
- [ ] AC-4 [local]: A game that the processor limits keeps scale 1. — proof: `node test/dynamicResolution.mjs` — Evidence: pending.
- [ ] AC-5 [local]: Two cameras with different rectangles, a camera stack, post effects and a resize of the window draw correctly at scale 0.5, in the Linux player and in Chrome. — proof: `node test/dynamicResolution.mjs` and a look at the pictures — Evidence: pending.
- [ ] AC-6 [local]: With the feature off, a frame has the same graphics commands as before. — proof: `node test/dynamicResolution.mjs` — Evidence: pending.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Scale by script | `ScalableBufferManager` → `renderCamera` | The stored flag gets its effect | AC-1, AC-2 |
| Automatic scale | `AdaptiveResolution` → the limit of PRD-045 → `ScalableBufferManager` | New, one path to the scale | AC-3, AC-4 |

## Execution Phases

#### Phase 1: A script sets the scale

**Status:** NOT STARTED
**Files:** src/render/dynamicResolution.blood (new), src/render/settings.blood, src/player.blood, test/dynamicResolution.mjs (new), test/dynamicResolution/ (new)
**Implementation:** Record Unity first. Reuse the copy in `src/render/blit.blood`.

- [ ] The scale makes the frame cheaper, and the sizes and the UI stay correct. — proof: `node test/dynamicResolution.mjs` — covers AC-1, AC-2, AC-5, AC-6.

#### Phase 2: The engine sets the scale

**Status:** NOT STARTED
**Files:** src/render/dynamicResolution.blood, tools/api-status.mjs, test/dynamicResolution.mjs

- [ ] The goal is reached without constant changes. — proof: `node test/dynamicResolution.mjs` — covers AC-3, AC-4.
