# PRD-007 — Lights, shadows, ambient light and reflections

**Status:** DONE
**Priority:** P1 — The Standard shader needs them for its look.
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** PRD-006
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-007.md)

## Context

PRD-006 has one directional light without shadows.

## Solution

- `Light` with directional, point, spot and area types, range and falloff as measured, cookies, culling masks, intensity in the Linear color space, color temperature.
- Shadows: cascades, distance, bias, normal bias, strength, soft and hard. Use the static shadow cache of ThreeBlood.
- `RenderSettings`: ambient modes, fog modes, skybox. `ReflectionProbe` at run time. The procedural and the cubemap skybox.

**Files this lane owns:** `src/lights/`, `test/lights.mjs`, `test/lights/`, `test/golden/lights/`, `api/unity/checked/007.txt`

**Not in this PRD:** Baked light.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 007` — Evidence: 2026-12-29: exit 0, "PRD-007 is complete". The six `Light` command buffer members are compared by `node test/light-events.mjs`: 36 list values and 30 pixels equal Unity.
- [x] AC-2 [local] Falloff of point and spot lights equals Unity at 50 distances and angles within 2 levels. — proof: `node test/lights.mjs` — Evidence: 51 distances and 51 angles, maximum 0.238 display levels for the float fit. Two 50-pixel GPU sweeps peaked at 1 and 2 levels on both hosts.
- [x] AC-3 [local] 12 scenes with shadows, fog, ambient light and skybox match Unity on 99% of the pixels within 8 levels, browser and Linux. Shadow edges are in the same place within 2 pixels. — proof: `node test/lights.mjs` — Evidence: 24 scenes on each host. Minimum 99.5425%, maximum measured edge displacement 1 pixel. Shared GPU lock at load 13.88/16.34/17.91.
- [x] AC-4 [local] A still scene draws no shadow map again. — proof: `node test/lights.mjs` — Evidence: WebGPU recorded 4, 2, 2 draw calls in each of three still shadow scenes. Two caster draws on the first frame only.

## Decisions

- The command buffers of a light are lists, and the light loop reads them each frame. A command buffer of this engine holds clears only. Measured in Unity: a depth clear at `AfterShadowMap` or `AfterShadowMapPass` removes the shadow, the `ShadowMapPass` mask applies to both, a color clear there does nothing, and a white color clear at `AfterScreenspaceMask` removes the shadow of a directional light.
- Open difference: a color clear at `AfterScreenspaceMask` with a color that is not white. Unity uses that color as the shadow of the screen. The engine draws the shadow unchanged.
- Open difference: with the default reflection (`reflectionIntensity` 1, no skybox), a matte `Standard` surface in a full shadow reads 10 in Unity and 0 in the engine. `test/light-events` sets `reflectionIntensity` 0 in both.
- The capture runs through the ThreeBlood CubeCamera. `node test/probes.mjs` compares `BlendCubemap`, `RenderProbe(targetTexture)` and `realtimeTexture` with Unity on the pixels of one cube face. Measured: `BlendCubemap` blends in linear space and returns true for a flat target. After `RenderProbe(target)`, `texture` is the target and `realtimeTexture` is not.
- A probe with `clearFlags` `SolidColor` draws its background color.
- Use state slot 7 and the existing component columns. The component factory initializes Light and ReflectionProbe and invalidates layer selection. Lighting reads the ThreeBlood cache through its lighting model. The existing low-level directional attachment keeps the black environment used by the PRD-006 chart.
- In the built-in pipeline, rectangle lights add no realtime light. Unity applied color temperature with the linear intensity and temperature switches enabled. The default sky uses an elevation and scattering fit. The skybox component accepts a cubemap through the existing material texture slot until PRD-009 provides the typed asset API.
- Coverage limits include arbitrary sky parameters, probe time slicing, filtering of nonuniform reflection maps and local shadow combinations. The tests compare the default procedural sky, white cubemap, cube capture state and directional shadow cases. They do not establish pixel parity outside the sampled cases.

## Execution Phases

#### Phase 1: Lights and ambient

**Status:** DONE
**Implementation:** Light types, falloff, fog, ambient light and skybox.

- [x] Falloff equals Unity — AC-2 passed both 50-sample GPU sweeps.

#### Phase 2: Shadows and probes

**Status:** DONE
**Implementation:** Shadow settings and reflection probes.

- [x] Scenes equal Unity — AC-1, AC-3 and AC-4 passed. `node test/lights.mjs` passed again after the light loop changed.
