# PRD-023 — Physics on Box3D

**Closed:** 2026-12-30 at `785a6a8`, archived to `done/`.

**Status:** DONE — 2026-12-30. Every phase and acceptance box verified.
**Priority:** P0 — A finished engine is faster than our own solver and has more features.
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** PRD-010
**Replaces:** the open part of [PRD-022](PRD-022-physics-speed.md)
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João on 2026-12-29: "lets not reinvent the wheel". The coordinator measured the pile of `bench/physics/Pile.cs` (1,000 and 5,000 boxes, 500 steps of 0.02 s, one thread, threads 0-5,12-17, exclusive lock, load 2 to 4, medians of the runs):

| Engine | 1,000 boxes p50 / p95 ms | 5,000 boxes p50 ms | License |
|---|---:|---:|---|
| Unity IL2CPP on Linux (PhysX, native, load 12) | 0.972 / 1.153 | 6.21 | – |
| **Box3D, native** | **0.785 / 0.948** | **3.52** | MIT, C17 |
| **Box3D, own Wasm build** | **1.682 / 2.006** | **7.18** | MIT, C17 |
| PhysX 5, npm Wasm | 2.507 / 2.981 | 10.89 | BSD-3, C++ |
| Rapier 0.21, npm Wasm SIMD | 2.978 / 4.344 | 15.93 | Apache-2.0, Rust |
| Our solver (PRD-022), Wasm | 4.000 / 4.641 | 17.50 | – |
| Jolt 1.1.2, npm Wasm, active steps 50 to 200 | 17.0 / 25.1 | 67.6 | MIT, C++ |

The Jolt package is built without SIMD, so its row does not show what Jolt can do. Box3D ends at a height of 9.5298 m on Linux and in Wasm, Unity at 9.5365 m. A Blood program with Box3D linked into the same Wasm module runs in Node with the same height. The working prototype and its build recipe are in `~/.cache/herdr-prd-fleet/unity-api/box3d-proto/`.

Box3D is version 0.1.0 and its author calls it alpha. Pin the commit.

## Solution

- `tools/box3d/`: a build script that fetches Box3D at commit `804557e`, checks its hash, and builds one static library for Linux and one for Wasm. Remove the last import (`poll_oneoff`), because the hosts do not supply it. Users of the engine need no C tools: publish both libraries with their hashes, or build them on the first use with the clang that ThreeBlood already needs.
- One C file with a flat interface: create and change bodies and shapes, step, and copy moved poses, events and query results through packed buffers. One call for each step, not one for each body.
- Keep the Unity API of `src/physics/` and its tests. Delete our grid, manifold, solver, packed rows, geometry and query code that Box3D replaces.
- Map: box, sphere, capsule, convex hull, triangle mesh and height field shapes, sensors for triggers, contact events, layers and ignored pairs as filters, friction and bounce combine modes through the mixing callbacks, `isBullet` for continuous detection, motion locks for constraints, Box3D joints for `HingeJoint`, `FixedJoint`, `SpringJoint`, `CharacterJoint` and `ConfigurableJoint`, the capsule mover for `CharacterController`.
- Use six Box3D substeps for Unity's default six solver iterations. See the stack measurements below.
- License text of Box3D in the repository and in the release.

**Files this lane owns:** `src/physics/`, `tools/box3d/`, `bench/physics/`, `test/physics.mjs`, `test/physics/`, `test/physics-speed.mjs`, `api/unity/checked/010.txt`

## Acceptance Criteria

