# PRD-042 — Imported models draw fewer triangles when they are small on the screen

**Status:** IN PROGRESS — phase 1 done 2026-12-31: the ceiling is measured (scene A far saves 42.3% GPU, all-quarter limit 58.5%; stress quarter characters save 22.9% GPU and its frame stays main-thread bound).
**Release:** [v0.2.0](../../releases/v0.2.0.md)
**Priority:** P2 — each imported model draws all its triangles at each distance (AC-1, AC-5).
**Complexity:** 5 (MEDIUM)
**Owner:** João
**Depends on:** PRD-034 (branch `prd-034-compressed-models`), which changes `src/assets/prefab.blood` too
**Lane:** branch `mesh-levels`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João, 2026-12-31: mesh LODs, and the design does not have to follow `threenative-engine`. It can be better, and the Unreal source on this PC can give ideas.

Read in the code on 2026-12-31, not yet run:

| Fact | Source |
|---|---|
| The engine selects a level of a `Mesh` that has levels (`SetLods`), for a `MeshFilter` with one submesh. No import step makes levels | `src/render/lod.blood:178` |
| That code copies the whole geometry for each `MeshFilter`. ThreeBlood keeps vertices for each geometry and joins draws of equal geometry. So 500 copies of a model with levels keep 500 vertex copies and do not join | `src/render/lod.blood:212`, `src/render/cache.blood` of ThreeBlood |
| meshoptimizer 1.3 (MIT) is pinned and linked here for `Mesh.Optimize`. It has `meshopt_simplifyWithAttributes`, which this build does not compile yet | `tools/meshopt/build` |
| ThreeBlood has levels for shadow maps only. They cut the GPU time of the stress scene by 31% | [learnings](../../performance/learnings.md) |
| The two character meshes of the stress scene have 5,732 and 8,012 triangles. 120 characters are about 1.6 million triangles in the color pass | [learnings](../../performance/learnings.md) |

Measured on 2026-12-31 (phase 1, 500 copies of a 19,949-triangle model, cases 14 and 15): the copy per `MeshFilter` is real. `SetLods` gives 501 geometries against 2 for the shared mesh, 500 draws against 1 instanced draw, main thread 16.5 ms against 0.097 ms (spread 19% and 16%) and GPU 5.40 ms against 1.58 ms (GPU spread 39.8%, not decided). See [learnings](../../performance/learnings.md).

How others do it:

