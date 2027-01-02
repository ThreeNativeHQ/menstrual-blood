# PRD-031 — Seven differences in light and materials that a game shows

**Status:** IN PROGRESS — 2026-12-31. AC-1, AC-3, AC-4, AC-5 and AC-6 are verified. AC-2 is open: against a fair Unity picture 1.5% to 9% of the ball differs in most cases, and the limit is 2%.
**Release:** [v1.0.0](../../releases/v1.0.0.md)
**Priority:** P1 — a default scene with the procedural sky has another ambient color than in Unity (AC-1), and premultiplied glass is too bright (AC-3).
**Complexity:** 6 (MEDIUM)
**Owner:** João
**Depends on:** None
**Lane:** DeepSeek V4.1 Flash max. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

The lane of PRD-030 compared one scene with 12 features with Unity 6000.7.0f1 on 2026-12-31 (RTX 2080, 1280×720, 8 levels for each channel). It found seven differences and built its scene around them. The values below are its measurements. The lane of this PRD repeats each one first.

Files: `src/lights/skybox.blood` (`lightSkyProbe`), `src/lights/draw.blood:182`, `src/lights/standard.blood:93`, `src/lights/reflectionProbe.blood`, `src/animation/import.blood:23`.

## Solution

One small Unity project with a scene for each difference, through `tools/oracle/run`. First the red picture or value test, then the code. Clean room: only the public documentation, `api/unity/api.json` and results of `tools/oracle/run`.

## Non-Goals

- The one-pixel edges of shapes (0.78% of the picture in PRD-030).
- Speed work. A change here must not make the `cubes`, `characters` or `stress` case slower.

## Acceptance Criteria