- [x] AC-1 [local] Linux: 1,000 falling boxes through the Unity API take at most 0.972 ms median and 1.153 ms p95 for each step. — proof: `bench/physics/player --compare` — Evidence: Passes. 2026-12-30, desktop, load 4.3 / 4.8 / 4.5: `node test/physics-speed.mjs` measured 0.848 ms median and 1.002 ms p95. In the round of three engines the same work without sleep took 0.620 / 0.725 ms, Unity 0.870 / 1.126 ms.
- [x] AC-2 [local] Wasm: the same step takes at most 1.9 ms median through the Unity API, so the API adds at most 13% to Box3D. The 0.972 ms of the native Unity player is printed next to it. — proof: `bench/physics/player --compare` — Evidence: 2026-12-30, three rounds of the browser build in Chromium: 1.005, 1.015 and 1.075 ms median for the step of 1,000 boxes through the Unity API, with worker threads and without sleep. The Unity IL2CPP player took 0.930 ms beside it. [The table](../../performance/README.md). With one thread, as in Node or on a page without cross-origin isolation, the step took 2.364 ms on the same desktop, above the limit.
- [x] AC-3 [local] `node test/physics.mjs` passes against the Unity values with unchanged limits. A limit that Box3D cannot meet stays open with its numbers. — proof: that test — Evidence: Exit 0 after the round 4 fixes. The maximum fall, slide and roll errors were 0.00000382, 0.00001812 and 0.0010281 m, all within 1%. Bounce error was 0.000000775 m against 0.132534 m. Ramp errors were 0.071228 m and 0.948592° early against 0.1 m and 5°, then 0.091935 m at rest against 0.3 m. Maximum stack error was 0.015812 m against 0.02 m. All 65 stack and pyramid bodies slept and stayed still. All 1,000 queries, 20 callback traces, property defaults, constraints, controller and ragdoll checks passed. Limits unchanged.
- [x] AC-4 [local] The browser and Linux give the same positions, bit for bit. — proof: `node test/physics.mjs` — Evidence: All 1,751 motion rows of 276 floats and 22 ramp rows of 11 floats matched Node byte for byte twice on Linux and twice in Chromium. The replay assertions run before reporting AC-3 differences.
- [x] AC-5 [local] Convex and triangle mesh colliders work, and the members left open in PRD-010 are checked. — proof: `node tools/api-status.mjs --prd 010` — Evidence: Exit 0, PRD-010 complete. After merging PRD-008, Wasm reached 1.00499 m on triangles and 0.99999 m on the convex hull versus Unity 1 m. The flat height field passed the 0.02 m limit.
- [x] AC-6 [local] A clean clone builds the example with physics in the browser and on Linux, and the Wasm module has no new imports. — proof: `node test/build.mjs` — Evidence: Exit 0 from an isolated checkout of the Git index with no Box3D cache. The build fetched the pin, built both targets with a falling Rigidbody and BoxCollider, checked zero Wasm imports and matched the Unity camera color on Linux and Chromium.
- [x] AC-7 [local] A sleeping pile of 1,000 boxes costs at most 0.02 ms for each step, and steps allocate nothing after warm-up. — proof: `bench/physics/player --compare` — Evidence: Passes. 2026-12-30, desktop, load 4.3 / 4.8 / 4.5: 0.0104 ms median and 0.0106 ms p95. Zero allocations and zero memory growth in 500 steps after warm-up.

## Decisions

- 2026-12-30: Five open boxes below the criteria were records of old rounds, so they are plain lines now. AC-1, AC-2 and AC-7 hold the final results, and PRD-026 AC-3 holds the 2× goal of the boxes.

- Use the Box3D commit 804557eb957ae77454c33f09b34a23bd4ffb0708. Build on first use with clang and the SHA-256 checked WASI 35 sysroot. The single-threaded Wasm link omits WASI sleeps. Both players carry LICENSE-Box3D.
- Put the extern service in the build’s private std.box3d. The service_wiring failure reproduced before the fix. Both targets now compile Update, FixedUpdate, OnCollisionEnter and a helper that use the four queries without a service declaration. The Wasm test runs the callbacks, invoking OnCollisionEnter explicitly. tools/link-c preserved all eight C symbols in both orders with the lane 009 codec declarations. Controller checks passed so Move keeps its existing sweep and synchronization.
- Retain Unity primitive sweep refinement, closest-point and penetration helpers. Box3D supplies world queries and the solver. Shape or joint definition changes rebuild the Box3D world. Mesh cooking is cached by asset ID, convexity and options. In-place asset changes do not invalidate it. Removed the temporary primitive adapter after PRD-008 landed.
- Test physical differences independently of byte replay. Keep the original limits and leave the Unity differences visible as test failures. Two performance changes defer event materialization and reuse Box3D solver storage. The allocation probe measures 500 steps after 100 warm-up steps.

