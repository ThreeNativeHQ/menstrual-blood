# PRD-006 — Cameras, renderers, materials and drawing

**Status:** DONE
**Priority:** P0 — Nothing is visible without it.
**Complexity:** 9 (HIGH)
**Owner:** João
**Depends on:** PRD-003, PRD-005
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-006.md)

## Context

ThreeBlood has a fast renderer with retained draw records, instancing and node materials. The Unity types that feed it do not exist.

## Solution

- `Camera` with all projections, viewport rectangles, clear flags, culling masks, depth order, target textures, and the screen, viewport and world conversions.
- `MeshRenderer`, shared and own materials, `MaterialPropertyBlock`, sorting, bounds and `isVisible`. `Material` with the property names of the Standard shader (`_Color`, `_MainTex`, `_Metallic`, `_Glossiness`, `_BumpMap`, `_EmissionColor`, …) and its keywords and modes.
- The look of the Standard shader and of `Unlit/Color`, `Unlit/Texture`, `Unlit/Transparent`, `Legacy Shaders/Diffuse`, `Sprites/Default` as ThreeBlood node materials. Fit them to measured Unity pictures and to the published formulas (GGX, Smith, Schlick, Disney diffuse). Do not read Unity shader source.
- `Graphics.DrawMesh`, `RenderMesh`, `RenderMeshInstanced`, `Blit`. `GL` immediate drawing, `Gizmos`, `LODGroup`, `QualitySettings`, `ComputeShader` and buffers with WGSL kernels.
- Objects with one mesh and one material draw as instances without a word from the author. Keep retained draw records valid between frames.

**Files this lane owns:** `src/render/`, `test/render.mjs`, `test/render/`, `test/golden/render/`, `test/render-speed.mjs`, `api/unity/checked/006.txt`