- [x] AC-1 [local] `AmbientMode.Skybox` with the procedural sky gives the ambient light of Unity: the near floor differs by at most 2 levels (now +3, +4, +10). — proof: `node test/lights/picture.mjs` — Evidence: scene 24, golden `[145,155,174]` against `[145,156,174]`, 1 level.
- [ ] AC-2 [local] A metal sphere under the sky reflects as in Unity with `_Glossiness` 0.3, 0.5 and 0.8, for `AmbientMode` `Skybox`, `Flat` and `Custom`, and after `RenderSettings.skybox = null`. At most 2% of the pixels of the sphere differ by more than 8 levels. — proof: `node test/lights/picture.mjs` — Evidence (open): the fair Unity picture is a realtime `ReflectionProbe` around the ball in a built player (`test/lights/unity-player/Ball.cs`, run with `tools/oracle/player`, which draws frames now). The default reflection of a player is a fixed cubemap and cannot judge the ball. Share of the 5,501 ball pixels that are more than 8 levels off, on Linux:
  | Scene | Gloss | Ambient | With a probe | Own sky reflection |
  |---|---|---|---|---|
  | 25 / 51 | 0.3 | Skybox | 2.29% | 3.44% |
  | 26 / 52 | 0.3 | Flat | 3.38% | 6.00% |
  | 27 / 53 | 0.3 | Custom | 1.45% | 2.60% |
  | 28 / 54 | 0.5 | Skybox | 6.34% | 6.45% |
  | 29 / 55 | 0.5 | Flat | 7.85% | 8.96% |
  | 30 / 56 | 0.5 | Custom | 5.62% | 5.62% |
  | 31 / 57 | 0.8 | Skybox | 3.64% | 2.96% |
  | 32 / 58 | 0.8 | Flat | 4.47% | 3.56% |
  | 33 / 59 | 0.8 | Custom | 3.42% | 2.80% |
  | 34 / 60 | 0.3 | Skybox, sun at 15 degrees | 9.63% | 7.11% |
  | 35 / 61 | 0.5 | Skybox, sun at 15 degrees | 16.16% | 22.16% |
  | 36 / 62 | 0.8 | Skybox, sun at 15 degrees | 8.22% | 8.98% |
  | 63 | 0.5 | `skybox` null | 0.00% | |
  Scenes 27 and 63 hold the limit. Scene 63 is in `test/lights/picture.mjs`, the other ball scenes are not. The scenes stay in `test/lights/scenes/main.blood`. The mean difference is at most 3 levels in all cases. The rest is the shape of the blur (our box mips against Unity's filter over the sphere) and the sky function at a low sun. Scene 63 had 59.43% because of the same fault in the Unity case as below: no `DynamicGI.UpdateEnvironment()` after `skybox = null`, so Unity showed the ambient light of the case before. The older numbers of 25% to 61% for the Skybox cases came from a fault in the Unity case: it did not call `DynamicGI.UpdateEnvironment()` after the Custom light.
  `node test/first-use.mjs` guards the direction of the sky reflection: 97.88% on main before, 99.08% with this change.
- [x] AC-3 [local] A Standard material with `_Mode` 3 (`_ALPHAPREMULTIPLY_ON`) has the color of Unity: `[161, 184, 210]` at the test point (now `[173, 216, 255]`). — proof: `node test/lights/picture.mjs` — Evidence: scene 37 glass point `[110,149,188]` against `[113,152,191]` (3 levels); scene 40, 4 premultiplied quads over 0.5 within 3 levels.
- [x] AC-4 [local] A checker texture with 64 tiles at a grazing angle differs in at most 0.2% of the picture (now 0.88%), Bilinear and Trilinear. — proof: `node test/lights/picture.mjs` — Evidence: scenes 38 and 39, 100.00% of the picture within 8 levels; `anisotropicFiltering = ForceEnable` now filters with 16 samples as Unity does.
- [x] AC-5 [local] `Animator.PlayInFixedTime` applies the time at the next update of the Animator, also with `speed = 0`, and at once with `Update(0)`. — proof: `node test/animation.mjs` — Evidence: `fixed.blood` and `FixedTime.cs`, 28 `ft*` rows in `test/golden/animation/values.json`; `node test/animation.mjs` passes.
- [x] AC-6 [local] A mesh under a bone of an imported model has a `MeshRenderer`. `GetComponentsInChildren<Renderer>()` finds it, and a script can change its material. — proof: `node test/animation.mjs` — Evidence: `warden.glb` has 3 renderers; `RightSigil` and `LeftSigil` are `MeshRenderer` + `MeshFilter` under `RightArm` and `LeftArm`; `setSharedMaterial` changes the node material. Two faults found later by the smoke scene of PRD-030 are corrected: the first frame put back the offset of the file, so with `speed = 0` the gems lay on the floor, and the Transforms of the bones ignored the nodes above the skeleton, so in a model of `Resources` they stood half a turn away. — proof: `node test/assets.mjs` (`rig.gem`, `gem`).

**Fixed in round 1:** `node test/animation/picture.mjs` scenes 3 and 4 fell to 0.98933 and 0.99037 when the waiting play took the fixed time times the speed (`ftStopZero`), because the picture scene called `setSpeed(0)` before the first update. The scene now calls `Update(0.0)` before `setSpeed(0)`; the pictures are back at 0.99811 and 0.99820 and no golden changed.

**Round 2, the animation speed:** Unity multiplies the fixed time by the speed at the update, not at the call (`ftLateStop0/60`, `ftLateHalf0/60`, `ftLateDouble0/60`: speed 1, call, then speed 0, 0.5 and 2, then `Update(0)` and `Update(1/60)` give 0 and 0, 0.225 and 0.23333, 0.9 and 0.93333). The engine already stored the speed at the update; six rows added, and the picture case keeps the `Update(0.0)` before `setSpeed(0)`.

## Decisions

- The ambient probe stays the fitted table of `lightSkyProbe`: the exact integration of our own sky function differs from Unity's `RenderSettings.ambientProbe` by up to 0.02 in the second band, the fitted table by less than 0.001.
- `RenderSettings.skybox = null` with `AmbientMode.Skybox`: Unity's `ambientProbe` reads zero after `DynamicGI.UpdateEnvironment()`, but the picture it renders equals the Flat `ambientLight` picture and keeps the reflection of the sky that was set. The engine does the same.
- The reflection of the procedural sky bakes six faces of a 128 cubemap with a mip chain (RGBA32, linear, the sky at half of its light so that 8 bits hold up to 2.0; sampled times 2.0) and samples it with Unity's roughness level `p*(1.7-0.7p)*6`, the same for the custom texture, the cubemap in the skybox `_MainTex` and the `ReflectionProbe`s. A cubemap in `_MainTex` and a `ReflectionProbe` still win. The change of the reflection weight of round 1 is reverted (`mix(f0, vec3(edge), fifth(1-|n.v|)) / (aa+1)`): it came from a fit to the stale pictures and the map test does not confirm it.
- Round 3: four faults of the reflection are corrected, each with a Unity measurement in `test/lights/unity-player`. (1) The baked sky was mirrored in x. (2) A probe captured the backdrop of the frame before, and now it captures after the sky of the frame is set, into a half-float cube with linear mips. (3) A mip of Unity is about one level wider than our box mip, so the sky and realtime probes sample 0.9 of a level further down (`Blur.cs`, `ProbeMips.cs`). (4) The ambient probe of the sky is a table for six heights of the sun, with an error below 0.015 at the ten measured heights (`SkyLight.cs`).
- The reflection weight keeps its divisor `aa+1`: in a white map of 0.5 a metal ball shows 0.994, 0.936, 0.804 and 0.500 of the light at gloss 1, 0.5, 0.3 and 0 (`SkyLight.cs`). A white sky of 1.0 clamps in the picture and hides that.
- The keywords choose the sun disk: none in a fresh `Skybox/Procedural`, `_SUNDISK_SIMPLE` in `Default-Skybox`. `SetFloat("_SunDisk")` alone changes nothing in Unity (`SunDisk.cs`). Scenes 64 and 65 compare both disks.
- The sky function is not fitted to the ball: against Unity's background pictures of the procedural sky (`SunTurn.cs` neighbours, six faces, two suns) it differs by 1.1 levels mean at the sun of 48 degrees and by 4.7 levels at 15 degrees, worst near the horizon and around the sun. Round 2 adds: the ball pictures of Unity cannot judge it, because they reflect a fixed map.
- A moving sun: Unity's default reflection is a fixed cubemap in the editor and in a built player; it does not follow the sun and does not change at `DynamicGI.UpdateEnvironment()`. `RenderSettings.ambientProbe` changes only at `DynamicGI.UpdateEnvironment()` (0.18081 before the turn, 0.18081 after it without the call, 0.17906 after it, the same in editor and player). The engine follows that rule: the sky cubemap and the ambient probe are rebuilt at the start and at `DynamicGI.UpdateEnvironment()` (`src/lights/dynamicGI.blood`), never at a turn of the sun, and one texture is filled again (`SetPixels` and `Apply` on one id). Scene 48 turns the sun 100 times with a render each time: 4 textures, the picture of scene 25.
- Round 3 (coordinator): the visible sky follows the sun, only the reflection and the ambient probe stay fixed. Round 2 had stopped the visible sky too: after 100 turns it differed from the sky of a still sun by 44 levels. The sun is now a uniform, so a turn makes no texture and no pipeline. The reflection is baked at the start, when another light becomes the sun, and at `DynamicGI.UpdateEnvironment()`, and no longer at each change of the light list. Proof: scenes 49 and 50 of `test/lights/picture.mjs`, red without the change, at most 2 levels with it.
- One waiting `Play` or `CrossFade` for each layer, measured in Unity: two layers keep both calls. An unknown state asked in a layer replaces the waiting play of that layer and plays nothing (`Play("Run",0); Play("Nope",0)` leaves Idle), a state of another layer asked in layer 0 does the same, and an unknown state with layer -1 leaves the waiting plays alone.
- A rig clone shares the meshes and the materials of its prefab at every depth: `assetsRigShare` walks the whole tree in the same order, so a `MeshRenderer` under a bone shares the material the script set on the prefab.
- The premultiplied glass differs because `lightAmbient` added the reflection outside the coverage factor; it now multiplies the whole ambient term by coverage. The direct term is unchanged.
- Speed: three alternating pairs old (`origin/main` c4008e9) against new (the merged tree) of `game` and `characters` on the Linux player and `web:characters`, through `tools/speed-gate` build and launch, load 2.3 to 8.6. `game` main p50 0.150 to 0.141 ms (6% faster), frame p50 0.356 to 0.290; `characters` main 0.227 to 0.208, frame 0.279 to 0.276; `web:characters` main 0.540 to 0.580 (pair 3 faster, pair 1 slower), frame 0.685 to 0.740. `game` main is not slower, so the bone sync stays as it is. Round 2, five more alternating pairs of `web:characters` (load 5.2 to 6.3): old 0.535, 0.550, 0.575, 0.640, 0.560; new 0.550, 0.545, 0.680, 0.550, 0.550; median 0.560 against 0.550, 1.8% faster. The sky cubemap bake is about 7.3 ms in the browser (WASM, Chrome) and 5.6 ms in the Linux host (110 frames a run: 286 ms with one bake, 838 ms with 100) for 128x128x6 texels.
- `QualitySettings.anisotropicFiltering = ForceEnable` (Unity's default, golden value 2) filters every mipmapped texture with 16 samples and ignores the texture's own `anisoLevel`, as Unity does; a bilinear texture with anisotropy blends mips because WebGPU needs linear filters for anisotropy.

## Integration Ledger

| Capability | Reachable consumer/trigger | Replaces / disposition | Evidence |
|---|---|---|---|
| Light and materials | `RenderSettings`, `Material` in every scene | Changes the present code | AC-1 to AC-4 |
| Animator and import | `Animator`, `Instantiate` of a model | Changes the present code | AC-5, AC-6 |

## Execution Phases

#### Phase 1: The animator and the import
**Status:** DONE
- [x] AC-5 and AC-6 pass. — proof: `node test/animation.mjs`

#### Phase 2: Light and materials
**Status:** IN PROGRESS — only AC-2 is open.
- [x] AC-1, AC-3 and AC-4 pass, and the pictures of `test/render` stay as they were. — proof: `node test/render/picture.mjs` exits 0, lowest picture 0.9906 (scene 74); `test/lights/picture.mjs` passes scenes 0 to 24 and 37 to 40.
- [ ] AC-2: the ball holds the limit of 2% in two of 25 cases. Next step: a blur over the sphere for the mips of the sky and of realtime probes, then a sky fit at a low sun that keeps scene 24.