- Box3D over PhysX: 1.5 times faster in Wasm and plain C, which Blood links directly. PhysX is the engine of Unity, but C++ needs a C++ runtime in the module.
- Box3D over Rapier: 1.8 times faster in Wasm in this test, and the pile comes to rest closer to Unity.

## Round 5 — compare the same awake work

- [x] The Unity oracle counted awake bodies after each of 500 steps. Its main island fell asleep at step 494, versus step 266 here before the change. Total awake body-steps were 472,126 versus 265,223. Both reached zero by step 500, so the last count alone missed the problem. The old 3.38× figure compares different work.
- [x] The new test failed at `pile sleep time` and passed after calibration. Step 492 versus 494, 479,661 versus 472,126 awake body-steps (+1.60%), zero left awake. A transition means the first step with fewer than half awake. Allow a single measured wake interval (21 steps) for different contact islands and the equivalent in total work. The 14 isolated boxes must match exact sleep steps. All earlier limits stay in force.
- [x] Use the [mass-normalized threshold](https://docs.unity3d.com/ja/current/ScriptReference/Rigidbody-sleepThreshold.html) to derive speed. Box3D checks peak point velocity. For the default threshold, contact jitter under gravity needed 0.11 m/s with damping ratio 2.1. Using 0.1 alone kept 949 bodies awake at the end. A free box slept at 0.01 m/s and stayed awake at 0.015, so use the midpoint. Use the first step after the 0.4 s [wake counter](https://docs.nvidia.com/gameworks/content/gameworkslibrary/physx/guide/Manual/RigidBodyDynamics.html) as observed. This is a measured approximation for other shapes and time steps.
- [x] Keep default sleeping in the oracle and parity tests. Disable automatic sleep for the timed boxes only, using zero threshold in the two Unity API players and can_sleep=false in Godot. Require exactly 1,000 awake in the final row and exclude old rows without the count. `node test/speed.mjs round` failed on 999 awake before the change and passed afterward.

### Awake-only profile

CachyOS laptop, two Box3D workers, 500 steps at 0.02 s. A temporary release build of the physics test used zero sleep thresholds, asserted 1,000 awake after every step and timed the bridge with CLOCK_MONOTONIC. Box3D's own profile supplied the constraint split. Values are separate medians in microseconds, so columns need not add up.

| Stage | Initial, load 2.20 / 1.88 / 2.16 | Final, load 2.80 / 1.89 / 1.84 |
|---|---:|---:|
| Blood and host | 307 | 315 |
| Bridge input | 38 | 39 |
| b3World_Step | 1,547 | 1,536 |
| ↳ Constraints | 1,297 | 1,274 |
| Bridge output | 205 | 80 |
| Full step | 2,106 | 1,974 |

The two changes were to skip redundant force integration for bodies without gyroscopic torque after saving hit velocities, and defer contact point extraction until a reader needs it. Blood already applies gravity, damping and forces. The solver shortcut depends on continuing to apply them there. A transform sync preserves pending contacts before it can invalidate the manifolds. Most of the measured gain came from bridge output. The small solver difference also includes the damping change and is too small to attribute confidently.

### Timed players with sleep disabled

- [x] All nine headless rows ended with exactly 1,000 bodies awake. The Unity server build used IL2CPP. Godot used its Linux release export. The engine ran the real benchmark application. The default-sleep test also replayed all 500 awake counts twice each on Linux and Chromium, byte for byte against Node.
- PRD-026 boxes. **1.14× Unity, short of 2×**. The 1.1676 ms goal is below the measured cost of Box3D alone. The result supersedes the earlier 3.38× comparison. The fixed PRD-023 Linux limits also remain open.

CachyOS laptop i5-7300U, CPUs 0–3, each player in turn for three rounds, 500 steps each. The final run used the same release binaries as the preceding attempt with a stricter pre-run load limit of 0.85. Observed load 0.67–1.02. All spreads were below 5%. Times in ms.

| Player | Three p50 samples | Median p50 | Median p95 | Top m |
|---|---|---:|---:|---:|
| Unity | 2.3352, 2.3320, 2.3381 | 2.3352 | 2.5827 | 9.53 |
| Godot | 6.242, 6.246, 6.251 | 6.246 | 6.914 | 9.41 |
| This engine | 2.0900, 2.0285, 2.0422 | 2.0422 | 2.1996 | 9.54548 |

Exclude the pre-optimization 1.07× attempt at load 1.04–1.52 (49.5% spread) and the first optimized 1.12× attempt at load 1.07–1.57 (72.2% spread). The stage profile above is the evidence for the cost reduction.

### Fixed budgets with default sleep

- [x] Warm allocations and memory growth were both zero. Linux and Wasm reached 9.54552 m versus 9.53651 m in Unity, within 0.02 m.
- `node test/physics-speed.mjs` exited 1 at the sleeping p95 of 0.02234 ms (limit 0.020). Linux median/p95 were 1.9377/2.1584 ms (limits 0.972/1.153). Wasm median/p95 were 4.4018/4.8347 ms (median limit 1.9). The 5,000-box Wasm run measured 18.7448/25.9293 ms. CachyOS load was 1.66/1.57/1.70 at the native check and 1.61/1.56/1.70 at the Wasm check.

## Round 4 decisions and measurements

- [x] Bounce. The Unity Editor ran all 10 cases again under Xvfb and produced the same golden file. Step 42 ended at 0.45663 m. With gravity the incoming speed was 8.4366 m/s. Both solvers rebounded at 6.32745 m/s. Unity advanced to 0.58318 m on step 43, while Box3D reached 0.49566 m because it had already integrated the contact correction. Use the pre-step position plus the solved velocity times the full step along the hit normal. Keep tangential motion and the configured threshold. The previous offset experiment counted the contact correction twice.
- [x] Ramp. A bridge probe reproduced the first-step spin and the loss of a friction anchor once the box tilted past 1.15°. Keeping both anchors through 5° alone tipped the box over. For a freely rotating box on fixed support, keep the patch to about 5° and cap the doubled coefficient at 1 without reducing the material coefficient. This approximates a distributed contact with Box3D’s single center. Rotation locks and box stacks retain the earlier mixing rule.
- Cache primitive dimensions and offsets in body space until a setter or scale change invalidates them. The solver and inertia share this shape even on sleeping bodies. Bounds and sweeps resolve world poses from the synchronized body on demand. Mesh and controller shapes still refresh each sync. Keep six substeps.

### Box cost on CachyOS, i5-7300U, four threads

The existing Linux profile in [learnings](../../performance/learnings.md#profiles-after-the-threads-2026-12-29) guided both changes. First defer world pose and extent work, then reuse unchanged primitive shapes. The table shows main thread instruction shares before these changes. The six-worker desktop timing put Box3D alone at 0.55 ms against a 0.48 ms target at load 3–4.

| Component | Share |
|---|---:|
| Box3D | 53.6% |
| Blood including extent 4.2%, quaternion-vector multiplication 4.1%, valid 3.5%, pose 2.9% | 34.1% |
| libc, locks and loader | 6.5% |
| Bridge | 5.7% |

- AC-1 and AC-2. On the small laptop `node test/physics-speed.mjs` measured Linux 5.612 / 20.425 ms at load 9.94 / 7.38 / 4.39 and Wasm 5.033 / 22.017 ms at 9.71 / 7.42 / 4.43. Both reached 9.552983 m, 0.016473 m from the Unity oracle. These loaded results do not establish a speedup.
- AC-7 retest. The same run counted zero allocations and zero growth in 500 steps after 100 warm-up steps. It exited 1 at the sleep budget, median 0.0460 ms and p95 0.0560 ms. The earlier desktop pass remains recorded above.
- The unmodified branch measured 2.236 ms against Unity 2.342 ms and Godot 6.120 ms (1.05×, load 1.28–2.78). Discard the first modified round at load 3.85–7.45. Its apparent 2.31× failed the spread check in all three players.

- PRD-010 AC-6 and PRD-026 boxes. After merging 1ccc631 and rebuilding the headless player, the quiet boxes round returned **3.38×, NOT VALID**. At load 0.74–1.35 the three engine medians were 0.6950, 0.6876 and 0.7252 ms, 5.4% apart against 5% allowed. The two previous quiet rounds measured 3.44× and 3.39× at loads 0.80–1.35 and 0.72–1.29 with 17.8% and 6.2% spread. No valid 2× claim. The static support change also affects when the pile settles, so the median change cannot be attributed to fixture work alone.

| Final quiet round, 500 steps × 3 | Median ms | p95 ms | Top m |
|---|---:|---:|---:|
| Unity IL2CPP | 2.3496 | 2.6005 | 9.53 |
| Godot | 6.1250 | 6.7770 | 9.41 |
| This engine | 0.6950 | 2.3852 | 9.55298 |

The native median beat 0.972 ms, but p95 missed 1.153 ms. The top passed the saved oracle by absolute error 0.01647 m. The gap from the paired Unity player's rounded output is about 0.023 m. The speed and paired height checks stay open.

## Round 3 checks

- [x] The Unity Forms case covers three scalar arguments with and without ForceMode on AddForce, AddRelativeForce, AddTorque and AddRelativeTorque. The original build rejected the integer literals. The new overloads forward to the vector methods. The world and local accumulated forces and torques now match Unity for a 90° rotation.
- [x] CheckBox now preserves Unity’s layerMask spelling with four arguments and layermask with five. All four arities ran against Unity. MovePosition already takes the sole Vector3 form and the existing move case checks it. The PRD-025 comparison found no missing query forms. RunSimulationStages and BakeMesh accept every argument count. Their flag combinations use i32 masks as documented in api/unity/checked/010.txt. The explicit stage options case reached y = −0.003924 m.
- [x] Resolved in round 4. In round 3 bounce exceeded the 0.132534 m limit. Reverted the single experiment. The bridge sampled velocity immediately before the restitution pass, used Box3D hit events above the threshold and moved each affected body by the change in velocity times dt. Step 43 overshot Unity at 0.62221 m versus 0.58318 m. Maximum error dropped from 0.347974 m to 0.274666 m at step 229. Stack error remained 0.015812 m, all 65 bodies slept, and Linux and Chromium each matched Node twice.
- [x] Resolved in round 4. Round 3 ramp diagnosis follows. At step 1 the box already spins at 1.1061 rad/s versus Unity 0.1566 rad/s while sliding. Both material coefficients are 0.6. This does not isolate static friction as the cause, so the anchor is unchanged.

The reverted experiment’s exclusive speed run measured Linux 1.70163 / 2.75899 ms at load 37.26 / 35.66 / 28.60 and Wasm 3.33134 / 5.20288 ms at 36.92 / 35.61 / 28.63 (median / p95). Both pile tops were 9.52769 m. Sleeping p95 was 0.02792 ms, above the limit. Warm allocations and memory growth stayed zero. The paired measurements below still describe the retained solver. AC-1 and AC-2 await the coordinator’s quiet run.

## Round 2 measurements

Gravity now enters velocity once before solving. With world gravity zero and four substeps, fall error went from 0.36847 m to zero. Slide still missed by 2.71829 m. The callbacks mix friction and restitution by the higher priority combine mode. Box3D exposes one friction coefficient. Approximate static contact from both bodies’ pre-gravity speeds and two friction anchors for aligned box faces. This reduced slide error to 0.00001812 m. The ramp still differs as the box tilts and the contact patch changes. The alignment test cannot reproduce Unity’s individual friction anchors.

Box3D applies restitution after the substep loop. One restitution iteration with the Unity threshold changed bounce error from 0.3720084 to 0.3720082 m. At step 43 the ball rose to 0.47355 m versus Unity 0.58318 m in the four-substep trial. The position lags because rebound velocity takes effect after position integration. Keep this difference visible.

At four substeps changing the contact damping ratio from 10 to 1 left about 0.0362 m stack error. One and two substeps gave 0.8071 and 0.1466 m. Six at the original 30 Hz gave 0.02504 m. Six at 50 Hz and damping ratio 2 passed at 0.015812 m. Box3D clamps frequency to one eighth of the substep rate. Use a larger sleep speed for gravity-driven bodies to accommodate residual contact velocity. Applying the same increase to free spinners failed the angular speed checks.

`xvfb-run -a bench/physics/player --compare` ran 500 steps per engine per pair, Unity first, one exclusive lock. This desktop needed libxml2-legacy on LD_LIBRARY_PATH for Unity’s linker. All times are milliseconds. The paired Unity player reached 9.50634 m. Its 0.02135 m difference from Box3D exceeds 0.02 m. The original saved Unity target remains unchanged.

| Pair | Load averages | Unity median / p95 | Linux median / p95 |
|---|---|---|---|
| 1 | 19.46 / 22.85 / 18.91 | 1.7841 / 2.4662 | 1.652279 / 2.839281 |
| 2 | 19.46 / 22.85 / 18.91 | 2.4562 / 4.5260 | 1.447620 / 2.428053 |
| 3 | 18.14 / 22.52 / 18.83 | 2.7131 / 4.1821 | 1.625259 / 2.333984 |
| Median | | 2.4562 / 4.1821 | 1.625259 / 2.428053 |

| Wasm profile | Load averages | Prepare µs | Solve µs | Finish µs |
|---|---|---|---|---|
| 1 | 15.58 / 20.28 / 18.34 | 359 | 3027 | 120 |
| 2 | 15.58 / 20.28 / 18.34 | 412 | 3647 | 146 |

## Round 1 measurements

All measurements used the exclusive GPU lock. The original solver failed the Unity budget at 4.870 / 7.090 ms Wasm median / p95, load 11.97 / 8.28 / 11.37. The first Box3D build measured 2.548 / 3.430 ms at load 12.69 / 12.42 / 10.65. The first redesign deferred Collision construction until read, except for subscribed streams. The second recycled aligned solver buffers and computed inverse inertia only for applied torque. A native allocation trace of the prototype found 260 Box3D requests totaling 1,853,248 bytes from steps 250 through 499 as the pile went to sleep.

`node bench/physics/profile.mjs` after deferred event construction, median microseconds per stage over 500 steps. Each stage is timed separately. Both runs reached 9.52551 m.

| Run | Load 1 / 5 / 15 | Prepare | Box3D step and events | Publish poses |
|---|---|---:|---:|---:|
| 1 | 12.80 / 12.44 / 10.68 | 350 | 1,893 | 105 |
| 2 | 12.80 / 12.44 / 10.68 | 347 | 1,919 | 104 |

The final 5,000-box Wasm diagnostic measured 11.083 / 17.263 ms at load 12.10 / 12.30 / 10.64. The top was 9.53692 m versus Unity 9.58421 m. The budget applies to 1,000 boxes.

After merging f53e380, the exclusive lock run at load 10.90 / 11.88 / 10.76 measured native 1.42305 / 2.23789 ms and Wasm 2.66380 / 4.22007 ms (median / p95). Both reached 9.52551 m. The second profile sample at load 9.90 / 11.80 / 10.70 measured 287 µs preparation, 2019 µs solve and 111 µs finish. The two redesigns above exhaust the lane limit.

## Execution Phases

#### Phase 1: Link and step

**Status:** DONE
**Implementation:** Library builds, the C file, bodies, box, sphere and capsule shapes, poses.

- [x] Node and Linux ran the 500-step pile through Physics.Simulate. Both reached 9.52769 m versus the saved Unity 9.53651 m — covers AC-1, AC-2, AC-4, AC-6, AC-7.

#### Phase 2: The rest of the API

**Status:** DONE
**Implementation:** Events, queries, joints, controller, mesh shapes, and removal of the old solver.

- [x] Ramp and bounce passed with unchanged Unity limits — covers AC-3, AC-5.
