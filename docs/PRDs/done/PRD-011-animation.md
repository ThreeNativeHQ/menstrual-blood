# PRD-011 — Animation: clips, Animator, skinned meshes

**Closed:** 2026-12-30 at `0667e55`, archived to `done/`.

**Status:** DONE — 2026-12-30. Every phase and acceptance box verified.
**Priority:** P1 — Characters need it.
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** PRD-004, PRD-008
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-011.md)

## Context

ThreeBlood has a fused pass that samples and skins 120 characters in one go. Unity adds clips on components, state machines and blend trees.

## Solution

- `AnimationClip` with curves on any property, events and wrap modes. The legacy `Animation` component with layers, blending and queues.
- `Animator` with a controller made in code: states, transitions, parameters, layers, masks, blend trees, root motion, triggers, cross fades. The Editor asset does not exist here, so add the smallest builder and document it as a difference.
- `SkinnedMeshRenderer` with bones, blend shapes, quality and bounds on the deferred rig of ThreeBlood.

- Test [ACL](https://github.com/nfrechette/acl) (Animation Compression Library, MIT) in phase 3. It makes clips smaller and samples whole poses with SIMD. ThreeBlood already samples and skins 120 characters in one pass, so ACL stays only if AC-5 passes. The coordinator compiled its decompression for Linux: 38 KB, no C++ library needed. The Wasm link is not tested yet.
- Compress when the app is built, not when a clip loads. Clips that a script makes or changes (`SetCurve`) stay uncompressed.

**Files this lane owns:** `src/animation/`, `test/animation.mjs`, `test/animation/`, `test/golden/animation/`, `test/animation-speed.mjs`, `api/unity/checked/011.txt`

**Not in this PRD:** Humanoid retargeting and Playables.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 011` — Evidence (2026-12-29): complete, exit 0.
- [x] AC-2 [local] Poses of 6 clips, blends and layers equal Unity at 60 times within 1e-4. — proof: `node test/animation.mjs` — Passed 1,260 position coordinates in release Wasm (six clips plus a layered blend at 60 times, absolute tolerance 1e-4). Five weighted samples passed too, including the flat-end case at 0.000125 s.
- [x] AC-3 [local] The state log of an `Animator` with 8 states and 14 transitions equals Unity for 600 frames. — proof: `node test/animation.mjs` — All 2,400 values matched exactly at 60 Hz, including the integer parameter, current and next state hashes and transition flag.
- [x] AC-4 [local] 120 animated characters take at most half the CPU frame time of the Unity release player. — proof: `tools/speed-gate --round characters` — Evidence: Official round on the quiet desktop, 2026-12-30, three valid runs each, invisible screen: the gate gives 2.50×, a pass. Main thread p50 0.199 ms here. The Unity runs of the same evening have a median of 0.516 ms, so the limit is 0.258 ms. See [the table](../../performance/README.md).
- [x] AC-5 [local] ACL against the ThreeBlood sampler with the clips of 120 characters: size in memory, time to sample all poses in Wasm and on Linux, and the largest pose error, which stays within the 1e-4 of AC-2. ACL is used if it is faster, or if it needs at most half the memory at the same speed. If not, it stays out and the numbers go here. — proof: `node test/animation-speed.mjs` — Comparison complete. ACL exceeded the error limit on both targets, so keep the ThreeBlood sampler. See the compression table below.
- [x] AC-6 [local] Browser and Linux each match Unity on at least 99% of pixels within 8 levels per RGB channel on each of seven character views. `node test/animation/picture.mjs` passed all 14 comparisons. The lowest match was 99.61%.

## Decisions

2026-12-30 (João): use the packed clips of ThreeBlood 1.4.0 for crowds. AC-5 stays as it was: ACL is not exact enough for a pose that a script reads. ThreeBlood uses it only for the rows that the GPU draws, at most 0.5 mm from the exact pose, and a script still reads the exact bones. With 120 walking characters, five alternating pairs with packing off and on gave a main thread p50 of 0.207 and 0.211 ms on Linux, which is noise, and 0.670 and 0.555 ms in the browser. These are not official rounds.

Build the graph before assigning it to the Animator. `RuntimeAnimatorController.new()` creates the base layer. `AddParameter`, `AddLayer`, `Mask`, `AddState` and `AddTransition` replace the Editor asset. Edges compare a parameter to an integer value. `BlendTree` mixes two clips from 0 to 1. Use `AddStateMachineBehaviour` and `AddStateMachine` for state and group callbacks. The generic rig does not run humanoid IK.

Use component IDs in SetCurve. Bind Transform channels, light intensity and blend shape weights directly. Register other scalar accessors with `AnimationClip.RegisterProperty`. WeightedPose keeps the flat-end regression that failed on ThreeBlood 1.0.1. Sampling stays on ThreeBlood 1.0.2, including script-created clips.

Use `GameObject.ImportRig(model)` from PRD-015 with the loaded `three.GLTF`. It returns a GameObject with an Animator, one controller state per named clip and child SkinnedMeshRenderers. Play by clip name, for example `animator.Play("Walk_Loop")`. A half turn around Y converts the renderer’s Z reflection to the X reflection of the FBX reference. Geometry and tracks stay on the loaded model. Reading bones or rootBone creates script Transforms for that skeleton. Reading sharedMesh exposes vertices, triangle indices, bone weights and bindposes. The renderer continues using the original imported buffers.

Script-built meshes supply GPU skin attributes and relative morph targets. After LateUpdate, the engine copies bone matrices and changed morph weights to ThreeBlood. BakeMesh remains an explicit CPU operation. The renderer shares material slots, property blocks, visibility, layers, sorting and bounds with the other renderers.

The loop oracle checks that a joint advances between Update and LateUpdate. With AnimatorUpdateMode.Fixed it verifies that a falling Rigidbody has the same height in FixedUpdate and the animation callback. The Wasm test advances real physics and also asserts that the body falls. Regenerate the FBX pictures and loop values with `bash test/animation/reference`.

The timing measures command generation through flush, without GPU presentation. The Unity reference is the provisional rendered Mono main thread at load 7.0–8.4 (only two quiet runs). IL2CPP has no rendered result.

### AC-6 pictures

Both hosts used the same 640 × 360 comparison against Unity 6000.7 with no registration or masks. The final binaries matched at load 62.77 / 63.45 / 49.05. The first full comparison at 37.90 / 42.09 / 31.15 yielded the same fractions. The character uses Walk_Loop from the stress glTF. Unity imported the FBX produced by the rival benchmark’s Blender converter. The script mesh has two bones, a relative morph target and a legacy clip blend. A LateUpdate script turns the upper joint by 32 degrees and a property block colors the caster blue against a brown wall.

| View | Browser | Linux |
|---|---:|---:|
| Two bones | 99.859% | 99.859% |
| Wide at 65% | 99.863% | 99.863% |
| Walk at 0 s | 99.810% | 99.810% |
| Walk at 1/3 s | 99.810% | 99.810% |
| Walk at 2/3 s | 99.820% | 99.820% |
| Two clips at 75% and 25% | 99.875% | 99.875% |
| LateUpdate and shadow | 99.613% | 99.613% |

### AC-4 player path

The test now creates 120 GameObjects through ImportRig and calls Animator.Play with separate starting phases. The full frame runs Player.frame through renderer flush, including scriptFrame, transform updates, lighting and a camera. It reports 1,649,280 triangles. The separate mixer controls do no drawing.

At load 40.89 / 42.79 / 31.26, the first Linux run measured 0.018 ms for synchronized mixers, 0.840 ms for staggered Animators and 2.231 / 4.202 ms median / p95 for the frame. Wasm took 0.034, 2.095 and 3.281 / 5.076 ms respectively. These are separate medians.

ThreeBlood resets deferred pose bindings on a loop event. With staggered phases, some characters wrap nearly every frame. Keep the controller time unbounded, seek the private action on a wrap and let ThreeBlood sample it. A regression compares the pelvis after two complete cycles and checks that normalizedTime still counts both cycles. The benchmark also staggers the bare mixers to isolate the effect of phase.

The final run at load 63.57 / 63.84 / 48.46 used 80 warmups and 360 samples. Each cell gives median / p95 in milliseconds for 120 characters.

| Measurement | Linux | Wasm |
|---|---:|---:|
| Shared clip, bare mixers, synchronized | 0.024 / 1.894 | 0.038 / 1.210 |
| Same bare mixers, staggered | 2.672 / 7.557 | 2.835 / 4.816 |
| Staggered Animator.Update with private loop seeking | 0.035 / 0.062 | 0.071 / 0.098 |
| Staggered Player.frame and flush | 0.669 / 1.278 | 1.410 / 2.969 |

The standalone mixer comparison changes only the start times. The gap follows loop timing even without GameObjects. The full frame now spends most of its time outside Animator.Update. A separate Linux profile measured 0.044 ms to advance, 0.692 ms for a zero-delta player frame and 0.004 ms to flush. The zero-delta player frame still traverses the loop. These phases overlap. The comparison with the provisional Unity target is load-sensitive. AC-4 stays open. Further optimization of the renderer belongs in the shared speed work.

### Round 1 CPU profile

Median milliseconds for 120 characters on Linux. Phases were timed separately. They do not add up to the complete frame.

| Change | Load 1 / 5 / 15 | Advance | Draw | Flush | Frame median / p95 |
|---|---|---:|---:|---:|---:|
| Preserve deferred skinning by consuming the render stream instead of reading back bones | 58.82 / 52.04 / 47.46 | 3.939 | 1.846 | 0.008 | 4.602 / 9.137 |
| Skip per-mesh bounds traversal for the all-visible crowd and use the 16-word flush header | 20.84 / 35.68 / 42.53 | 2.024 | 0.961 | 0.004 | 2.693 / 3.692 |
| Same design, final benchmark | 6.06 / 10.47 / 22.61 | 1.003 | 0.464 | 0.002 | 1.488 / 2.500 |

Advance dominates both runs. Stop after these two changes. Load varies too much to attribute the full timing difference to code.

### Compression decision

The round 1 GPU-locked run at load 6.06 / 10.47 / 22.61 used 80 warmups and 360 timed frames. The Wasm frame took 2.298 / 3.647 ms median / p95. The renderer reported 1,649,281 triangles. Each player shares Walk_Loop on the ThreeBlood mannequin with a separate time offset. The sampler timings below exclude rendering.

| Target | ThreeBlood median / p95 ms | ACL median / p95 ms | Largest absolute local component error |
|---|---:|---:|---:|
| Linux | 0.209 / 0.290 | 0.057 / 0.074 | 0.000264915 |
| Wasm | 0.334 / 0.469 | 0.155 / 0.197 | 0.000264915 |

ACL 2.1.0 takes 8,039 bytes versus 22,344 bytes of ThreeBlood float key data per shared clip. The test packs 41 poses at 30 Hz offline and compares 65 joints at 161 instants, aligning quaternion signs. The error includes resampling and compression. Wasm uses portable RTM with SIMD enabled in Clang. Both builds miss 1e-4 despite faster decoding. Keep ACL in the benchmark only. No runtime codec or build-time asset conversion.

### Oracle coverage

Unity 6000.7 generated 51 groups with 3,938 scalar comparisons. The generic root Transform in a 25% blend moves 1.5 units in half a second with either applyRootMotion setting. Only the enabled case reports a 0.75 delta and speed 3. A Transform curve alone leaves hasRootMotion false. Humanoid retargeting remains outside this PRD. Queue tests check creation and enumeration. They do not cover every interruption order.

## Execution Phases

#### Phase 1: Clips and skin

**Status:** DONE
**Implementation:** Clips, `Animation`, skinned meshes.

- [x] Poses match Unity (AC-2), and the crowd meets the CPU budget (AC-4).

#### Phase 2: Animator

**Status:** DONE
**Implementation:** State machines, blend trees, root motion.

- [x] The work list is complete (`node tools/api-status.mjs --prd 011`). AC-3 has a 600-frame oracle.

#### Phase 3: Compressed clips

**Status:** DONE
**Implementation:** The ACL comparison, and the build step if ACL wins.

- [x] The comparison is recorded and decided. ACL failed the pose tolerance (AC-5).