**Not in this PRD:** ShaderLab source files, surface shaders and scriptable render pipelines.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 006`. Round 8 exited 0. Seven new comparisons and one measured GI exclusion closed the eight remaining members.
- [x] AC-2 [local] Spheres with 5 × 5 metallic and smoothness values under one directional light match Unity on 99% of the pixels within 8 levels, browser and Linux. — proof: `node test/render.mjs`. Round 7 matched 99.55512% on both hosts. Round 6 at 0e868ee integration matched 99.55512% on both hosts. Round 4 repeated the chart at 99.55512% on each host. The 1280 × 720 chart matched 99.55512% of pixels on both hosts after integrating 24bc513.
- [x] AC-3 [local] 20 scenes with cameras, viewports, layers, transparency order, property blocks and render modes match Unity on 99% of the pixels within 8 levels. — proof: `node test/render.mjs`. Round 7 passed 107 scenes on both hosts, minimum 99.0625% at scene 74 (Debian load 6.48/7.83/7.18). Round 6 passed 104 scenes on both hosts, minimum 99.07031% at scene 74 (Debian load 6.70/4.78/4.61). Round 4 repeated 25 scenes (0–20, 59, 63, 67, 77) on Debian at load 5.24/5.17/5.30. All 50 comparisons passed, minimum 99.31011%, scene 77 at 100%. All 59 scenes passed in Chromium and native Linux on Debian Intel graphics at load 13.07/11.42/10.68. The lowest score was 99.55512% across 118 comparisons.
- [x] AC-4 [local] 10,000 cubes with one material, all moving, take at most half the CPU frame time of the Unity release player. — proof: `node test/render-speed.mjs`. — Evidence: Passes. 2026-12-30, desktop: `node test/render-speed.mjs` exits 0, with Unity at 2.867 ms median and 3.140 ms p95. In the round of three engines, three valid runs each, the main thread took 0.603 ms here and 2.385 ms in Unity ([table](../../performance/README.md)).

## Decisions

### 006h quality budgets

- The updated `node test/render/residency.mjs` passed on CachyOS, including the Resources import, exact memory deltas and uploaded image widths. On Debian, `SCENES=90,91,92,116,117 node test/render/picture.mjs` passed all ten comparisons at 100% within eight levels (load 6.99/5.77/4.03). The new pair shows the same checks resolved at full detail and averaged at level 4. The picture app uses an equivalent procedural chain and a zero budget to exhaust available space independently of the host’s other textures.

- The first build of `node test/render/residency.mjs` rejected both texture memory getters. The Unity 6000.7 Vulkan play-mode oracle ran with a 1024² uncompressed RGBA image, a unit quad, a 1280 × 720 camera and discard enabled. At 1, 2, 3, 4, 8, 16 and 64 metres the desired and loaded levels were 0, 1, 1, 2, 3, 4 and 4. The measured streaming contribution to desired memory ranged from 5,592,384 to 21,824 bytes. Compare the difference from non-streaming memory because the Editor has its own assets.
- Use the importer’s `streamingMipmaps: 1` in the Resources image sidecar. Keep the CPU chain and replace the ThreeBlood image and mip list only on a residency change. Approximate UV density with bounds, texture scale and projected size. Aggregate the finest request across cameras and renderers. Reduce the largest levels first under memory pressure. The 1 MiB probe kept desired level 0 while the loaded level changed from 4 to 2 with the reduction limit. Disabling streaming restored level 0.
- Unity clamps zero renderers and zero file requests to one. The two-renderer test checks a scan split across frames and one promotion per frame. Resources preloads the source bytes, so this quota controls reads from memory into texture uploads. Disk concurrency and Unity’s asynchronous completion frames are unverified. The scan covers shared mesh materials and automatic cameras. Custom UV layouts, explicit streaming controllers, manual requests and absolute process memory remain unverified.
- The Unity world collision probe counted 0, 4, 4, 8, 8 and 8 bounces for budgets 0, 1, 4, 5, 8 and 64. Charge approximate sweeps in groups of four across the frame. High quality and cached planes bypass the counter. `node test/particles/more.mjs dense` passed 216 values.
- Skip `realtimeGICPUUsage` in the player without baked realtime GI. After the environment update and 20 frames, Unity reported zero lightmaps and convergence at both 25 and 100. Both Standard quad images had SHA-256 `5f17185d52bd4a16c05cccd652a5554ff5712483b5e3966963de2f35ba14af77`. This test says nothing about convergence time with baked data.

### Earlier decisions

- 2026-12-30 (ua006e). Restore cube 11 to normal shadow casting in the Unity and Blood apps. Unity produced identical pictures with the workaround removed and with a layer-zero-only light in scene 81. The shadow camera now uses the intersection of the camera and light masks. ThreeBlood inherits the camera mask for zero or one, so include a spare nonzero layer gathered during the existing renderer scan. If every nonzero layer has meshes, the pinned dependency needs an explicit mask override for that case.
- The extra check at the projected shadow centre failed before the fix (red 38 versus Unity 129, Debian load 7.01/6.16/6.58). The whole-frame threshold alone can miss one small shadow. Both scenes then passed the lit and shadowed wall samples and matched 99.50445% on Chromium and native Linux (load 9.28/7.02/6.72). Scene 78 used eight draws.

- 2026-12-30 (ua006e). Opt the first-use oracle into `EditorSceneManager.NewScene(NewSceneSetup.EmptyScene)` before entering play mode. Keep the older picture apps on the oracle's untitled setup by clearing the sky in their shared test entry setup in `tools/workspace`. Scene 11 explicitly supplies the procedural material. The low-level directional chart requests its black ambient light directly.
- Use the active directional light selected by RenderSettings.sun, otherwise the strongest active directional light. Fit linear radiance and rotate the measured second-order ambient probe in the sun's vertical plane. The fit uses Unity measurements at 0, 25, 50, 75 and 90 degrees. Reuse the existing light transform change check. The sky and probe are built on lighting changes and reused across stationary frames. Rough reflections approximate the filtered environment with the diffuse probe. The fit does not establish exact probe coefficients, arbitrary sky parameters or accuracy at every sun angle.
- The first-use picture with the old renderer matched 0.73264% on Chromium and native Linux at 640 × 360 (Debian load 6.31/6.18/5.66). The first fit matched 94.46137%. Use the full 1280 × 720 player resolution on both sides and fit the two slopes at the horizon. `node test/first-use.mjs` matched 99.17242% on both hosts at 11.91/8.49/6.77 within the unchanged eight-level limit. The picture includes a plane, a white and a red Standard cube and metal spheres at smoothness 0 and 1. The test checks Default-Skybox, Skybox/Procedural and Skybox ambient mode.
- Repeated Unity runs returned a nonnegative job with no completed capture or texture when realtime probes were disabled. Use zero for that inactive job. With default reflection intensity zero the mirror went from black to green. `SCENES=78,79 node test/render.mjs` (now 79,80 after integrating the instancing scene) passed values, calls and both pictures at 99.89193% on both hosts (Debian load 8.58/8.02/7.12). The other quality effects below remain open.

- 2026-12-29 (ua006b). Run the input player integration at 83fbce5. All 54 picture pairs and strict values passed again on Debian at load 5.74/6.33/8.86. The lowest score stayed at 99.55512%. The API inventory returned 1 with 174 open members and no missing forms on checked members.
- 2026-12-29 (ua006b). For the 026a cases, group static meshes by their material, layer mask, render order and shadow flags. Keep singleton groups and meshes with material lists on their original nodes. Use the submitted world bounds for instanced cell culling. The six-argument matrix call and its offset are already exercised by scene 31. Each cascade uses half the atlas width and height. The backbuffer uses WebGPU's four samples for multisampling. Display buffers select canvas target zero. The first web build rejected both display getters, the two split setters and both sample setters. The new scenes built and passed the comparisons below.

- 2026-12-29 (ua006b). Scene 31 reached 100% on Linux and Chromium with the real Update loop at load 62.77/63.45/49.05. It uses DrawMesh and RenderMesh for two red quads and the two instanced calls for four white quads. Unity drew only the first two quads with Unlit/Color on all calls. Use Standard with white emission for the instanced pair of calls. The test covers one submesh, a matrix array and a start offset. The player invokes camera filtering and resets the submission count at frame end. RenderMesh stays unchecked because the optional previous transform is missing. Other overloads remain open.

- 2026-12-29 (ua006b). Use ThreeBlood material lists for grouped geometry. Keep the single material path for ungrouped geometry. Indexed property blocks take precedence over the renderer block. Scenes 29 and 30 split one quad into two submeshes and change only the second slot. Before the fix both matched 84.23828125% on both hosts. After the fix both matched 99.8828125% on both hosts. The 31-picture run used the same comparison loop with separate Debian web and desktop native builds at desktop load 37.90/42.09/31.15. The minimum was 99.55512%. Unequal slot counts, replacing the mesh after setting slots and null slots are unverified.
- 2026-12-29 (ua006b). Use typed slices and writable vectors for the array transfers. The Unity Buffers case and the rendercase Wasm export agreed on 18 values including partial uploads, readback offsets and invalidation. The storage is CPU-side. GPU bindings, native array overloads and compute dispatch stay open. The API check still exits 1.

- 2026-12-29 (ua006a). Leave this PRD open for 006b. Use the lane-specific 006a.txt for the new checks. The pre-existing 006.txt stays intact. Remove the superseded RenderTexture.SetGlobalShaderProperty skip from 009.txt.
- Composite the web player canvas over black. The untouched pixels outside the camera rectangle had shown the white page through the transparent canvas. The host change affects the page background behind transparent pixels, not render target alpha. The picture test compares the full frame.
- Keep the six built-in shaders. Their reflection tables come from the public Shader and Material queries in test/render/shaders/unity. Property IDs are process-local. Compare stability, name round trips and name/ID interoperability. The numbers Unity assigns are not portable between processes.
- Keep slot zero inline. Additional slots and indexed property blocks have separate storage. At the 006a checkpoint the mesh draw path bound one ThreeBlood material. Manual Camera.Render runs callbacks immediately and queues the GPU submission for the host frame. The value test covers callback order and visible bounds. It cannot establish synchronous readback.
- Camera nested types use the roadmap spelling. For example, Camera_GateFitParameters.new(Camera_GateFitMode.Fill, 2.0) uses integer enum constants. The status tool sees the unqualified GateFitMode and GateFitParameters in api.json. The same applies to Camera_MonoOrStereoscopicEye and Camera_StereoscopicEye. The call form notes name those differences.

- 2026-12-29 (coordinator): The reference is the built-in pipeline and the Standard shader, because most public Unity code and training data uses them. URP comes after v1.

- Use the component numbers from `tools/lower/hierarchy.mjs` and the core packed component columns. PRD-008 can extend the cached primitive Mesh handle with id, ThreeBlood geometry and local bounds.
- Use a ThreeBlood directional light through the scene attachment until PRD-007 provides Light. The direct-light node uses [Burley diffuse](https://disneyanimation.com/publications/physically-based-shading-at-disney/), GGX, [Smith visibility](https://jcgt.org/published/0003/02/03/) and Schlick Fresnel. The linear float oracle in test/render/brdf measured 375 samples. Converting metallic from sRGB reduced absolute mean error from 0.61066 to 0.000078. Smoothness stays linear. The analytic check is a fit diagnostic, not an API value claim. The old 640 × 360 target required downsampling both hosts, which mixed edge samples differently. Compare the chart at the full common resolution without resampling. The Texture stand-in carries an id and optional ThreeBlood node. Normal and occlusion slot identity is tested. PRD-009 still supplies actual texture loading and camera targets. The direct-light node covers one directional light with static intensity. The copied property block covers tint, emission, metallic and smoothness.
- The speed test runs a 100 × 100 grid at 1280 × 720 on Linux. Both programs set all positions every frame, alternating by 0.125 m. The native host reports application plus draw submission time. The Mono release measures Linux main-thread CPU between Update calls, excluding sleep and worker threads. The first median was 1.7945 ms against 3.256371 ms (limit 1.628186 ms, load5 14.80 and 14.54). The redesign writes world matrices directly and bypasses basis recomputation for translated roots.

- 2026-12-29 (ua006c). Unity starts a game at quality level 5, Ultra. Shadows therefore use a distance of 150 m and four cascades from `QualitySettings`, not fixed values in the light code. `test/lights/picture.mjs` now expects 14 draws in the first shadow frame instead of 4. The second and third frame stay at 2.
- 2026-12-29 (ua006c). A fresh game draws without screen MSAA, although `QualitySettings.antiAliasing` returns 2. Setting it or `Screen.SetMSAASamples` turns it on.
- 2026-12-29 (ua006c). ThreeBlood multiplies view and node matrices as affine matrices. A projection with perspective therefore uses a perspective camera in immediate drawing.
- 2026-12-29 (ua006c). The host reads the data of a GPU write after the frame. Each write of a `GraphicsBuffer` now takes a copy that is reused in the next frame. Before the fix, a second `SetData` between two dispatches reached the first one.
- 2026-12-29 (ua006c). `Gizmos` calls draw nothing, because a player has no Scene View. The state gives the values of Unity outside gizmo drawing: a zero matrix, a probe size of 0.3 and `NaN` from `CalculateLOD`.

## Execution Phases

#### Phase 1: Camera, renderer, unlit

**Status:** DONE
**Implementation:** `Camera`, `MeshRenderer`, `Material`, unlit shaders and automatic instances.

- [x] Camera and unlit pictures equal Unity within AC-3 tolerance on both hosts. See AC-4 for the completed timing comparison.

#### Phase 2: Standard shader

**Status:** DONE
**Implementation:** The lit look with maps and modes.

- [x] The sphere chart equals Unity — covers AC-2. The chart passed on both hosts.

#### Phase 3: Graphics, GL, compute, quality

**Status:** DONE
**Implementation:** The rest of the work list.

- [x] The work list is complete — covers AC-1. Round 4 checked skinWeights and ClearWithSkybox. Round 5 checked realtimeReflectionProbes. Round 6 added 19 checks. Round 7 checked the two visible effects and recorded three scoped skips. Round 8 closed the six streaming settings and both budgets as recorded in 006h.

### Round 2 handoff

- The exact open list comes from `node tools/api-status.mjs --prd 006`. At this checkpoint it includes Camera (111 plus nested types), Renderer (39), MeshRenderer (9), Material (70), Shader (61), MaterialPropertyBlock (30), QualitySettings (71), Graphics (40), GL (36), ComputeShader (27), RenderParams (21), Gizmos (19), LODGroup (14), LOD, sorting groups, buffers, indirect arguments and enums. Those groups stay open. Do not infer full type coverage from the passing pictures.
- Added camera depth ordering, main camera lookup, field-of-view conversion, rays, renderer enabled state, bounds and sorting. The 1000 m orthographic ray origin differs by up to 0.000118 m. Direct unprojection and inverse view-projection both miss the tolerance, including Unity's own inverse matrix applied to the near point. The strict comparison is a named TODO in test/render.mjs. Both ray members stay unchecked. Perspective rays and the remaining view cases passed. Renderer.bounds still needs the custom world-bounds setter and reset.
- Regression checks after merging main and keeping both script callbacks passed for objects (99.86849% on both hosts) and scripts. The initial render comparison reproduced 82.10% before the new node. The related object-speed command failed rotation at 0.258499 ms versus 0.1766 ms (load5 14.19), and again at 0.262438 ms (load5 12.18). The cause is unverified.
- AC-4 remains open. The round 2 test now uses a normal Moving.Update script, a Vec of transforms and tools/native/build. It replaces the temporary entry injection used before PRD-004. Under the exclusive GPU lock, node test/render-speed.mjs reported 2.5248 ms median and 4.3706 ms p95 native (160 frames, load 18.29/13.20/12.45), versus 3.835472 ms median and 4.382653 ms p95 Unity Mono release (300 frames, load 17.38/13.10/12.42). Limit 1.917736 ms. These samples include a different script path from round 1.
- Native profile on the RTX 2080 Vulkan host at 1280 × 720, exclusive lock, load 19.39/13.23/12.45. Build with `tools/native/build test/render/moving <dir>`. Use STRESS_MODE=measure, STRESS_UNCAPPED=1, STRESS_SETTLE=2, STRESS_PROFILE=5 and `perf record -e cpu-clock:u -F 199 --delay 2000` on the host with app.so. Of 156 user-space samples, app.so accounted for 47.44%, NVIDIA 19.87%, vDSO 19.23%, libc 10.26% and the host executable 2.56%. The stripped app prevents attributing its share to individual functions. Captures of frames 3 and 4 showed the moving grid edge.
- Latest integration (5b01971, includes main 00a1933). The four requested regression commands exited 0. Objects retained 99.86849%, scripts passed, render kept all 28 picture pairs with one orthographic ray TODO, and object-speed rotation passed at 0.156379 ms against 0.1766 ms (load 18.55/32.71/26.81). AC-4 still fails. The first launch ended before acquiring the GPU lock. Reusing its already-built native binary with the same paired test under the exclusive lock gave 2.9105 ms median and 6.2443 ms p95 (138 frames, load 18.55/32.71/26.81), against 3.321603 ms median and 4.503351 ms p95 Unity (300 frames, load 18.91/32.55/26.79). The limit was 1.660802 ms. High load limits comparisons across runs.


### 006a verification

The Unity 6000.7 oracle fixtures cover camera matrices and lenses, renderer and material identity, copied arrays and blocks, global values and textures, probes, LOD data, enums, shader metadata and material variants. The value runner retains two explicit TODOs. The orthographic ray already missed at 1000 m. For the manual camera the Editor reported previousViewProjectionMatrix.m00 of 1.29903805 after two renders while this engine kept 1.15470052 from the last submitted projection.

AC-4 remains open. The exclusive GPU lock run of node test/render-speed.mjs measured 4.0478 ms median and 7.9625 ms p95 over 120 native frames at load 56.94/53.47/46.27. The Unity release player measured 4.974833 ms median and 7.792746 ms p95 over 300 frames at load 53.79/52.89/46.16. The half-time limit was 2.4874165 ms. A separate locked perf record at 199 Hz with 2 s delay sampled 135 user-space events with none lost at load 56.78/51.84/47.45.

| Sampled object | CPU samples |
|---|---:|
| app.so | 68.89% |
| libc.so.6 | 11.11% |
| NVIDIA GL core | 11.11% |
| threeblood-host | 5.19% |
| vDSO | 2.96% |

The profile cannot isolate a function inside the stripped application. The two previous changes to transform writes and the moving script path are recorded above. No additional speed redesign was justified under this load.

#### Open at the 006a handoff

- Camera.AddCommandBuffer, AddCommandBufferAsync, GetCommandBuffers, RemoveAllCommandBuffers, RemoveCommandBuffer and RemoveCommandBuffers require the CommandBuffer type and a render event scheduler. Neither is present in the built-in host. RenderToCubemap needs a six-face camera target. RenderDontRestore has a submission path without an oracle comparison.
- Camera.ScreenPointToRay, ViewportPointToRay and previousViewProjectionMatrix remain unchecked for the two numerical differences above.
- Material.GetBuffer, GetConstantBuffer, SetBuffer, SetConstantBuffer and SetPass, MaterialPropertyBlock.SetBuffer and SetConstantBuffer, Shader.SetGlobalBuffer and SetGlobalConstantBuffer wait for 006b buffers and immediate drawing.
- Material.ComputeCRC has no verified equivalent for Unity's internal material serialization. Shader.GetPropertyDefaultIntValue has no integer property on the six measured shaders. Shader.WarmupAllShaders requires a host pipeline compilation hook.
- Extra material slots, probe blending, the effect of lighting flags, custom matrices on the GPU, depth/stencil subelements, multiple render targets, cross-fades and shader variant inheritance are not established by the value checks. Treat the measured cases as the boundary of the parity claim.

### 006b verification

- At the first 006b checkpoint, the status command exited 1 with 274 members outstanding and 28 missing forms.
- AC-4 remains open. For the symbol profile, build the moving app with tools/workspace and tools/lower/build using --release --symbols --emit cdylib. In the disposable workspace only, wrap lines after the byte string arguments of loadShape. LLVM rejected the original debug column 115402. With tools/gpu-lock, perf record -e cpu-clock:u -F 199 --delay 2000 collected 137 samples, zero lost, at load 37.27/52.45/48.16. Over 117 frames the native CPU median was 4.3053 ms and p95 was 6.8992 ms. The profile is not a paired speed comparison. The two largest costs are inside the pinned dependency. The sampler did not isolate the position setter. No speed redesign in this pass.

| Symbol | CPU samples |
|---|---:|
| ThreeBlood Frame.mesh | 10.95% |
| ThreeBlood GpuCache.choose | 10.22% |
| drawMatrix | 5.84% |
| ThreeBlood Frame.collect | 5.11% |
| ThreeBlood Frame.pass | 4.38% |
| updateTransforms | 2.92% |
| Moving items list access | 2.92% |
| markBranch | 2.19% |
| Moving.Update | 1.46% |

The Debian value-only run of test/render.mjs at 1d717b1 exited 0 with two existing TODOs. The first ray origin x was -1.73675132 against -1.73663330. The manual previous matrix m00 was 1.15470052 against 1.29903805. The coordinator paused desktop work while the paired speed test was waiting for the GPU lock. This is an interrupted check, with no new Unity speed result.

Unity subsequently generated the bufferViews and commands goldens for mapped writes, indirect argument layout, camera event order and removal.

### Drawing follow-up after 305bc2a

- The camera probe returned the same 4:3 initial GPU matrix before rendering and after two manual renders of a disabled camera, including after a field-of-view change. Keep the last automatic history separate from the manual draw. The Debian value test passed the initial 16 entries, screen and texture GPU projections and previous m00 without a TODO. The later ray fix is described below.
- The first buffer request on a skinned triangle returned the translated vertex in both views, including with motion vectors requested. Use the current pose if there is no prior snapshot. The two getters share one bake per requested frame. Consecutive snapshots use two meshes. History across skipped reads is unverified. The Debian value export passed the 12 availability, layout and position checks.
- Unity returned new managed command-buffer wrappers. Compare names in order and counts after removal. The picture cases use clear commands before opaque drawing and after everything. Other events, asynchronous commands and multiple targets stay open.
- The camera cleared GL commands issued before rendering. Draw the immediate overlay after the scene. The profile comparison uses the six built-in LOD biases. Other quality changes such as shadow budgets and texture limits stay open. The live blit case draws all four colors into a larger render texture. Cube capture uses two disjoint face masks and samples all six centers.
- A compute module supplies one WGSL entry point, workgroup dimensions, ordered storage names and uniform names. Dispatch reuses the pipeline and bind group. RequestReadback starts a WebGPU copy into retained storage. IsRead reports its completion before GetData. This differs from synchronous Unity readback. The oracle uses an original four-counter kernel. The player must show green after direct and indirect dispatch. Material buffer handle retrieval does not prove shader binding.

- The second compute fixture exercises Boolean, scalar, vector, matrix, packed integer and float values, and two arrays. Pass a typed slice in place of C# params. One WGSL uniform binding corresponds to one property name. The CPU cubemap overload queues a read for each requested face. The shared texture readback record now accepts a face, defaulting to zero for existing Texture2D callers. WebGPU makes CPU pixels available on a later frame.
- For the manual skinned mesh case, setting MotionVectors still gave the translated first vertex in both views. Test the same sequence of two camera renders and one initial buffer access on each host. A skipped history sample remains unverified.

- AC-4 waits for a quiet PC. The coordinator reported load around 100 and canceled measurements for this round. Earlier measurements and the 137-sample symbol profile are historical. The last queued run was stopped before starting.

- Orthographic rays now pass the original tolerance with the 1000 m far plane. The oracle probe showed that the camera rotation uses a normalized quaternion and that its inverse view axis differs from the unit forward vector. Use that inverse axis when moving the unprojected far point to the near plane. Accumulate the far coordinates in double precision before converting back to floats. The first x now agrees with -1.73663330 m, previously -1.73675132 m. The value section of test/render.mjs exited 0 without either prior TODO, including the perspective case and both orthographic origins and directions.

### 006b results after integrating fa069b5

The batched Unity run passed 15 cases, including a temporary camera diagnostic. On Debian, `node test/render.mjs` exited 0 with strict numeric comparisons and both player builds. The browser harness waits for pending WebGPU read mappings before advancing the manual frame. This removed a race that left the compute output red. Correcting the blit Y direction and cube X convention fixed the other two mismatches. The pixel threshold stayed at 99% within 8 levels.

| Scenes | What the pictures establish |
|---|---|
| 29–31, 43–44, 51 | Multiple materials and indexed blocks improved from 84.23828% to 99.88281%. Matrix, list and instanced draws exercise submesh selection, masks and submission lifetime. |
| 32–36 | Removing camera clears changes the final color. A post-render GL quad and triangle match at 99.95833%. |
| 37–42, 48–50 | Explicit LOD selection, quality bias, maximum LOD and indirect argument source, offset and count. |
| 45–47, 52–53 | Direct and indirect compute, eight uniform bindings, four blit colors, masked cube faces and CPU face reads each reached 100% on both hosts. |

AC-1 stays open. Before removing three partial entries from the checked list, the status tool reported 16 Blit forms involving material, scale, slices or GraphicsTexture and nine DrawMesh or DrawMeshInstanced forms involving probes. The indirect tests use CPU-readable arguments, full submeshes and identity transforms. GPU-written counts, procedural draws, fences, previous transforms and other RenderParams fields lack proof. Material and shader handle tests do not establish shader consumption. Compute textures and keyword variants remain open.

The player has no editor Scene View for Gizmos. GL lines, per-vertex color and UVs, other GL state, asynchronous commands, other event ordering and quality effects beyond the tested LOD, MSAA and cascade settings are unverified. Leave individual shadow toggles, probe contribution, custom matrix pictures, LOD fades and depth-only clears unchecked. The earlier 006a handoff describes other outstanding material and target cases.

### Static lighting, shadows and MSAA for PRD-026

- The original combined mesh reached 60.9375% on both hosts. The new batch keeps the shared Standard material for the two blue cubes. A separate brown quad receives their shadows. The camera uses Display.main color and depth buffers. Scenes 54–56 reached 99.80990%, 99.68316% and 99.80816% on both hosts with zero, two and four cascades. Unity drew the same picture for each count. The browser test also requires a 1024 × 1024 shadow map without cascades and a 512 × 512 map with cascades. The value test compares the split at 0.35, the three splits at 0.12, 0.28 and 0.6, and the custom resolution of 1024. ThreeBlood receives those fractions through its custom split callback.
- The first MSAA comparison scored 96.66667%. A 640 × 360 Unity target put the bars half a pixel off the 1280 × 720 player grid. Both sides now draw 35-pixel bars at 1280 × 720. The test requires a partially covered edge at x=82.5 and a four-sample GPU attachment. Scenes 57 and 58 independently use QualitySettings.antiAliasing and Screen.SetMSAASamples. Both passed at 100% in both players. The Unity oracle takes an optional sample count for its offscreen target, defaulting to one for all existing callers. The reference for Screen uses an explicit four-sample target because the oracle reads a render texture.
- The desktop command `desk.sh xvfb-run -a tools/oracle/run test/render/batching/unity test/golden/render/batching` finished one case with no failures. Debian `node test/lights/picture.mjs` passed all 24 pairs at load 19.06/16.01/12.9. The two-cascade regression matched 99.97396% with one pixel displacement. After integrating particles and navigation, Debian `node test/render.mjs` passed all 118 pictures at load 8.01/10.52/10.37.
- The six-argument Graphics.RenderMeshInstanced path uses the supplied count and start offset and passes world bounds to ThreeBlood as a conservative sphere. Scene 31 covers the visible slice. Culling performance and the benchmark town remain unmeasured. The speed lane owns the benchmark files. The static comparison does not cover post-combine material changes, changing a single member’s shadow flags or light masks, or meshes with incompatible vertex attributes. Other sample counts map to WebGPU's one or four samples. Multiple displays remain unsupported.

### 006c verification (round 3)

Round 3 closed 159 of the 171 open members. `node test/render.mjs` passed all 77 scenes (154 comparisons) on Debian in Chromium and native Linux. The lowest score was 99.07% (scene 74, shadows), with the limit at 99% within 8 levels. The Unity references come from `tools/oracle/run` on the desktop. `node test/lights.mjs` passed its 24 scenes. `node test/forms.mjs`, `test/shorthand.mjs`, `test/language.mjs` and `test/naming.mjs` passed.

| Scenes | What the pictures establish |
|---|---|
| 59–67 | GL immediate drawing with colors, texture coordinates, lines, viewport, clear, culling and wireframe, and `Graphics.DrawMeshNow`. |
| 68–71 | Render targets, blits, `DrawTexture`, texture copies and conversion. |
| 72–74 | Submitted draws with `RenderParams`, primitives, sprites, sorting, shadow distance and shadow resolution. |
| 75 | Compute textures, keywords, constant buffers, global buffers and textures. |
| 76 | `Camera.RenderDontRestore` and `Camera.AddCommandBufferAsync`. |

Open members (12). None of them has a visible effect yet, so none is in the checked list:

- `GL.ClearWithSkybox`, `GL.sRGBWrite`.
- `QualitySettings`: `anisotropicFiltering`, `enableLODCrossFade`, `globalTextureMipmapLimit`, `pixelLightCount`, `realtimeReflectionProbes`, `shadowNearPlaneOffset`, `shadowProjection`, `skinWeights`, `softParticles`, `vSyncCount`. The getters and setters give the values of Unity. No renderer reads them.

Known limits:

- A compute kernel binds mip level 0. A render texture that a kernel reads goes through a flipped copy. A render texture that it writes gets a copy from a storage texture after the dispatch.
- A copy of one cube face has an unverified orientation. A copy from a render texture to a `Texture2D` asserts, because it needs a readback.
- Manual `Camera.Render` queues its immediate draws. Materials that change before the frame ends show the last state.
- `null` does not convert to `MaterialPropertyBlock` in a call. `tools/lower` owns that gap.

### 006d decisions and verification

- 2026-12-30. Use the global bone limit for Auto in BakeMesh and in the player. Keep an explicit renderer limit. Rebuild the body only when the effective limit changes or the renderer is dirty. The Unity pose for the first vertex moves from x=0 to x=1 when switching from one bone to two. Before the change the Wasm result was 1 for both.
- Use the sky material of the supplied camera with the global sky as fallback. The immediate pass shares the light renderer's background code and the active target and viewport of GL. Scene 77 clears to a green cube and draws two identical quads with opposite sRGBWrite values. Both quads measured RGB (188,137,99) in Unity Vulkan. That shows no switch effect, so sRGBWrite stays open. Other cube orientations and changes in the procedural sun direction are unverified.
- AC-4 remains open. The desktop gate returned 75 under NIGHT. Retain the previous measurements and profile above. The parallel PRD-026 lanes own speed work.

#### Review of 006c exclusions

Reopened 21 of 39 whole members. WebGPU can draw procedural geometry from vertex and index data, including indirect draws (eight Graphics members). Fragment storage bindings can implement random write targets (two members). Mesh LOD selection, particle collision budgets and realtime GI affect games. The six streaming controls and two group settings affect texture residency and sampling. These paths lack player comparisons.

The remaining 18 exclusions cover Terrain (12), baked shadowmasks, fixed DPI scaling and swap-chain pretransform on mobile, two Editor operations and the absence of Integer properties in the six shaders. The separate overload review reopened five slice blits and two depth/stencil bindings. The GraphicsTexture overloads still require a type outside the v1 API.

#### Quality effects still open

| Setting | Missing comparison or implementation |
|---|---|
| vSyncCount | The host selects a present mode when creating the surface. There is no runtime swap interval command. |
| softParticles | A depth texture and particle fade at the scene intersection are required. |
| pixelLightCount | The forward renderer needs a per-object light ranking and vertex fallback. |
| anisotropicFiltering | The quality setter and profile changes now update the sampler policy. The Unity and Wasm sequences both give 0, 2, 2 for the global settings. A grazing-angle picture and forced minimum remain open. |
| realtimeReflectionProbes | Disabled probes no longer allocate an automatic target or accept a capture request. The Unity and Wasm players agree on texture availability and completion in both states. Round 5 compared the reflected pixels in scenes 79 and 80. |
| globalTextureMipmapLimit | The imported texture path needs mip residency changes. Runtime textures alone cannot prove this. |
| enableLODCrossFade | The LOD path selects one level. The transition requires drawing both with complementary coverage. |
| shadowProjection and shadowNearPlaneOffset | The directional cascade fit and caster clipping need separate visible comparisons. |

### Decisions for 006f

- The inventory at 5035b41 contained 32 names. Use scenes 82–89 with an original vertex-ID shader and the existing ThreeBlood vertex node. The first build rejected all eight calls. After implementing them, both players matched 87.49132% because Vulkan renders into a target with Y down. Negating clip Y in the test node brought all 16 comparisons to 99.98264% at Debian load 6.68/5.44/5.50. Even scenes draw one triangle. Odd scenes use indices to draw the opposite one. Indirect commands start after an empty command. As with DrawMeshInstancedIndirect, command data is CPU-readable. GPU-written arguments, nonzero startInstance, immediate per-instance IDs, non-triangle topologies and mesh-backed index mutations are unverified.
- A runtime Texture2D with MipmapLimitDescriptor(true, group) does respond to quality limits. The Unity result in scenes 90–92 was red, green, blue with active limits 0, 1, 2. Offset the uploaded base level and preserve the CPU chain. The first build rejected both group calls. Both hosts then matched 100%. Scenes 93–94 exercise the existing sampler switch with a trilinear striped texture at 80 degrees. Scores 99.92188% and 99.95139% at load 5.98/5.42/5.45. The test requires 99.8% because a wrong sampler can pass 99%. Forced minimum anisotropy, imported assets and Texture2DArray mip limits remain unverified.
- Scenes 95–100 compare both ends of a two-level mesh curve, a nonanimated LOD transition with two overlapping Unlit/Color quads and one point light on Legacy Shaders/Diffuse. Scenes 96, 98 and 99 initially matched 92.98828%, 85.9375% and 72.90842%. Use a per-filter draw range, show both renderers in the fade interval and interpolate vertex illumination outside the pixel budget. All six reached 100% on both hosts at load 4.37/3.97/4.75. The logarithmic threshold is an approximation. Intermediate transitions, edits to the mesh after selection, multiple submeshes, dithered and animated fades, light ranking by object and spot fallback remain unverified.
- Unity-only probes 101–105 stay out of the parity loop. StableFit and CloseFit differ. ThreeBlood csmCascades uses the furthest diagonal for a square projection. For example a directional light at 30 degrees with a 256 map over a three-unit quad needs a tight fit in 102. Changing shadowNearPlaneOffset to 10 in 103 produced the same PNG as 102. The additive particle quad 0.05 units from the receiver gave identical images in 104 and 105. Leave all three settings open. Keep src/particles with 014f. GL.sRGBWrite remains open for the identical Vulkan colors measured in scene 77.
- Scene 106 uses two different array layers, one shifted by a texel, plus a mirrored read and a CopyTexture read. Four calls failed lowering first. The retained 2D targets matched 100% on both hosts. The test covers RenderTexture arrays. CPU texture arrays, all-layer broadcast and the implicit destination remain unverified. Scene 107 rejected both SetTexture calls before the change. Reading red and the reversed depth of a 0.75 clear through a compute kernel matched 100% on both hosts (load 4.25/3.37/4.35). Only single-sample depth at mip zero is covered. Stencil sampling is unsupported.
- No new budget skips. The Unity [streaming controls](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/QualitySettings-streamingMipmapsActive.html) select camera inputs and resident mip levels. The [memory budget](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/QualitySettings-streamingMipmapsMemoryBudget.html), maximum reduction, file concurrency and renderers per frame can change which mip is visible or when it arrives. This engine uploads the resident chain without an asynchronous residency scheduler. [Realtime GI CPU usage](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/QualitySettings-realtimeGICPUUsage.html) changes lighting convergence and [particle raycast budget](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/QualitySettings-particleRaycastBudget.html) limits approximate collision tests. Both can affect frames. Neither has a paired effect test here.
- Scene 109 writes blue into slot 1 while the fragment returns green. ClearRandomWriteTargets copies the storage texture to the target and removes the binding. Both players matched the blue quad at 100% (load 5.80/5.21/4.75). The original build rejected the random-write calls. SetRandomWriteTarget remains open for GraphicsBuffer and ComputeBuffer with or without preserveCounterValue. In 108 Unity returned 37 twice. ThreeBlood reproduction: make a StorageBufferAttribute with one zero u32, use tsl.storage(attribute,"uint").toAtomic() in a fragment node on a full-screen triangle, atomicExchange element zero with 37 and request getArrayBufferAsync(attribute,readback) in the following frame. The first value did not equal 37. Waiting an extra frame and disabling depth tests did not resolve the mismatch. The first attempt produced an invalid native frame. The next comparison scored 0% on both hosts. A diagnostic blue browser frame identified the first mismatch. Keep the oracle and leave the failing buffer path out of the player.
- AC-1 and phase 3 stay open for those four graphics or shadow/particle settings (GL.sRGBWrite, shadowProjection, shadowNearPlaneOffset and softParticles), SetRandomWriteTarget, six streaming controls, realtimeGICPUUsage and particleRaycastBudget. No unverified names were skipped. AC-4 still has the historical timing and profile above. The desktop refused a new measurement during NIGHT.

### Decisions for 006g

- ThreeBlood branch `fragment-storage` at 09adb1a stays separate for release. The standalone fragment exchange already returned 37 on main with a normal storage attribute, including a second render and next-frame read. The missing operation was binding the GPU allocation that the player already owns. The new test first failed to compile at `StorageBufferAttribute.fromBuffer`. It now checks both a borrowed buffer and a normal attribute with `getArrayBufferAsync`. Keep one borrowed view per GraphicsBuffer, release it before its backing buffer and use the same GPU bytes for compute, fragment stores and asynchronous readback.
- Scene 108 previously failed lowering for both buffer types. It draws twice, clears slot 1 after each draw and checks both readbacks against Unity's 37 before showing green. The counter check covers preserving 7 and 5 and resetting both to zero. The reference draw uses structured buffers, so the counter policy follows the [API documentation](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Graphics.SetRandomWriteTarget.html) and is a separate engine assertion. Scene 109 keeps the texture comparison.
- Scenes 101 and 102 started at 91.35558% and 94.92209% on both players. Legacy Diffuse bypassed the shadow lighting model. Route its cosine term through the shadowed light color. CloseFit bounds each cascade in light space. StableFit uses a square and a minimum span of half the shadow distance for an orthographic camera, fitted to the measured 105-pixel transition at 128 texels. This is an approximation outside the probe. Use linear depth comparisons for hard directional shadows.
- The new CloseFit probe casts a large triangle from behind the camera onto the receiver. Scenes 110 and 111 are byte-identical at offsets 0 and 30 (SHA-256 starts 4c2132ee1f71). The same held for 102 and 103. Skip shadowNearPlaneOffset for this pipeline.
- Scenes 112 and 113 use an emitted white particle, Particles/Standard Unlit, a camera depth texture, the material fade settings and both keywords. Both images were black (838700501ee4), including at greater separation in 114. Disabling material fading produced a visible 180 × 180 white particle in 115. Skip softParticles because this probe could not isolate an effect of the quality toggle. This does not establish that particle depth fading is unsupported in Unity.
- The oracle reported Linear (qualityEffects/values.json), as do both player color space getters. [GL.sRGBWrite](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/GL-sRGBWrite.html) applies in linear rendering and some platforms cannot disable conversion. The oracle uses an sRGB ARGB32 target. Both quads in scene 77 measured (188,137,99) at x=320 and 960, y=360. Skip the mid-pass switch for the fixed conversion path.
- The scene 95 lifetime assertion caused an invalid native frame with the stale entry. Walk tracked filters backwards, dispose the private draw-range geometry and swap-remove a destroyed filter. The test retains a live filter while destroying another.