| Engine | Levels | Selection | Skinned models |
|---|---|---|---|
| Unity 6.4, [public manual](https://docs.unity3d.com/6000.4/Documentation/Manual/lod/mesh-lod-introduction.html) | Made at import, each with about half the indices of the one before | By the size on the screen | Ignores skin weights, so a level can remove vertices that a bend needs |
| Unreal 5.8 | Weights for normals, colors and texture coordinates. Keeps the measured deviation of each level | Turns the deviation and a permitted error in pixels into a distance | Has a weight for skinning |
| `threenative-engine` | Made at build, from the full mesh, with a measured error | By the error in pixels | Simplifies the bind pose, then measures the error in the poses of the clips |

## Solution

**A level is invisible: the engine draws it only when its measured error is smaller than half a pixel.** So it is an internal speed measure, as the shadow levels of ThreeBlood are, and not a new setting.

1. **Make the levels when a model of `Resources` loads**, with `meshopt_simplifyWithAttributes`. Each level starts from the full mesh, so errors do not add up, and aims at half the triangles of the level before. Normals and texture coordinates have weights. Stop below 64 triangles, or when a level saves less than 20%. Meshes below 256 triangles get no levels.
2. **Skinned models: simplify in the rest pose.** Give the simplifier the position of each vertex as its bones hold it (the rest pose in the root of the model), so an elbow keeps the vertices that its bend needs, and the bounds and the measured error are in that space. Normals and texture coordinates keep their weights. Four poses of the model's own clips were tried as attributes and measured no better than the rest pose, so they are not used. A geometry with blend shapes gets no levels.
3. **Keep each level one time.** One compact geometry for each mesh and level, with only the vertices that it uses, shared by all renderers. Equal levels then join into one draw. Levels from `SetLods` use the same store, which removes the copy for each `MeshFilter`.
4. **Select by error in pixels**, for each camera: the largest level whose error, at the scale and distance of the object, is below half a pixel. `Renderer.forceMeshLod = 0` keeps the full mesh. Levels of a script from `SetLods` keep the Unity selection of today.

ThreeBlood needs no change: a level is a normal geometry for it.

**Rule for the Unreal source:** use it for ideas only. Its license does not permit its code in this project, so copy and translate nothing. The Unity rule of the charter stays as it is.

**Risks:** the load time of large models in the browser, more draws when a crowd splits into levels, and the time to select for thousands of objects. AC-4, AC-6 and AC-7 measure them.

## Non-Goals

- Clusters as in Nanite, pictures in place of far objects, and a cross-fade between levels.
- Special levels for leaves and grass.
- Levels for meshes that a script makes. Unity has that call only in its Editor.
- Levels that the build stores in the game. Add this if AC-7 fails.

## Acceptance Criteria

- [x] AC-1 [local]: A model with 20,000 or more triangles draws all of them when it fills the screen, and at most 25% of them at an eighth of the screen height. — proof: `node test/mesh.mjs levels` — Evidence: 2026-12-31, exit 0. Two loaded models of 40,640 triangles draw 40,640 when they fill the height, and 10,160 (vertex colors) and 10,159 (texture) at an eighth of it.
- [x] AC-2 [local]: Just after each change of level, at least 99.5% of the pixels are within 8 levels of the picture with the full mesh, in the browser and on Linux. — proof: `node test/mesh.mjs levels` — Evidence: 2026-12-31, exit 0, eight levels for each of the two models. The lowest share is 99.897% of the 1280×720 picture, equal in the browser and on Linux. Inside the box of the model the share is lower where the model is small: 99.3% at 338 px high, 97.3% at 188 px, 84% at 38 px and 56% at 4 px. The pictures show the differences on the outline and on the borders of the texture, and no crack.
- [x] AC-3 [local]: The same limit holds for a skinned model in eight moments of its clips that are not the four poses of the simplifier. — proof: `node test/animation.mjs levels` — Evidence: 2027-01-01, exit 0 on the Debian laptop (Intel), browser and Linux equal. Two skinned parts with six levels each at the distance where each level starts: 96 pictures for each side. The lowest share is 99.974% of the 1280×720 picture (moment 7, level 0, 3,866 triangles, 60×151 px), and 97.37% of the box of the model there; no picture is below it.
- [x] AC-4 [local]: 500 copies of a model at mixed distances need at most one draw for each level in use, and at most two times the vertex memory of one copy. — proof: `node test/mesh.mjs levels` — Evidence: 2026-12-31, exit 0. Before: 501 draws and 100.6 MB of vertex copies. After, with Unity instancing: 3 draws for 3 levels, and the model holds 321,480 bytes of vertex buffers with 500 copies, 1.6× the 201,240 of one copy of the same mesh (the mesh, two coarse levels and the instance matrices). Level 0 of `SetLods` is the vertex buffer of the mesh, drawn with its range. Without Unity instancing the same copies need 23 draws, because the draws sort by depth and the levels select by distance.
- [x] AC-5 [local]: A scene with 2,000 imported trees and rocks needs at least 25% less GPU time, and the main thread is not slower. — proof: three alternating pairs of old and new through `tools/gpu-lock` — Evidence: 2027-01-01, [the level pass in parts](#the-level-pass-in-parts), five turns through `desk.sh`, which takes the card lock: main thread 0.440 → 0.411 ms (spreads 3.0% and 1.5%), GPU 2.902 → 0.410 ms (−86%), frame 2.933 → 0.442 ms. Before that change the main thread was 0.437 → 0.467 ms in the [quiet slot](#quiet-slot-2027-01-01). Phase 1 ceiling, 2026-12-31: quarter files behind the eighth-height distance save 42.3% of GPU time (frame −41.8%, main +0.9%) and all-quarter files 58.5%, spread 1.3% to 1.9% at load 9 to 16 on the RTX 2080.
- [ ] AC-6 [local]: The cases `stress`, `characters` and `cubes` are not slower than before. — proof: three alternating pairs with `tools/speed-compare` — Evidence: **open**. 2027-01-01, [quiet slot](#quiet-slot-2027-01-01): `stress` and `characters` are inside the spread, and the frame of `cubes` is 0.312 → 0.316 ms (+1.2%, spreads 0.3% and 1.0%). After the early return of the empty pass, [five turns more](#the-level-pass-in-parts) give 0.324 → 0.319 ms, with runs from 0.312 to 0.810 ms at load 6 to 11: not decided.
- [x] AC-7 [local]: The load of the sample game takes at most 5% longer in the browser, and `app.wasm` grows by at most 2%. — proof: the start time of `examples/game` in the browser, old and new in turns, and the two file sizes — Evidence: 2027-01-01, [quiet slot](#quiet-slot-2027-01-01): the start is 604.1 → 605.7 ms over seven pairs (+0.3%, spreads 3.8% and 4.1%, so the difference itself is not decided; the slowest new run, 610.9 ms, is 1.1% above the old median). `app.wasm` is 7,080,126 → 7,134,152 bytes (+0.76%). After the review repairs, on ThreeBlood 1.7.0 with `origin/main` `1d737bc` as old, it is 7,109,728 → 7,165,805 bytes (+0.79%). The sample game loads no static model, so this start does not include the making of levels: the slot table gives that for information.
- [x] AC-8 [local]: Scripts see the same mesh as in Unity: `lodCount`, `triangles` and `vertexCount` of an imported model do not change. — proof: `node test/mesh.mjs && node test/render.mjs && node test/assets.mjs` — Evidence: 2026-12-31, all three exit 0 on ThreeBlood 1.6.0. `node test/mesh.mjs levels` reads `lodCount` 1, 121,920 triangle indices and 20,769 vertices from both loaded models, as the files hold.

## Quiet slot 2027-01-01

Old is `origin/main` `59b3186`, new is the branch at `3d9ba7b`, both on ThreeBlood 1.6.0. Alternating pairs on the RTX 2080, load 1.4 to 3.2. Median ms, with the spread of the runs.

| Case (runs) | Frame old → new | Main thread old → new | GPU old → new |
|---|---|---|---|
| `dense-full` (5) | 2.904 (2.4%) → 0.478 (1.5%) | 0.437 (1.6%) → 0.467 (1.1%): +6.9% | 2.875 (2.5%) → 0.397 (2.2%) |
| `dense-full`, paced (3) | 2.958 (0.4%) → 0.481 (0.4%) | 0.436 (1.3%) → 0.469 (0.3%): +7.5% | 2.927 (0.3%) → 0.403 (0.6%) |
| `stress-full` (3) | 0.830 (0.9%) → 0.826 (0.6%): not decided | 0.812 → 0.812: not decided | 0.717 → 0.717: not decided |
| `characters` (3) | 0.291 (0.9%) → 0.290 (1.3%): not decided | 0.187 (1.6%) → 0.190 (6.9%): not decided | 0.258 → 0.257: not decided |
| `cubes` (3) | 0.312 (0.3%) → 0.316 (1.0%): +1.2% | 0.299 (0.4%) → 0.302 (1.1%): not decided | 0.108 → 0.107: not decided |
| `copies` (3), 500 of one shared mesh | 1.651 (0.1%) → 0.288 (0.7%) | 0.091 (0.6%) → 0.136 (1.7%): +49.1% | 1.622 (0.2%) → 0.260 (0.2%) |
| `copies-levels` (3), 500 with `SetLods` | 16.279 (0.3%) → 1.647 (0.7%) | 16.255 (0.3%) → 0.153 (0.6%) | 4.983 (5.2%) → 1.618 (0.6%) |

For information, in the browser:

- Start of the dense field: 651.4 → 752.8 ms over five pairs (spreads 19.4% and 9.0%, so +15.6% is not decided).
- The level maker, as the longer load of the frame that loads each model (three runs each): `tree0` 65.1 ms, `tree1` 17.4, `rock0` 15.1, `rock1` 10.4, `tree0_q` 10.6, `tree1_q` 3.0, `rock0_q` 2.6, `rock1_q` 1.8.

### Where the main thread time goes

2027-01-01, `dense-full` on the RTX 2080, five turns of four players, cores 6-11 and 18-23, load 2.3 to 4.0. `frozen` is the build of `3d9ba7b` that stops the level pass after 120 frames, so it draws the same picture without the selection.

| Player | Main thread ms (spread) | Frame ms | GPU ms |
|---|---|---|---|
| old | 0.437 (3.2%) | 2.913 | 2.879 |
| new | 0.465 (2.7%) | 0.476 | 0.395 |
| frozen | 0.370 (1.6%) | 0.436 | 0.408 |
| cheaper selection math | 0.464 (3.7%) | 0.478 | 0.395 |

- **Selection is the cause.** It costs 0.095 ms, about 47 ns for each of the 2,000 instances. Without it the new build needs 0.067 ms less main thread time than the old one.
- **Draws are not.** A frame goes from 5 draws and 19,966,512 triangles to 21 draws and 1,006,523 (counted in the browser), and `frozen` still has the shorter main thread.
- **Instance matrices are not.** Neither side writes a buffer in a steady frame.
- A first small change, the same selection without the two square roots and the 4×4 copy, gives nothing (0.464 against 0.465 ms). So the time is in the reads for each instance, not in the math. It is not in the code.

### The level pass in parts

2027-01-01, the same cases and machine, five turns of each player through `desk.sh`, cores 6-11 and 18-23. The new players are `3d9ba7b` with one change each, on ThreeBlood 1.6.0. The load was 22 at the start and fell to 4.3, because other sessions ran jobs. The players take turns, so each had the same load.

| `dense-full` player | Main thread ms (min to max) | Frame ms | GPU ms |
|---|---|---|---|
| old | 0.440 (0.437 to 0.451) | 2.933 | 2.902 |
| new | 0.473 (0.473 to 0.475) | 0.487 | 0.401 |
| one plan for each mesh in the pass | 0.469 (0.464 to 0.471) | 0.482 | 0.399 |
| large lists in parts | **0.411** (0.409 to 0.415) | 0.442 | 0.410 |
| both | 0.412 (0.407 to 0.419) | 0.442 | 0.411 |

The parts are in the code. The plan list is not: it gives 0.004 ms alone and nothing with the parts.

| `cubes` player | Main thread ms (min to max) | Frame ms (min to max) |
|---|---|---|
| old | 0.315 (0.302 to 0.532) | 0.324 (0.313 to 0.810) |
| new | 0.306 (0.302 to 0.578) | 0.317 (0.315 to 1.374) |
| parts and plan list, with the early return | 0.307 (0.300 to 0.457) | 0.319 (0.312 to 0.490) |

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Levels of a static model | `Resources.Load<GameObject>` → `assetsMesh` → `renderMeshLevels` | Extends the selection of today. The copy for each `MeshFilter` goes away | AC-1, AC-2, AC-4 |
| Levels of a skinned model | `Resources.Load<GameObject>` → `GameObject.ImportRig` → `renderMeshLevels` | New | AC-3, AC-6 |
| Simplifier | `tools/meshopt` → `std.meshopt` | One more source file of a library that is linked already | AC-7 |

## Decisions

- 2026-12-31 (engineering): the simplifier is meshoptimizer, not the private one of ThreeBlood. It knows normals and texture coordinates, and it is pinned here already.
- 2026-12-31 (engineering): the levels are internal and do not show in `Mesh.lodCount`. The Unity manual does not say if its importer makes levels by default. The lane measures it with `tools/oracle/run`. If it does, decide this point again.
- 2026-12-31 (measured): Unity 6000.7 imports a model of 20,000 triangles with `generateMeshLods` False and `lodCount` 1 (`test/mesh/unity-import`, `test/golden/mesh-levels`). The internal levels stay internal.
- 2026-12-31 (engineering): a mesh loses its internal levels when a script changes it, or takes its vertex or index buffer, which the card can write. A copy of a mesh, such as `MeshFilter.mesh` makes, starts without them.
- 2026-12-31 (engineering): a model with clips imports as a rig, so it has no levels before phase 3. The sample game has only such a model.
- 2026-12-31 (engineering): the engine has no way to destroy a `Mesh`, so the levels go when the last `MeshFilter` of the mesh goes.
- 2027-01-01 (engineering): with more than 256 tracked `MeshFilter`s, a level pass looks at a quarter of them, so **an object changes its level at most 3 frames late**. This holds for an object or a camera that moves. A pass looks at all of them after a change of a mesh, of its levels, of `forceMeshLod`, of the selection bias, curve or threshold, and after a cut of the camera: another camera, another projection, or a move of more than 1 unit since the last pass. A turn alone selects the same levels. Two limits follow. While a level waits, it can be coarser than half a pixel. Levels from `SetLods` also wait, and Unity selects them in each frame. Proof: `node test/mesh.mjs levels` with 300 copies. It failed on the full pass ("the first frame of a step looks at all copies") and without the rule for the move of the camera ("a cut of the camera leaves a level late").

- 2027-01-01 (engineering): a level can go before a pass looks at a node that draws it. So a copy of such a node, a clone or a static batch, starts from the full mesh. With one submesh, the drawn index list holds all levels of a script, and the draw range of the mesh is level 0. So a change of the mesh keeps each level, and a draw without a level pass, such as `Graphics.DrawMesh`, shows level 0.

## Execution Phases

#### Phase 1: The gain is real

**Status:** DONE — 2026-12-31. Numbers in [learnings](../../performance/learnings.md), pictures and commands in the lane's evidence.
**Files:** bench/cases/, docs/performance/learnings.md
**Implementation:** Before the engine work, make the scene of AC-5 and draw it, and the stress scene, with meshes of a quarter of the triangles. This is the most that levels can give. If the scene of AC-5 gains less than 25% of its GPU time, stop, write the numbers down and ask João.

- [x] The largest possible gain is measured in both scenes. — proof: three alternating pairs through `tools/gpu-lock` — covers the risk of AC-5. — Evidence: 2026-12-31, RTX 2080, three alternating pairs through `desk.sh`, spread beside each median. Scene A (2,000 instances, triangles 19,966,512 full / 7,605,902 far / 4,991,012 quarter): GPU p50 2.8485 → 1.6450 ms for far (−42.3%, spread 1.8% / 1.7%, load 11.8 to 15.9) and 2.8813 → 1.1962 ms for quarter (−58.5%, spread 1.7% / 1.3%, load 9.2 to 11.8); main thread not slower (0.529 → 0.533 and 0.483 → 0.455). Scene B (stress, 120 skinned characters): GPU p50 0.7115 → 0.5489 ms (−22.9%, spread 3.4% / 2.2%, load 9.1 to 14.3), triangles 2,289,795 → 955,569 (−58.3%); the frame stays main-thread bound (main 0.906 → 0.892 ms, spread 50% / 10%) and moves −2.0%. The 25% of AC-5 is passed with room; phase 2 can start.

#### Phase 2: Static models have levels

**Status:** IN PROGRESS — 2027-01-01. The code is done. AC-5 and AC-7 are measured. The `cubes` case of AC-6 is not decided.
**Files:** tools/meshopt/build, tools/meshopt/shim.cpp, tools/meshopt/meshopt.blood, src/render/lod.blood, src/mesh/levels.blood (new), src/assets/prefab.blood, src/render/buffers.blood, test/mesh.mjs, test/mesh/levels.mjs (new)
**Implementation:** Write the draw count of AC-4 first. It must fail with levels from `SetLods` today. Then share the geometries, link the simplifier and make the levels at load.

- [ ] A static model draws fewer triangles when it is small, and the picture stays. — proof: `node test/mesh.mjs levels` — covers AC-1, AC-2, AC-4, AC-5, AC-8.

#### Phase 3: Skinned models have levels

**Status:** IN PROGRESS — 2027-01-01. The code is done and AC-3 is met (99.974% lowest, browser and Linux). AC-6 waits for the speed pairs (stress, characters, cubes).
**Files:** src/animation/import.blood, src/mesh/levels.blood, src/render/lod.blood, test/animation.mjs
**Implementation:** Simplify each skinned geometry one time from the rest pose, shared by all characters of the model. Compare the picture of AC-3 with and without four poses of the clips as attributes: 99.067% against 99.071% lowest, not better, so the poses are not used.

- [ ] A moving character keeps its picture with fewer triangles, and no speed case is slower. — proof: `node test/animation.mjs levels` and `tools/speed-compare` — covers AC-3, AC-6, AC-7.
