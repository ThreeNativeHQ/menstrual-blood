# PRD-026 campaign, 2026-12-29

These are CPU profiles on the shared Ryzen 9 5900X. No wall time or rival factor qualifies. The headless app builds the frame and discards GPU commands. Counts include the driver. They cannot establish GPU parity.

## Repeating the profile

Use the server build of `bench/cases` from `tools/speed-gate`, with Blood 304e45c1, release and `--symbols`. Clang rejected column 115402 on a generated mesh line. The local BLOOD_CC wrapper set oversized LLVM DILocation columns to zero for both arms. It changed no instructions in the IR.

In a temporary copy of `drive.py`, keep setup and the mannequin load. Run 600 iterations of bench_step and frame with time in ms equal to frame index × 1000 / 60. Count the last 500. For boxes start immediately and stop at step 500. Use `perf record -e cycles:u -c 200000` for self samples and three separate `perf stat -e instructions:u,cycles:u` runs. Use `-D -1 --control=fifo:ctl,ack` and acknowledge enable and disable around that interval. Starting disabled with prctl alone produced zero samples. Check bench_value through the gate's same_work after each run.

## Where cycles went

First pass at load 17.85/15.25/12.65. Each row gives millions of retired instructions across the counted interval, rounded to one decimal. The particle case still failed at this point and has no row in this pass.

| Case | Three counts (M) | Self samples | End state |
|---|---|---|---|
| Cubes | 21309.6, 21339.5, 21339.6 | Frame.mesh 9.47%, GpuCache.choose 7.91%, updateTransforms 7.29% | 10000 |
| Characters | 2542.6, 2542.8, 2542.6 | drawRig 34.95%, Frame.collect 5.96%, copyWords 5.65% | 120 |
| Transforms 1 | 2381.6, 2381.5, 2381.5 | list access 33.56%, Step 27.38%, setLocalPosition 10.66%, stateRoot 9.16% | 10000, depth 1, nonzero sum |
| Transforms 8 | 2980.3, 2980.3, 2980.3 | Step 22.52%, list access 21.75%, resolvePosition 14.23% | 10000, depth 8, nonzero sum |
| Boxes | 14656.4, 14652.2, 14656.4 | Box3D convex solve 7.74%, prepare 7.16%, push 6.21%, warm start 4.23% | 1000, top 9.52769 m |
| Agents | 5303.0, 5303.4, 5303.0 | Detour processSample 28.02%, proximity grid 6.85% | 300, moving 297 |

The coordinator assigned the ThreeBlood work to ub026. Keep Box3D's step, solver and contact work intact. No individual cost in our physics bindings led the box profile (physics_step 1.84%). The navigation owner controls Detour. No changes to either dependency.

## Transform changes

After fixing particle setup, remeasure the baseline and force inlining of stateRoot and Transform.setLocalPosition. This keeps generation and type checks. Loads were 19.79/18.08/14.39 for baseline and 21.42/18.32/14.43 for inlining. Every content check passed.

| Case | Baseline (M) | Inline (M) | Median instruction change |
|---|---|---|---|
| Cubes | 21339.6, 21309.6, 21309.6 | 20788.3, 20818.3, 20798.3 | −2.4% |
| Transforms 1 | 2381.6, 2381.6, 2381.6 | 2035.4, 2035.4, 2035.4 | −14.5% |
| Transforms 8 | 2980.4, 2980.4, 2980.4 | 2628.5, 2628.5, 2628.5 | −11.8% |

The cube median rose from 6.19 to 6.50 billion cycles under load. Retain the change on the repeated instruction decrease alone. The remaining list accessor accounted for 41.74% and 31.64% of transform samples. No handles were cached across structural changes.

The next cube profile put 8.01% in the updateTransforms loop. Read the translation page once for the dirty list and clear QUEUED on the checked row while obtaining its draw matrix. No structural changes occur in the loop. At load 16.94/16.44/14.22, cubes retired 20303.4, 20303.4 and 20293.4 M instructions, a further 2.4% decrease. Cycles were 6.08, 6.10 and 6.39 billion. All three runs returned 10000 cubes. The loop still took 6.94% of samples. The same build returned 120 characters on each run (2511.5, 2512.0, 2512.2 M instructions).

## Particles and navigation

The initial round test failed because the gate omitted both arms. The first particle build returned zero. A debugger stopped at the unsupported Particles/Standard Unlit shader lookup before simulation. Use Unlit/Color like the PRD-014 scenes. The renderer writes instance RGB only. This is no parity gap: see below.

One five-second prewarm via Simulate produced 99601 particles. The engine emits before removing expired particles. At capacity that rejects births before making room. Run the normal emission and simulation once per update, then emit the shortfall before drawing. This adds work, preserves the lifetime, rate, velocity, box, color and size curves, and yielded 100000 live particles on each of four successive native frames. Leave out any speed comparison until the rendering gaps close.

The crowd uses the existing seeded case generator. The rival random generators differ. Check the 101 collider sources at build, sample the mesh for every endpoint and keep the existing tolerance on moving agents. No tolerance applies to population.

At load 15.98/16.59/15.23 the particle profile used 15 warm frames and 30 counted frames because of its cost. Counts were 5984.106, 5984.106 and 5984.106 M. All finished at 100000. Self samples put particleDraw at 13.85%, pow_pos64_norm at 13.74%, particleStep at 10.89% and copyWords at 7.16%. The PRD-014 lane owns the draw and simulation code.

After navigation round 2 (cc1b368), 300 of 300 were moving in the 500-frame profile. Counts were 5861.2, 5861.4 and 5860.9 M at load 10.26/14.59/14.62. Detour processSample accounted for 31.71%, queryItems 6.15% and sampleVelocityAdaptive 5.18%. Keep avoidance enabled.

## Particle parity

The Unity case gives its particles `new Material(Shader.Find("Particles/Standard Unlit"))` and sets no mode. The oracle case `test/speed/unity` measures that material: `_Mode` 0 (Opaque), queue 2000, and a particle with alpha 0.25 on black draws the full colour. So the gradient alpha has no effect in Unity. The Godot case blended (`TRANSPARENCY_ALPHA`), which is other work. It is opaque now, and the gate has no particle gap. `node test/speed.mjs round` was red on the Godot material, then green.

## MSAA and shadow maps, 2026-12-29

Chromium on the desktop NVIDIA card, `GPUDevice.createTexture`, cases 5, 6, 7, 8 and 9: each has a 1280×720 target with 4 samples. The stress scene has 2048² cascade maps. It also has a 2560² map: ThreeBlood keeps the static casters of a cascade with a border of an eighth on each side (`src/lights/csm.blood`), so the visible cascade stays 2048².

## Physics

The initial profile put physicsSync at 0.96% and physicsAbs at 0.80%. Two probes targeted the box extent calculation. The solver, tolerances and simulation step stayed fixed. Each run returned 1000 bodies and top height 9.5276899338 m.

1. Replacing Mathf.Abs with std.f32.abs directly gave 14444.6, 14440.6, 14450.6 M against 14449.6, 14440.6, 14450.6 M. The ranges overlap almost completely. Reject. Loads 16.63/17.34/15.11 and 17.17/17.50/15.11.
2. Inline physicsAbs, physicsRot and PhysicsShape.radiusOn together. On cc1b368 with the transform changes, baseline 14463.6, 14473.6, 14469.4 M at 10.26/14.59/14.62. Probe 14424.3, 14414.3, 14417.1 M at 18.41/17.09/15.35. Keep the 0.36% median instruction reduction. Convex solve alone still accounted for 8.99% in that baseline.

## Script churn

Build `bench/scripts` as a native cdylib using the runtime build layout and the same symbol flags. The original build failed on Motion.Idle and Motion.Running because the lowerer resolved UnityEngine.Motion. Name the local enum BenchMotion in both profile arms. Call setup(3), warm 200 ticks and count the next 400. Check all 10000 positions after tick 600. Each replacement starts at zero and moves up 0.016 m per tick, so the expected Y is (119 − slot % 120) × 0.016 within 1e-5, with X and Z zero. All profiles passed.

Before the navigation merge the counts were 1802.7, 1801.6, 1802.2 M at load 20.73/17.86/14.16. The generated script callback took 21.85% of self samples, compact 16.52%, compactChildren 10.01% and groupOf 4.53%. Rebuild the reference on the merged tree for the comparison.

| Design after cc1b368 | Load | Three counts (M) | Outcome |
|---|---|---|---|
| Original accessors | 10.86/13.67/14.29 | 1810.3, 1810.1, 1810.0 | Reference |
| Transform changes alone | 16.54/16.73/15.26 | 1826.9, 1827.2, 1827.1 | Regression of 0.94%, groupOf at 6.29% |
| Also reuse the first stateRoot read inside world() and scripts() | 11.29/13.66/14.28 | 1761.6, 1762.2, 1762.4 | Keep, 2.65% below the reference |

The local variables live only for the accessor call. Keep creation, destruction, ordered compaction and lifetime checks in the measured workload.

## Component access, 2026-12-29 (CPU lane)

500 counted frames, `perf stat -e instructions:u,cycles:u`, three runs a build. Instructions repeat to 0.1 M. Step times are the p50 of `drive.py` on threads 0-5,12-17 with load 3 to 7, so they are not valid round numbers. Build the server app with `--release --symbols` and count with `perf stat -D -1 --control=fifo:...` around frames 100 to 600.

Levers, each on top of the one above. Millions of instructions (and cycles):

| Lever | transforms1 | transforms8 | cubes | characters |
|---|---|---|---|---|
| Start (d4e56a2) | 1954 (494) | 2610 (671) | 14327 (3950) | 1710 (690) |
| `@inline(always)` on `std.web.spareWord` (ThreeBlood) | 1483 | 2135 | | |
| Inline `at`, `len`, `setAt` and `after_` of a List field | 1158 (380) | 1818 (505) | | |
| Read a `Vector3` position one axis at a time | 1158 (305) | 1774 (475) | 14106 | 1690 |
| Transform page in its own word of the thread block | 957 (243) | 1570 (422) | 13860 (3688) | 1685 |
| `markBranch` loops the last child; resolved parent read without a call | | 1382 (420) | | |

Step p50: transforms1 0.207 ms to 0.098 ms, transforms8 0.273 ms to 0.155 ms.

The 12-byte `Vector3` copy was the largest single cost after inlining: Blood writes it as 8 and 4 bytes and reads y and z back as one 8-byte load at another offset. The processor cannot forward that, and 23% of the samples sat on the next instruction. The count of instructions does not change, only the cycles: 374, 352, 359, 354, 362, 369 M against 319, 311, 298, 296, 301, 303 M.

The drawn cases, open:

- Cubes: `Frame.mesh` 16%, `GpuCache.choose` 14%, `f64.sin` (the case's own `Mathf.Sin`) 9%, `Frame.pass` 6%, `syncRows` 5%, `updateTransforms` and `dequeueMatrix` 10%. The work is one draw for each renderer. Only GPU instancing removes it, and this engine draws `enableInstancing` materials one by one.
- Characters: `drawRig` (ThreeBlood) 49%, `Frame.collect` 7%. Inside `drawRig`: the palette and world stores, `product32` and the quaternion normalize. `acos`/`sin` of the slerp are rarely taken on this clip (under 2%).

The Wasm build gets the same gain. `bench_step` in Node, p50 of 2000 steps, three pairs: transforms1 0.174, 0.177, 0.178 ms to 0.140, 0.140, 0.148 ms. transforms8 0.284, 0.286, 0.290 ms to 0.211, 0.214, 0.209 ms.

## Characters: rig sample, 2026-12-29

ThreeBlood `drawRig`: try the key at the evenly spaced place before the binary search, and leave the zero row out of the parent times local product. Characters went from 1688.6 to 1622.8 M instructions per 500 frames (three runs each), 3.9% of the frame. This is far from 2x: the rest is the palette and world stores, the second matrix product and the quaternion normalize, for 7,800 joints a frame on one thread.

## Automatic GPU instancing, 2026-12-30 (CPU lane)

Lever kept: renderers of one `enableInstancing` material and one mesh share one `InstancedMesh`. Their nodes leave
the scene. Instruction counts, 500 frames, 10,000 moving cubes: 13,826 M without the groups, 3,728 M with them
(-73%, 3 equal runs each). transforms1 does not change (957 M). Unmeasured: wall time and Wasm.

- The GPU draw count does not change. ThreeBlood already merges equal draws. The gain is CPU time only.
- Found on the way: `AddComponent<MeshRenderer>` started with shadow casting and receiving off. Unity starts with
  both on.
- A hard shadow edge needs a 1280 x 720 reference and a 4,096 shadow map to reach 0.99 against Unity.

## First quiet rounds, 2026-12-29

ThreeBlood 1.1.1, before the thread levers below. p50 ms, three runs each, load 3 to 8. Factor: the faster rival over this engine.

| Case | Unity | Godot | This engine | Factor | Why not valid |
|---|---:|---:|---:|---|---|
| transforms1 | 0.174 | 1.518 | 0.152 | 1.15× | Godot 5.0% apart |
| transforms8 | 0.318 | 1.812 | 0.219 | 1.44× | this engine 20.7% apart |
| updates | 0.442 | 0.655 | 0.045 | 9.9× | Unity 6.2% apart |
| boxes | 0.955 | 1.805 | 1.289 | 0.72× | this engine 7.3% apart |
| cubes | 2.569 | 0.651 | 1.433 | 0.45× | valid |
| characters | 0.497 | 1.781 | 0.419 | 1.20× | Unity 5.0%, Godot 6.2% apart |
| agents | 0.667 | 0.368 | 1.032 | 0.36× | Godot 6.7% apart |

`particles` stopped: one Unity run reported 99,999 live particles. The gate now accepts 10 short.

## Threads, 2026-12-29

The first quiet rounds put `boxes` at 0.72× and `agents` at 0.36× the faster rival. Both rivals step physics and the crowd on their job threads. This engine used one. `perf_event_paranoid` allows self samples only, so temporary `clock_gettime` timers in `tools/box3d/bridge.c` split the step.

**Box3D** has its own scheduler: `workerCount > 1` without task callbacks starts it. The bridge asks for one worker for each core of the process, at most 8, and its block pool takes a lock. A/B of the boxes step on the 12 CPUs of the gate, three runs each, load 3 to 4:

| Build | Cores | p50 ms | p95 ms |
|---|---|---|---|
| One worker | 6 | 1.34, 1.45, 1.33 | 1.55, 1.65, 1.54 |
| 2 workers | 2 | 1.08, 1.07, 1.07 | 1.34, 1.32, 1.18 |
| 4 workers | 4 | 0.97, 0.95, 0.90 | 1.15, 1.12, 1.04 |
| 6 workers | 6 | 0.85, 0.84, 0.84 | 0.96, 0.97, 0.93 |

Every run ended with a top height of 9.527689933776855 m. `test/physics.mjs` passes its replays: 8 workers on Linux equal the one-thread browser build byte for byte (PRD-023 AC-4). Of the 0.83 ms step, `b3World_Step` takes about 0.55 ms, the bridge 0.1 ms and `src/physics` about 0.2 ms. Twice Unity's speed is 0.48 ms, less than `b3World_Step` alone. The bridge asks Box3D for one substep per solver iteration (6). Fewer substeps change the motion, so that setting stays.

**Detour** was 84% of the self samples of `agents`: avoidance sampling 39%, navmesh queries 34%, crowd loops 11%. Engine code was 8%, frame build 4%. `tools/recast/crowd.patch` runs four per-agent loops of `dtCrowd::update` on worker threads (`parallel.h`): neighbours and boundaries, corners, avoidance, and the move along the mesh. Each worker has its own `dtNavMeshQuery` and `dtObstacleAvoidanceQuery`. The loop bodies are Detour's.

A/B of the `agents` main thread on the 12 CPUs of the gate, load 7 to 16: one thread 1.13, 1.04 and 1.02 ms p50, six workers 0.46, 0.46 and 0.45 ms (p95 1.54, 1.12, 1.06 against 0.53, 0.64, 0.58). 300 of 300 agents moved (299 in one old run). `test/navigation.mjs --native` passes its Unity comparisons, and 300 agents stand at the same places after 120 frames, bit for bit, with 6 workers on Linux and with one thread in Wasm.

## Profiles after the threads, 2026-12-29

`perf` instruction samples of the Linux player with symbols. They show shares of instructions, not times.

`boxes`, the main thread of 500 steps (it runs 57% of the instructions, five Box3D workers run the rest):

| Share | Part |
|---:|---|
| 53.6% | Box3D (`b3*`) |
| 34.1% | engine (Blood): `PhysicsShape.extent` 4.2%, quaternion times vector 4.1%, `valid` 3.5%, `pose` 2.9% |
| 6.5% | libc, locks, loader |
| 5.7% | physics bridge (C) |

`agents`, the whole frame of 500 frames, all threads:

| Share | Part |
|---:|---|
| 34.5% | avoidance sampling of Detour (on the workers) |
| 29.9% | navigation mesh queries and math (mostly on the workers) |
| 17.5% | engine (Blood) on the main thread: render path first, the agent code under 4% |
| 10.9% | crowd loops and proximity grid |
| 7.4% | bridge, libc, frame |

Why 2× stays open: `boxes` needs 0.48 ms and `b3World_Step` alone takes about 0.55 ms. `agents` needs about 0.19 ms (half of
Godot in the first round) and the serial engine code alone is near that. Next lever for `boxes`, not tried: compute the
extent and the pose of a fixture only when a query needs it. It cannot reach 2×.

## Paired rounds without drawing on a small quiet machine, 2026-12-29

**Machine: CachyOS laptop, Intel i5-7300U, 2 cores, 4 threads.** Headless players, built on the desktop. `tools/speed-gate
--round <case>` ran there, three runs each in turn A B C, with the same work checks. Its quiet limit was load 1.5, not 8.
p50 ms. These are not the numbers of the desktop table.

All 4 threads (Box3D and the Detour crowd use 2 workers):

| Case | Unity IL2CPP | Godot | This engine | Factor | Runs apart |
|---|---:|---:|---:|---:|---|
| updates | 1.294 | 1.565 | 0.078 | 16.55× | at most 3.5% |
| boxes | 2.351 | 6.130 | 2.313 | 1.02× | at most 1.5% |
| agents | 1.763 | 0.732 | 1.120 | 0.65× (1.57× Unity) | at most 1.2% |

One thread on each core, so one worker (all three engines limited the same way):

| Case | Unity IL2CPP | Godot | This engine | Factor | Runs apart |
|---|---:|---:|---:|---:|---|
| updates | 1.266 | 1.574 | 0.078 | 16.23× | at most 1.5% |
| boxes | 2.494 | 7.053 | 2.894 | 0.86× | at most 1.0% |
| agents | 2.214 | 0.960 † | 1.722 | 0.56× (1.29× Unity) | † Godot 7.4%: not valid |

Same work: boxes end at 9.53 m (Unity 9.53, Godot 9.41). Agents moving of 300: this engine 299, Unity 297 to 300, Godot 300.
The second worker gives `boxes` 20% and `agents` 35% on this machine.

- Open, found by scene 78: a light `cullingMask` darkens an excluded renderer as Unity does, but the renderer
  still casts a shadow from that light. Unity casts none. The path is the same with and without instancing.

## Paired transform rounds on the small laptop, 2026-12-30 (CPU lane, commit 8178ed4)

CachyOS laptop (i5-7300U, 4 threads), headless players, Unity, Godot and this engine in turn, 3 runs each, load
under 1.5. Script step p50 in ms (median of 3 runs).

| Case | Unity | Godot | This engine | Factor |
|---|---:|---:|---:|---:|
| transforms1 | 0.816 | 3.787 | 0.174 | 4.7× |
| transforms8 | 0.798 | 5.143 | 0.278 | 2.9× |

These numbers are for this machine only. The desktop round is still open.
- Lever kept: `updateTransforms` marks an instance batch for upload once, not once for each member. 10,000 moving
  cubes: 3,804 M to 3,464 M instructions (-9%), 1,221 M to 1,110 M cycles (3 runs each).

## Agents and cubes, what is left, 2026-12-30 (CPU lane)

- `agents`, main thread (30% of all instructions, the rest runs on the crowd threads): Detour 68% of it (its own
  share of the parallel loops first), this engine 20%. No engine change can halve this. Not tried: more workers
  than one for each core.
- `cubes`: 25% is `std.f64.sin`, which the case calls through `Mathf.Sin`. It already is a short libm kernel.
  A faster `f32` sine gives other last bits than Unity, so it stays.

## Cubes wall time, 2026-12-30 (CPU lane)

Small laptop (i5-7300U), 10,000 moving cubes, no drawing, main thread p50 ms, three pairs in turn, load under 1.6.
Without the instance groups 5.21, 6.76, 4.56. With them 2.72, 2.64, 1.93 (median -49%). The levels move between
rounds, and each pair gains. No Unity or Godot number: the drawn case needs a window.

## Characters: rigs on the crowd threads, 2026-12-30 (CPU lane, ThreeBlood 1.1.5)

ThreeBlood poses the skeletons that the last frame drew as one list of jobs (`setRigRunner`). The engine runs them
on the threads of the crowd (`nav_rigs`). The browser build has one thread and the same result.

- Main thread, 500 frames, 120 characters, 6 workers: 1,623 M to 932 M instructions (-43%), 703 M to 428 M
  cycles (-39%). All threads: the same instructions, 17% more cycles (the main thread reads what a worker wrote).
- Small laptop (2 cores, 4 threads): no gain. Script and frame p50 stayed at 0.74 to 0.80 ms in the quiet runs,
  and that machine gave two levels (0.76 and 1.5 ms) for both builds.
- Unmeasured: the wall time on the desktop, which decides this case.

## Browser CPU cases, first numbers, 2026-12-30 (CPU lane, commit 0e868ee)

CachyOS laptop (i5-7300U, 2 cores, 4 threads). Unity IL2CPP and Godot headless native, this engine in headless
Chromium 1260 on the Intel GPU, in turn, 3 runs each, load under 1.5. p50 ms of the number of the gate. Factor: the
faster rival over this engine. PRD-026 AC-6 needs 1.0.

| Case | Unity native | Godot native | This engine, browser | Factor |
|---|---:|---:|---:|---|
| transforms1 | 0.810 | 3.805 | 0.860 | 0.94× |
| transforms8 | 0.805 | 5.135 | 0.910 | 0.88× |
| updates | 1.223 | 1.550 | 0.675 | 1.81× |
| boxes | 2.344 | 6.232 | 6.095 | 0.38× |
| agents | 1.773 | 0.736 | 3.365 | 0.22× (Godot runs apart) |

- `boxes` and `agents` run Box3D and Detour on one thread in the browser. The native rivals use their job threads.
  Box3D is 86% of the `boxes` step in Wasm and already uses SIMD128. No engine lever closes 0.38×.
- The same Wasm runs `transforms1` in 0.36 to 0.41 ms in a Node loop and 0.86 ms in Chromium, which also draws each
  frame on the same two cores.

**Lever kept: a `List` read of a handle or a number has no closure.** The lowered `at` read the Vec through
`Ref.edit`, and the closure stayed a call for each element. It now loads the pointer and the length.

- Wasm, Node, quiet laptop, three pairs: `transforms1` 0.2556 to 0.2250 ms (-12%), `transforms8` 0.3996 to
  0.3650 ms (-9%).
- Native, 500 frames: instructions 959.6 to 944.6 M, 1,384.0 to 1,369.6 M, cubes 3,465.6 to 3,305.6 M (-5%).
- Chromium with the lever, v1.1.7, quiet, 3 runs: `transforms1` 0.800 ms against Unity 0.812 (1.02×, pass),
  `transforms8` 0.880 ms against 0.801 (0.91×, missed). A first rerun is not valid: another load hit the laptop.

## Sample game CPU profile, 2026-12-30 (ua026d)

The unofficial 0.345 ms vs 0.522 ms p50 in the brief misses 2× (1.51×). NIGHT rules out a new Unity round. These are CPU counters only. The native player uses `game_app` at 1920×1080, 4× MSAA, default sky, muted audio and no input. VeryHigh selects 4096 for the atlas. `lightUpdate` halves the side for four directional cascades, so each is 2048². No quality change.

Ryzen 9 5900X, RTX 2080 Vulkan, Blood 304e45c1 release with symbols, ThreeBlood 902587f. Same debug-column workaround as above. The desktop queue held the card gate and ran at idle priority on 6–11,18–23. At load 5.69/5.15/3.71, `perf record -D 3100 -e cycles:u -c 480000` gave 33,605 samples. The largest named Blood functions were `write_uniforms` (1.74%) and `ownBinding` (1.21%). The driver has no usable function names.

For the split, a local forwarding library enabled perf via its control FIFO at frame 500 and disabled it at 4500. Load 5.51/5.66/4.16, `perf record --user-callchains --call-graph dwarf,4096 -e cycles:u -c 800000`, 5,809 samples. Count each sample once by subsystem on its visible stack, falling back to its instruction pointer. Truncated stacks leave some work in general draw, driver and library rows. Percentages measure CPU cycles, excluding blocked time and GPU work.

| Rank | Work | % |
|---:|---|---:|
| 1 | NVIDIA driver, unresolved | 27.96 |
| 2 | Blood draw preparation and encoding | 22.38 |
| 3 | Host command encoding and remaining wgpu work | 15.01 |
| 4 | Navigation | 7.39 |
| 5 | Other native host | 5.35 |
| 6 | Unattributed libc | 5.30 |
| 7 | Shadows including cascade setup | 4.08 |
| 8 | Physics | 3.55 |
| 9 | Scripts and loop | 1.76 |
| 10 | Animation | 1.36 |

Transforms 1.14%, buffer and texture writes 0.72%, input and host records 0.65%, submit 0.46%, acquire and present 0.45%, sky 0.41%, audio 0.38%, particles and trails 0.02% (one sample). Other app and unknown 1.63%. Shared shader and driver work cannot be divided by draw from these samples. Only 19 leaf samples named Box3D, with no clear worker wait hotspot. The three wardens fit in Detour's serial block of eight. Leave scheduling alone.

**Kept for the windowed game** on [ThreeBlood frame-game](https://github.com/ThreeNativeHQ/threeblood/commit/bef4bbf96591afe91e191e44a106bc9ee37e2557), pending integration. Within a uniform value only mat3 needs padding. Compute its column offset with a constant divisor and copy other values in order. Four variable divides in the compiled writer became zero. No change to array stride. This checkout still uses the released dependency.

After updating to 0e868ee, rebuilt both players and alternated them with seed 42. Each row covers 4,000 frames of the uncapped window with the same FIFO boundaries as the profile. `perf stat -e instructions:u,cycles:u` includes the host and workers. Both window medians fell, instructions by 2.54% and cycles by 0.72%. The cycle difference is small on a shared desktop.

| Build | Load | Instructions M | Cycles M |
|---|---|---:|---:|
| Original | 6.23/5.35/4.61 | 6236.21 | 4586.20 |
| Packed | 5.66/5.26/4.59 | 6077.84 | 4558.56 |
| Original | 5.37/5.21/4.57 | 6232.77 | 4580.98 |
| Packed | 4.85/5.10/4.54 | 6074.72 | 4542.34 |

The window reports an initial 1280×720 attachment vs 1920×1080 resolve mismatch on both builds before counting. Both settle at 1920×1080 with zero losses. One earlier original player crashed before frame 500. Exclude that incomplete round. For offscreen checks a local start wrapper supplied 1920×1080 directly. PNG bytes matched at frames 5, 90 and 240 at 60 Hz and 4501 at 1 ms per step. Capture alone showed no consistent gain (three runs each at load5 5.35–5.47, median instructions 11284.04 → 11291.71 M, cycles 8207.90 → 8228.01 M). Keep the claim limited to the window. No Unity comparison or GPU speed claim.

## Sample game startup and GPU timing, 2026-12-30 (ua026e)

Discard the earlier 0.345 ms window baseline and its implied 1.51×. The viewport in the CSV metadata described the surface, even when the game failed to draw. With the original v1.1.5 host and the gate's game, 20 of 20 X11 starts logged a 1280×720 color attachment resolving to a 1920×1080 texture. Of the 23,811 samples in 19 completed runs, 17,224 read 0.0000 ms on the GPU. The measure host resized its surface but sent resize events to the app only in interactive mode. That invalidated the command encoder containing the timestamp writes. Forward the same resize in both modes. The speed gate now rejects a WebGPU validation error even if the player exits successfully.

Start 8 died with SIGSEGV. A second crash in the regression test had the same instruction pointer relative to app.so. Both stopped in Box3D's tree proxy creation. In the first core, body 9 had a null ID. Its capsule used body index −1 and read 0x610 as the tree type. Replaying the warden's quaternion (0, 0.926979184, 0, 0.375115871) gave squared length 1.0000023842 in float32, exactly the excluded upper bound at 20 epsilons. Box3D rejected the body before creating its shape. Normalize rotations outside the unit tolerance at creation and on transform changes. Keep valid rotations untouched. The isolated C replay went from a null ID to a valid body.

With both fixes, `node test/game-start.mjs <player-game>` completed 20 starts at 1920×1080 with 4× MSAA and unchanged VeryHigh shadows. Every measured row had a positive GPU time. The host fix requires the separate ThreeBlood branch. The dependency pin stays unchanged pending coordinator integration.

### GPU profile

RTX 2080 Vulkan, X11, seed 42, uncapped, one second settling and one second sampled through desk.sh during NIGHT. Temporary native timestamp queries bracketed the first draw inside each render pass, the remaining draws and the pass end. This includes transitions and clears in the first interval and store and resolve in the last. The driver can overlap work. Present is outside the command encoder, so the table reports the CPU duration of queue.present separately. There was no extra full-screen copy. The multisampled color resolved straight to the surface.

| Median µs | Original shadow path, load 16.12/9.82/6.53 | Direct redraw, load 10.31/11.32/7.76 |
|---|---:|---:|
| Cascades 1, 2, 3, 4 | 75.14, 67.49, 66.43, 67.10 | 16.38, 11.87, 10.62, 10.24 |
| All shadow passes | 275.94 | 49.31 |
| Sky and pass start | 69.86 | 66.56 |
| Main geometry | 186.37 | 184.67 |
| Store and 4× resolve | 37.54 | 37.50 |
| Remaining encoder work | 1.06 | 0.93 |
| Whole GPU interval | 571.39 | 339.71 |
| Present call on CPU | 78.48 | 54.71 |

The first triangle of each cascade copied cached static depth. The four first-draw intervals cost 69.12, 65.54, 65.12 and 65.54 µs. The following caster draws took 1.66, 0.64, 0.38 and 0.19 µs. Test drawing all casters directly instead. The original profile used the pinned renderer with the host resize fix. The alternating pairs below use the same ThreeBlood main base on both sides.

**Kept** on [ThreeBlood frame-gpu](https://github.com/ThreeNativeHQ/threeblood/commit/7735c5e6af4d7407d0a97a93f6c16f709efbf4cb). For anchored cascades with a shadow array side of at least 2048 and at most 128 scene items, skip caching static depths and use the existing full redraw path. The item count is a heuristic. Dense meshes and instanced draws can cost more than their item count suggests. No claim for those workloads. Four 1920×1080 PNGs matched byte for byte against bef4bbf with the resize fix, at frames 5, 90 and 240 at 60 Hz and 4501 at 1 ms. Graphs, render, shadow, instances and screen passed on Debian.

The ordinary host timer, one second settling and two seconds sampling per start, in alternating order. Load is 1/5/15 minutes. The median GPU time across the three runs fell 40.6%. No timed rival ran.

| Pair | Load before | Load after | GPU p50 ms before → after | Frame p50 ms before → after |
|---|---|---|---|---|
| 1 | 6.37/9.39/7.51 | 6.37/9.39/7.51 | 0.5448 → 0.3236 | 0.5964 → 0.3782 |
| 2 | 5.94/9.25/7.48 | 6.27/9.27/7.49 | 0.5482 → 0.3236 | 0.6004 → 0.3816 |
| 3 | 6.27/9.27/7.49 | 5.92/9.14/7.46 | 0.5428 → 0.3256 | 0.5955 → 0.3788 |

**Rejected** the second prototype, moving the sky after opaque draws and enabling its depth test globally. An opaque material can disable depth writes. Its pixels would still have clear depth and the sky could overwrite them. A camera can also load existing depth. The prototype built, but these cases invalidate the change. Cancelled its queued comparison during the desktop reservation. No timing or picture claim for it. The remaining main geometry and sky already cost about 0.251 ms together before resolve, leaving 0.010 ms of the provisional frame budget for everything else.

## PRD-014h · Particle frame, 2026-12-30

Early profile before the v1.1.9 rebuild. Debian laptop, release `bench/cases/drive.py` case 8, 100,000 live particles at every readback. The driver builds the frame and drops the commands. These are CPU profiles, excluding host submission. `perf record -e cycles:u` was denied (perf_event_paranoid 3). A temporary CLOCK_MONOTONIC probe timed each region. Columns in ms show the last complete 100-frame mean after warm-up. Main p50/p95 are from the whole measured interval.

| Change | Load 1/5/15 | Emission and setup | Simulation | Sort | Instances | Upload copy | Main p50 / p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | 5.11/5.93/6.37 | .001 | 2.234 | .0001 | 12.949 | 1.168 | 16.427 / 17.852 |
| Parallel billboards | 4.10/5.11/6.02 | .001 | 2.335 | .0001 | .737 | 1.205 | 4.232 / 4.553 |
| Parallel constant motion | 6.50/5.79/5.85 | .001 | .458 | .0001 | .805 | 1.349 | 2.582 / 3.534 |
| Right-size attributes | 4.74/5.33/5.67 | .001 | .348 | .0001 | .657 | .660 | 1.696 / 2.479 |

The existing simulation-only profile toggles modules cumulatively. Median ms over 50 steps after ten warm steps per configuration, on Debian at 3.44/5.44/6.20 before and 4.98/5.48/5.75 after. Size and color are sampled at readback or draw. Sorting is disabled in case 8.

| Motion | +velocity | +force | +spin | +size | +color |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1.831 | 2.385 | 2.656 | 2.567 | 2.563 | 2.574 |
| .134 | .123 | .121 | .133 | .129 | .140 |

1. Split independent view billboards into ranges of 128 on the existing crowd pool. Reuse exact consecutive age samples for deterministic gradients and curves. Cache the composed basis until scale or angles change. Keep per-seed sampling for random modes. Avoid a quantized table that could change color bytes. Before resizing, all 20 frames of matrix and RGB uploads matched the old bytes with one and multiple workers.
2. Transform constant motion once per step. SIMD advances XYZ and spin together, including on single-thread Wasm. Compact each range independently and close gaps in order. Random force, callbacks and other dependent work keep the ordered loop. The packed particle records stay authoritative for same-frame readback.
3. Reject doubling the batch at the configured limit. It uploaded 12,800,000 matrix bytes and 2,400,000 color bytes per frame. The same 100,000 instances now upload 6,400,000 and 1,200,000. Keep the frame snapshot because a later camera can change the source before the host consumes it. The renderer still copies these bytes.

The supplied quiet desktop round at 7728e50 measured 23.2 ms main here, 4.95 ms in Unity and 0.09 ms in Godot. GPU time was 1.26 ms here and 2.05 ms in Unity. Godot simulates on the GPU. Its 0.09 ms CPU result is out of reach for this CPU simulation with synchronous script readback.

### Matched ThreeBlood v1.1.9 builds

Rebuilt a056d39 and 6ac5357 at 07:28:03 and 07:28:27 MST with ThreeBlood 35630211. Same host, Ryzen 5900X cores 0–5 and 12–17, RTX 2080 Vulkan, 1280×720, case 8 through desk.sh. Alternating runs with three seconds of settling and five measured. All times in ms.

| Pair | Start load A / B | Main A p50 / p95 | Main B p50 / p95 | GPU A / B p50 |
| --- | --- | --- | --- | --- |
| 1 | 7.11 / 5.68 | 19.345 / 19.795 | 2.158 / 2.640 | 1.184 / .309 |
| 2 | 4.90 / 3.96 | 19.510 / 20.812 | 2.129 / 2.645 | 1.252 / .328 |
| 3 | 4.16 / 3.46 | 20.427 / 20.572 | 2.134 / 2.591 | 1.251 / .290 |

All three B medians beat 2.4 ms. A exceeded 5% spread, so the paired ratio is provisional. Over 20 frames at 60 Hz, both arms produced identical bytes for all 100,000 live matrices and colors. Since v1.1.8 only the first upload includes unused capacity. The smaller batch saves 7.6 MB on that first frame. Steady-state uploads are 7.6 MB on both arms.

The separate synchronous simulation gate still fails on Wasm. On the same CPU set, Unity release p50/p95 was .4082/.4391 ms at load 5.00/3.91/5.19, native .1381/.1515 at 4.76/3.88/5.17 and Wasm 1.8468/2.1119 at 4.54/3.85/5.15. Wasm motion alone took 1.8734 ms, then 1.8565 with velocity, 1.8548 with force, 1.8587 with spin and 1.8552 with size. The single-thread loop still reads and writes a full particle record.

### Matched ThreeBlood v1.2.0 builds

Built a056d39 at 07:35:21 MST and 6c69618 at 07:35:49 with ThreeBlood b85f7311. Rebuilt the native host from that tag. All six captures reported two threads with `STRESS_THREADS` unset. Same desktop, CPU set, viewport, timing windows and case as the v1.1.9 pairs. The 20-frame live matrix and RGB digest matched across arms.

| Pair | Start load A / B | Main A p50 / p95 ms | Main B p50 / p95 ms | GPU A / B p50 ms |
| --- | --- | --- | --- | --- |
| 1 | 5.21 / 4.34 | 18.955 / 19.277 | 2.790 / 3.710 | 1.249 / .303 |
| 2 | 4.03 / 3.35 | 18.901 / 19.326 | 2.748 / 3.699 | 1.243 / .338 |
| 3 | 3.26 / 2.75 | 19.018 / 19.544 | 2.787 / 3.721 | 1.231 / .549 |

The median of the three main-thread p50s fell from 18.955 to 2.787 ms (6.8×). Both arms stayed within 2% spread. The default threaded host misses the 2.4 ms target by 0.387 ms. Keep the earlier single-threaded host results separate.

## Stress scene, main thread instructions, 2026-12-30 (CPU lane, 0d79f4d)

500 frames of the `stress` case on the desktop: 6,653 M instructions for the process, 86% on the main thread (about
11.5 M for each frame). Samples of the main thread: 70% engine library, 15% libc. Largest self shares, all in
ThreeBlood: `Frame.signOf` 6.1%, `GpuCache.ownBinding` 4.9%, `GpuCache.choose` 3.3%, `Frame.mesh` 3.3%,
`Frame.collect` 2.3%, `poseJoints` 2.2%. No lever tried here: these files belong to the stress lane.

## Browser drawn cases, where the main thread goes, 2026-12-30 (CPU lane)

Chromium CPU profile on the Debian laptop, 5 s, self time.

- `cubes`: Wasm about 55% (`updateTransforms` 16%, `f64.sin` 9%), `writeBuffer` 22%. One upload of 1,049,230 bytes
  each frame for 0.64 MB of drawn matrices.
- `characters`: `getCurrentTexture` 30% (the page waits for the GPU), `poseJoints` 20%, `writeBuffer` 18% (750 KB
  each frame).

**Lever kept: InstancedMesh uploads only the drawn instances** (ThreeBlood branch `cpu-speed-instance-upload`).
The upload of `cubes` falls to 640,406 bytes. Small laptop, three pairs, main p50: 5.18/4.91/5.49 to
4.54/4.53/4.99 ms (-8 to -12%), fps 167/167/158 to 176/177/168. Instancing pictures pass, and
`test/instance-count.mjs` of ThreeBlood is red without the upload on a count that grows.

**Lever kept: meshes with equal skeletons share one palette** (ThreeBlood branch `cpu-speed-palette`, which holds
the instance upload lever too). The two skins of a glTF character posed once but each wrote its own 65 bone rows.
The `characters` upload falls from 749,586 to 374,801 bytes each frame and `writeBuffer` from 18-23% to 9% of the
main thread. Small laptop, three pairs, main p50: 3.01/3.09/3.53 to 2.49/2.46/2.78 ms (-17 to -21%). All engine
pictures, and the crowd, skinned, animation, playback and glTF tests of ThreeBlood, pass.

**Lever kept: a position whose parent is resolved needs no call** (`resolvePosition` in `src/core/translation.blood`).
Wasm in Node, small laptop, three pairs: `transforms8` 0.3654/0.3605/0.3623 to 0.3331/0.3311/0.3292 ms (-9%),
`transforms1` 0.227 to 0.214 ms (-5%). Chromium gains less: `transforms8` 0.880/0.880/0.870 to 0.870/0.865/0.855 ms
(-1.5%), `transforms1` none. Native: `transforms8` 1,369.8 to 1,349.8 M instructions. The browser `transforms8`
against Unity stays near 0.93×: the same Wasm takes 0.33 ms in a loop and 0.86 ms in the page, which draws between the
steps on the same two cores. No engine lever found for that part.

## Native draw profiles and trials (ua026f, 2026-12-30)

The [official rounds](README.md) at e8436ae supersede the provisional figures. Ryzen 5900X, RTX 2080 Vulkan, X11, CPUs 0–5 and 12–17. The targets from the rounded p50s are 0.325 ms main for cubes and 0.2755 ms per frame for the game. Stress needs twice the measured Unity FPS and a lower p95. Half the Unity frame p50 is 1.0405 ms. Keep the scenes, 4× MSAA and the four 2048² cascades unchanged.

### Where the main thread goes

The coordinator's 500-frame stress sample counted 6,653 M instructions, 86% on the main thread. To trace libc callers, build the gate's server and window players with release symbols (profile on 5c765cc, ThreeBlood 1.1.7, same column workaround as above). Use `perf record --no-inherit --user-callchains --call-graph dwarf,4096` on the main thread. The server runs `drive.py` case 6 for three seconds, instructions:u every 500,000 after 3.2 seconds. The window uses the single-thread host with three seconds settling and five sampled, cycles:u every 600,000 after four seconds. Stack attribution includes inlined functions.

| Stress samples | Server instructions, load 4.90/5.70/4.66 | Window cycles, load 5.43/5.83/4.69 |
|---|---:|---:|
| Total | 68,912 | 31,976 |
| Frame.signOf | 4,158 | 1,234 |
| GpuCache.ownBinding | 4,656 | 1,223 |
| Frame.mesh | 2,161 | 510 |
| GpuCache.choose | 2,003 | 487 |
| Frame.collect | 1,681 | 411 |
| Frame.pass (includes culling and grouping) | 1,485 | 364 |
| poseJoints | 1,678 | 852 |
| libc below tsl.edit and ownBinding | 12,213 | 3,058 |

The last row is inclusive. The others are self samples after folding inline frames. Of 13,484 server libc samples, 8,000 came through std.web.load and 4,312 through std.web.store in `tsl.edit`. That function copies the Graph struct out of root 4 and back for each edit. Another 1,041 came through Vec.append_copy in writePosedRows. These are copies. The libc leaf symbols were unresolved, so no exact libc routine is claimed. The window stack export contained 23,813 nonempty stacks. The remaining samples have no caller attribution.

### Per-pass profile

Temporary host instrumentation on the same desktop. GPU timestamps from the start of encoding to the end of each successive render pass, including clears and stores. CPU intervals from the start of the command stream to the first pass (uploads), between pass starts, and through the last pass. Submit includes encoder finish and wgpu validation. Separate medians in µs, two seconds settling and three sampled. Stress uses only ordinary five-pass frames for the pass split (2,155 frames, six more refreshed a static map).

| Case and load 1/5/15 | App and input | Uploads | Encode shadows | Encode color | Submit | GPU cascades | GPU color and resolve |
|---|---:|---:|---:|---:|---:|---|---:|
| Stress 6.31/6.01/4.72 | 889 | 72 | 3+1+1+1 | 96 | 405 | 178, 213, 207, 203 | 502 |
| Game 6.06/5.96/4.72 | 109 | 11 | 4+1+1+1 | 3 | 118 | 12, 4, 4, 5 | 299 |
| Cubes 5.73/5.89/4.71 | 446 | 93 | — | 3 | 57 | — | 128 |

Stress typically issued five buffer writes, 633 bind group commands, 1,833 vertex buffer commands and 616 index buffer commands. The renderer already caches static casters. Even with the app and submit overlapped, the four GPU shadow passes and color pass together exceed the frame budget. The sample game's color pass alone exceeds its budget. Cubes spend more than their main-thread budget inside the app before the host draws.

### Two trials

Both arms were rebuilt after 06:30 on ThreeBlood 1.1.9. The earlier profiles above describe 1.1.7 only. The ordinary release host ran under desk.sh with the quiet check before each start. Settle for 3 s, sample for 5 s (game 4 s), same thread affinity as the official gate. Each cell gives the three alternating pairs in order, times in ms. These comparisons isolate changes to this engine. The official rival table stays at e8436ae.

**First comparison of one and two threads on stress and cubes.** `STRESS_THREADS=2` copies the frame packet and overlaps the next app frame with host work. The host reports the longer of packet preparation and drawing as CPU time. The single-thread mode adds those intervals. Both wall time and the gated metric improved in every pair. Stress GPU time rose slightly and the frame p95 rose in two pairs. Keep the FPS gain without claiming a tail improvement. These trials did not rerun the rivals.

| Metric | Direct | Two threads |
|---|---|---|
| Stress starting load1 | 7.95, 5.46, 3.93 | 6.47, 4.39, 3.20 |
| Stress main | 1.4217, 1.4225, 1.4176 | 0.8854, 0.9029, 0.8815 |
| Stress GPU | 1.3107, 1.3152, 1.3275 | 1.3299, 1.3324, 1.3455 |
| Stress frame | 1.4984, 1.4995, 1.4961 | 1.3783, 1.3800, 1.3933 |
| Stress frame p95 | 1.6491, 1.6566, 1.8832 | 1.6579, 1.7040, 1.6989 |
| Stress FPS | 656.76, 655.71, 639.41 | 714.78, 711.60, 707.94 |
| Cubes starting load1 | 2.64, 1.87, 1.64 | 2.12, 1.74, 1.87 |
| Cubes main | 0.5507, 0.5547, 0.5525 | 0.4416, 0.4415, 0.4388 |
| Cubes GPU | 0.1638, 0.1641, 0.1645 | 0.1224, 0.1231, 0.1229 |
| Cubes frame | 0.6244, 0.6299, 0.6275 | 0.4432, 0.4431, 0.4393 |

**Keep the shader trial on [ThreeBlood frame-stress](https://github.com/ThreeNativeHQ/threeblood/commit/8505fdfc4a451d0695b50d609b9f1de60931633a) for review.** The shader evaluates four split ranges independently, keeping the last match at a shared boundary. Other counts use the original loop. The earlier 1.1.7 trial lost game FPS in all three pairs, as noted in the commit message. After rebasing on 1.1.9 and rebuilding both arms, GPU p50 fell in all six pairs. The game gained FPS in all three. The stress gain is small, with one FPS tie at the precision shown. The game p95 rose in the last pair from 0.5408 to 0.5743 ms. Keep the pin at 1.1.9 pending review. Compare two threads against two for stress and one against one for the game.

| Metric | Original | Four independent reads |
|---|---|---|
| Stress starting load1 | 7.89, 5.15, 4.37 | 6.45, 4.23, 3.69 |
| Stress GPU | 1.3269, 1.3394, 1.3455 | 1.3263, 1.3353, 1.3435 |
| Stress frame | 1.3756, 1.3875, 1.3941 | 1.3746, 1.3841, 1.3933 |
| Stress FPS | 716.35, 708.94, 707.18 | 716.35, 711.70, 708.76 |
| Game starting load1 | 2.95, 2.22, 1.71 | 2.36, 1.94, 1.99 |
| Game GPU | 0.3278, 0.3277, 0.3256 | 0.3222, 0.3215, 0.3197 |
| Game frame | 0.3845, 0.3824, 0.3847 | 0.3775, 0.3760, 0.3752 |
| Game FPS | 2471.90, 2482.42, 2492.19 | 2509.41, 2543.00, 2539.42 |

On Intel and NVIDIA, all six pairs of thread captures matched byte for byte per adapter (stress and cubes, frozen at 10, 17 and 24 s). The shader captures also matched on both adapters at stress frames 12, 60 and 120 and game frames 5, 90 and 240. Game capture started at 1920×1080 with a 60 Hz step. These checks measure changes relative to the original pictures. They do not establish Unity picture parity.

### Native default and shadow costs

[ThreeBlood b85f731](https://github.com/ThreeNativeHQ/threeblood/commit/b85f7311b416764892152da5b99f8b11f748d3b4) defaults to two threads for windows, measurement and capture. All ten cases inherit the normal host settings. Use `STRESS_THREADS=1` to debug. The app and renderer exchange ownership of two reusable packets. Each packet still takes a snapshot of the streams and upload bytes that the app can overwrite on its next frame. Swapping the 16-word header alone would leave those pointers unsafe. Reuse the relocation list and bound the recycling queue. For captures, collect readbacks before requesting the next frame with its exact clock value. This fixes the old threaded path ignoring the capture step.

With the four independent reads in both arms, the sample game gained FPS in each alternating pair. Same 1920×1080 player and measurement settings as above. The first pair had a higher p95. The GPU alone remains above 0.2755 ms.

| Game | One thread | Default |
|---|---|---|
| Starting load1 | 2.82, 2.75, 2.29 | 2.98, 2.43, 2.22 |
| Main ms | 0.2419, 0.2588, 0.2491 | 0.1710, 0.1723, 0.1686 |
| GPU ms | 0.3184, 0.3175, 0.3215 | 0.3106, 0.3133, 0.3131 |
| Frame ms | 0.3755, 0.3748, 0.38035 | 0.3624, 0.3630, 0.3651 |
| Frame p95 ms | 0.5553, 0.5796, 0.6325 | 0.5804, 0.5734, 0.5795 |
| FPS | 2526.82, 2506.49, 2380.31 | 2628.31, 2636.70, 2614.23 |

**Input costs one extra frame.** A native app under Xvfb cleared red on keyboard input. Count presentations from delivery of each X11 key press to the host through presentation of its marked packet. With one thread all ten keys reached the next present. With two all ten reached the second present. This measures the host queue, excluding compositor and physical scanout.

**Keep the full 2048² depth restore.** Timestamp each render pass after its first draw and at pass end. On the RTX 2080 at load 2.71/3.71/5.57, 3,547 ordinary five-pass stress frames had one paste and two moving draws per cascade (120 instances each), then 608 color draws. Exclude 11 frames with extra passes. Settle 2 s and profile 4 s. The first interval includes setup and clear, the second includes store. Even including setup, the paste was the smaller interval in every cascade. Scissoring previous caster footprints would also need to account for motion of the shadow window.

| Cascade | Paste µs p50 | Moving casters and store µs p50 |
|---|---:|---:|
| 1 | 57.34 | 121.57 |
| 2 | 47.10 | 169.98 |
| 3 | 54.59 | 153.66 |
| 4 | 55.30 | 150.62 |

## Crowd and pose workers, 2026-12-30 (ua026g)

The four lambdas in `crowd.patch` each instantiated `parallel<F>` with a different function-local
`pthread_once_t`. Each call site started another team on the same semaphores. This also reinitialized
semaphores with live waiters. The pose runner uses the same pool from another translation unit.
Move the once flag into the pool. The caller already claims blocks before waiting.

Rebuilt every arm on the desktop between 06:30:30 and 06:31:49 with ThreeBlood v1.1.9
(`3563021`, checked before and after each build). Discard earlier comparisons because the
palette upload changed. No ThreeBlood code or worker interface change. These builds used the
same engine sources before the later parent translation merge.

### Desktop profile

Ryzen 9 5900X, CPUs 0–5 and 12–17, through `desk.sh`, load 3.64/5.20/5.77.
Release server player with temporary monotonic timers around each call. Drive the frame at
60 Hz, skip the first 100 of 600 frames except for boxes (steps 1–500). Each column is an
independent median. Characters omit the window and GPU. Budgets are from the lane brief.

| Case | Work | Main or script µs | Call | Call µs | Budget µs |
|---|---|---:|---|---:|---:|
| Agents | 300 moving | 393.6 | dtCrowd::update | 290 | 182 |
| Boxes | 1,000 awake, top 9.5455 m | 616.0 | b3World_Step | 481 | 467 |
| Characters | 120 | 160.1 | nav_rigs | 49 | 262 |

Both library calls alone exceeded their budgets. Box3D already lets the caller execute tasks
while waiting. Collecting contacts took 13 µs. Dropping events when no callback is registered
would lose events that can be read after the step (`physicsEventCount`). Both libraries already
use `-O3 -ffp-contract=off`. Keep solver and path budgets intact.

### Three alternating pairs per change

Same headless driver without timers. Main p50 in µs for each pair, load at the start of each
batch. All agent runs ended with 300 moving and all character runs with 120 characters.

| Change | Agents | Characters | Load |
|---|---|---|---|
| One pool | 388.5→369.3, 383.1→383.4, 392.2→371.2 | 155.7→159.7, 155.1→157.4, 154.0→155.6 | 3.43/5.13/5.74 |
| Blocks of 8 → 4 on one pool | 374.1→370.6, 367.1→354.8, 362.6→358.1 | 153.3→152.6, 159.3→155.1, 157.2→156.7 | 3.79/5.18/5.75 |
| 256 pause/trywait iterations on one pool, blocks of 8 | 370.7→354.3, 362.9→351.2, 370.0→370.7 | 157.1→153.9, 153.1→157.9, 160.4→152.6 | 3.84/5.14/5.73 |

End load 3.32/4.99/5.68. Keep the initialization fix for semaphore safety. In all three
agent pairs the player dropped from 26 threads to 11 (caller, five Box3D workers and five
crowd workers). Characters alone had six threads in both arms and regressed slightly.
Keep four jobs per block for the three wins in each case over the corrected pool. Reject
spinning. It lost a pair in each case. No overall character speedup established.

### Three-engine rounds with v1.1.9

`tools/speed-gate --round <case>` on the same desktop with the merged parent translation,
four jobs per block and the normal host of v1.1.9. Three alternating rounds per case.
The first characters run skipped two players under load and the first boxes round had Godot
6.4% apart. Repeat those entire rounds with `--no-build`. All three final rounds missed 2×.
The second Godot agents run ended at load 8.25. The gate accepted it, but the lane requires
load below 8, so treat that comparison as provisional.

| Case | This engine p50 ms, three runs | Unity median | Godot median | Factor | Load range |
|---|---|---:|---:|---:|---|
| Agents | 0.3312, 0.3250, 0.3235 | 0.6809 | 0.371 | 1.14× provisional | 5.64–8.25 |
| Boxes | 0.5950, 0.6051, 0.5773 | 0.9379 | 1.832 | 1.58× | 2.07–3.97 |
| Characters | 0.2702, 0.2756, 0.2717 | 0.5071 | 1.724 | 1.87× | 2.97–5.10 |

All three players reported 120 characters. GPU p50 medians were 0.2454 ms here, 0.6546 ms
in Unity and 0.599 ms in Godot. The main thread missed 0.25355 ms.

### Native host v1.2.0

Rebuilt both arms with ThreeBlood `b85f731` and its default two-thread host. The server
remains headless. Three alternating pairs using the gate's launch and same-work checks under
`desk.sh`, load 1.69–4.48. Compare eight to four jobs per block with a single pool.

| Main p50 ms | Pair 1 | Pair 2 | Pair 3 |
|---|---|---|---|
| Agents | 0.3296→0.3396 | 0.3243→0.3193 | 0.3156→0.3189 |
| Characters | 0.2041→0.1908 | 0.2015→0.1979 | 0.1959→0.2000 |

The 1.1.9 fixed-frame pairs above support four jobs per block. The v1.2.0 gate workloads
showed lower medians but mixed individual pairs. Do not attribute the host's reduction in
character main time to block size. Every run had 120 characters or 300 agents with 299–300 moving.

With both players rebuilt against v1.2.0, the gate ran three full alternating rounds on the
desktop using the existing rival releases. The character case passed. `tools/speed-gate --round
characters --no-build` reported 2.58× at load 4.47–6.80. Main p50 was 0.1964, 0.1973 and
0.1961 ms, versus Unity 0.5075 ms and Godot 1.710 ms median. GPU medians were 0.2479 ms
here, 0.6538 ms in Unity and 0.5900 ms in Godot. The default host runs the app on its own
thread. These times measure main thread work, not total latency to presentation.

`tools/speed-gate --round agents --no-build` missed at 1.13×, load 2.62–5.52. Main p50
was 0.3264, 0.3170 and 0.3253 ms versus Unity 0.6684 ms and Godot 0.3670 ms median.
These rounds used the lane before the subsequent quit callback and particle merges.

After integrating the particle jobs on the same pool, a fresh native build of the cases
passed `test/particles/speed/replay.py`. Uploads for 100,000 particles matched bit for bit
across CPU affinities. The interface of `parallel` is unchanged.

## Two browser compiler levers without a gain, 2026-12-30 (rejected)

Small laptop (4 threads, load below 1), headless Chromium, `bench/cases/web.mjs`, alternating runs, main thread p50 in ms.

| Lever | Case | Before | After |
|---|---|---|---|
| `wasm-opt -O3` (binaryen 134) on the finished `app.wasm`, 11% smaller file, 108 s more build time | `agents` | 3.50, 3.52, 3.46 | 3.35, 3.33, 3.42 |
| | `boxes` (script) | 5.25, 6.06, 6.06 | 5.98, 6.00, 5.97 |
| | `transforms8` (script) | 0.870, 0.865, 0.880 | 0.880, 0.875, 0.880 |
| | `cubes` | 4.83, 5.08, 4.73 | 5.10, 5.08, 5.05 |
| | `characters` | 2.84, 2.88, 2.91 | 2.83, 3.03, 2.84 |
| | `particles` (before PRD-014h) | 47.7, 47.7, 47.5 | 46.8, 47.7, 46.5 |
| `-msimd128` for Detour and Recast | `agents` | 3.36, 3.32, 3.37, 3.37 | 3.35, 3.36, 3.33, 3.36 |

The best gain is 4% in one case and three cases lose. Do not add either.
The browser build runs on one thread. The rivals in the table are native programs with several threads.

## Native uploads and graph edits (ua026h, 2026-12-30)

The window host counts the longer of app and draw time as main time. The app used to zero and fill a packet slice for each upload. The renderer copied that slice again into wgpu staging memory. A warmed 1 MiB write plus a four-byte read took 262,172 packet words. The regression test now issues two writes separated by a read. It prepares two packets before either executes, overwrites the source and checks every ticket and value across 200 frames. The warm packet holds just the header and commands (34 words). Creation and writes to a new buffer can still share a frame.

### Upload size and cost

RTX 2080, desktop load 4.21/4.81/4.82. Median CPU time in µs for 101 alternating iterations per size. Compare zeroing and copying into a reusable slice followed by queue.write_buffer with copying once into queue.write_buffer_with. Submit and wait after each sample, outside the timer. This isolates the copies and queue calls. It excludes scheduling and the cross-thread lookup.

| Bytes | Two copies | Staging view |
|---:|---:|---:|
| 4,096 | 2.080 | 2.060 |
| 16,384 | 3.490 | 3.030 |
| 65,536 | 9.150 | 7.050 |
| 262,144 | 31.390 | 23.820 |
| 1,048,576 | 123.059 | 89.760 |
| 7,600,000 | 839.975 | 642.646 |

Initially chose 64 KiB as the first sampled size with over 2 µs saved. The app borrows a handle to an existing COPY_DST buffer and copies into a view. The renderer drops that view at command 16 after submitting preceding passes. New IDs, unavailable views and invalid ranges keep the ordinary path. The other change uses the existing Ref.edit on root 4. The [earlier profile](#where-the-main-thread-goes) attributed 12,213 of 68,912 instruction samples to copies below tsl.edit and ownBinding.

### Moving casters

A command trace of the stress player at 10 s plus eleven 16 ms steps found both full index ranges in all four shadow maps and in color. The two glTF primitives have 17,196 and 24,036 indices. Each map draws 120 instances of each in two calls, or 1,649,280 triangles per map and 6,597,120 across eight moving draws. The far maps use the same geometry. Reducing the cost of the depth paste alone leaves most of the [shadow time](#native-default-and-shadow-costs).

The rig import and draw paths disable frustum culling. In a diagnostic build only, rejecting skinned centers more than five metres outside any shadow clip plane left 37, 120, 120 and 120 instances of each part. The color pass still had 120. That first cascade submitted 83 extra walkers by this test. Five metres is a probe radius for this model. It gives no bound for arbitrary animated meshes. Keep the scene and culling behavior unchanged until posed bounds are available.

### Three alternating pairs per case

Release players from the gate's blood_app and game_app, built on Debian with tools/workspace and tools/lower/build (game web.root --release --emit cdylib). The graph source for the new arm was overlaid in the temporary build workspace only. The four non-particle players use df39fa5, particles use fd29984 in both arms. Compare the default two-thread hosts, v1.2.0 against host-upload. Desktop Ryzen 5900X, RTX 2080, X11, CPUs 0–5 and 12–17. Run via desk.sh with the gate's quiet check, process launcher, uncapped mode and percentile calculation. Settle 3 s, measure 5 s (game 4 s). 1280×720 except game at 1920×1080. Loads include both endpoints. Times in ms are medians across the three runs. These are paired trials. The rivals were not rerun and the 5% spread rule still applies to official rounds.

**Initial 64 KiB threshold, 7a4532a.** All three cube runs slowed down. Although the isolated copy cost fell, the 640,000-byte upload now occupied the app thread while the GPU took only 0.129 ms. Particles wrote 6,400,000 and 1,200,000 bytes. Raising the threshold to 1 MiB keeps both particle writes and leaves the cube upload, 374,352-byte character upload and 374,400-byte stress palette on the renderer.

| Case | Arm | Load1 range | Main p50 | GPU p50 | Frame p50 | Frame p95 | FPS |
|---|---|---:|---:|---:|---:|---:|---:|
| particles | base | 2.11–2.64 | 2.8565 | 0.3172 | 2.8450 | 3.9097 | 338.42 |
| particles | new | 1.72–2.51 | 2.0104 | 0.2744 | 2.0103 | 2.4788 | 483.82 |
| cubes | base | 2.37–3.06 | 0.4471 | 0.1243 | 0.4485 | 0.4786 | 2211.33 |
| cubes | new | 2.26–3.27 | 0.4645 | 0.1290 | 0.4664 | 0.4891 | 2130.25 |
| characters | base | 2.21–3.09 | 0.1988 | 0.2511 | 0.2943 | 0.3512 | 3314.57 |
| characters | new | 1.96–2.93 | 0.2001 | 0.2514 | 0.2954 | 0.3615 | 3293.19 |
| stress | base | 2.38–2.86 | 0.8658 | 1.3355 | 1.3838 | 1.6848 | 711.28 |
| stress | new | 2.39–2.85 | 0.7624 | 1.3418 | 1.3883 | 1.7549 | 708.38 |
| game | base | 1.32–1.98 | 0.1870 | 0.3133 | 0.3661 | 0.6007 | 2588.68 |
| game | new | 1.18–1.67 | 0.1922 | 0.3116 | 0.3642 | 0.5937 | 2610.83 |

| Case | Main p50 by pair (base → new), ms | FPS by pair (base → new) |
|---|---|---|
| particles | 2.5657 → 1.8542, 2.8565 → 2.0104, 3.0375 → 2.0483 | 375.39 → 527.18, 338.42 → 483.82, 308.69 → 475.96 |
| cubes | 0.445 → 0.4621, 0.4482 → 0.4645, 0.4471 → 0.4651 | 2233.78 → 2147.63, 2206.5 → 2121.49, 2211.33 → 2130.25 |
| characters | 0.2088 → 0.2001, 0.1988 → 0.2025, 0.1983 → 0.1962 | 3314.57 → 3293.19, 3319.88 → 3223.52, 3187.63 → 3303.46 |
| stress | 0.9402 → 0.7554, 0.8597 → 0.7624, 0.8658 → 0.7811 | 715.29 → 710.0, 711.28 → 708.38, 707.53 → 702.39 |
| game | 0.187 → 0.1922, 0.163 → 0.1661, 0.1951 → 0.1951 | 2628.7 → 2620.83, 2588.68 → 2610.83, 2528.0 → 2292.21 |

**Final 1 MiB threshold, [019266d](https://github.com/ThreeNativeHQ/threeblood/commit/019266d32e3d81b20321b92c30adeac4fb5d97cb).** Same apps, a fresh baseline for every pair.

| Case | Arm | Load1 range | Main p50 | GPU p50 | Frame p50 | Frame p95 | FPS |
|---|---|---:|---:|---:|---:|---:|---:|
| particles | base | 3.16–4.54 | 2.8495 | 0.5550 | 2.8493 | 3.9169 | 337.05 |
| particles | new | 3.43–4.76 | 1.9591 | 0.2704 | 1.9596 | 2.4011 | 498.42 |
| cubes | base | 5.16–6.82 | 0.4607 | 0.1229 | 0.4623 | 0.5509 | 2091.92 |
| cubes | new | 4.44–7.32 | 0.4331 | 0.1188 | 0.4346 | 0.5571 | 2220.94 |
| characters | base | 3.23–4.08 | 0.2038 | 0.2508 | 0.2941 | 0.3995 | 3280.49 |
| characters | new | 2.82–4.40 | 0.1971 | 0.2519 | 0.2951 | 0.3746 | 3293.58 |
| stress | base | 2.73–4.16 | 0.8402 | 1.3680 | 1.4184 | 1.7624 | 690.45 |
| stress | new | 2.24–3.62 | 0.7919 | 1.3681 | 1.4152 | 1.7718 | 690.36 |
| game | base | 3.08–4.26 | 0.1650 | 0.3220 | 0.3744 | 0.6148 | 2538.75 |
| game | new | 2.91–4.16 | 0.1990 | 0.3194 | 0.3724 | 0.5938 | 2563.91 |

| Case | Main p50 by pair (base → new), ms | FPS by pair (base → new) |
|---|---|---|
| particles | 2.8495 → 1.9591, 3.3544 → 1.9969, 2.8241 → 1.9575 | 337.05 → 498.42, 266.48 → 487.79, 342.46 → 501.52 |
| cubes | 0.4664 → 0.4642, 0.4607 → 0.4331, 0.4493 → 0.4297 | 2091.92 → 1963.18, 2058.9 → 2220.94, 2187.66 → 2271.51 |
| characters | 0.2043 → 0.1971, 0.2023 → 0.2005, 0.2038 → 0.1945 | 3280.49 → 3303.12, 3291.58 → 3293.58, 3257.83 → 3283.91 |
| stress | 0.8377 → 0.7664, 0.8402 → 0.8187, 1.0633 → 0.7919 | 692.05 → 690.36, 690.45 → 685.13, 660.17 → 704.04 |
| game | 0.1789 → 0.1814, 0.1578 → 0.2017, 0.165 → 0.199 | 2538.75 → 2563.91, 2543.15 → 2577.41, 2493.43 → 2558.64 |

Particle main time fell 31% across medians and met the lane's 2.4 ms target in every pair. The baseline particle spread and the candidate cube spread exceed 5%. Cube load fell during the series. The desktop job hit its 480 s limit after the six character runs, so the remaining three cases ran in a fresh exclusive job. The frame p95 of stress rose slightly and game main time rose in all three pairs. Both cases remain GPU limited. The game gained about 1% FPS, too small to infer a sustained advantage.

Both thresholds produced byte-identical PNGs to v1.2.0 on NVIDIA for all five cases (seed 4242, freeze 10 s, 12 frames, 16 ms step). The final host also matched both app builds on Intel after integrating the worker pool change. No new comparison with Unity was made.


## Linux shadow and particle work (ua026j, 2026-12-30)

The [earlier moving caster trace](#moving-casters) and [pass profile](#per-pass-profile) put most of the stress GPU time in the four shadow maps. The sample game spent most of it in color and resolve. Cubes spent more than the target on the app thread alone.

[ThreeBlood gpu-cost, 7faf4bf](https://github.com/ThreeNativeHQ/threeblood/commit/7faf4bf5c40ab33a5d0becbc445de1cc692c56c7) bounds the positions in the packed vertex upload. Every bone maps that box into world space with the actual palette rows. The enclosing box contains all nonnegative normalized blends. The margin covers the accepted weight tolerance and float rounding. An unsupported weight, palette, morph, displaced surface or partial rewrite keeps the draw. The public sphere and color pass stay unchanged. The engine pin still needs a coordinator release.

Native command profile, gate apps built on Debian and traced on the desktop. Start at 10 s and advance eleven 16 ms steps. Both mesh parts kept 17,196 and 24,036 indices. The scene reported 4,000 trees, 6,000 rocks, 120 houses, 600 props, 120 characters and random state 1380539740 in both builds.

| Work per frame | v1.2.1 | Trial |
|---|---:|---:|
| Walkers per shadow map | 120, 120, 120, 120 | 10, 119, 120, 120 |
| Moving shadow triangles | 6,597,120 | 5,071,536 |
| Walkers in color | 120 | 120 |
| Cubes, indices × instances | 36 × 10,000 | 36 × 10,000 |

The two-bone strip test in ThreeBlood first drew an outside caster. It now submits zero shadow instances for that strip and one when the upper bone reaches the map from 100 units away. Both poses still submit one color instance. The existing skinned tests retained the public sphere behavior, the ray counts and the posed mesh picture.

Two other trials used temporary build copies. Cubes tested the affine determinant in the group mirror check. The game rotated five precomputed Vogel offsets with one shared sine and cosine in the soft shadow shader. The 1280×720 NVIDIA captures of cubes, game and stress matched their respective original builds byte for byte at frames 12 and 60. The game capture size differs from the 1920×1080 speed window. These comparisons use the engine build as the reference. Unity parity requires separate golden tests.

### Particle motion and uploads

A constant-velocity, unrotated view billboard can evaluate its position in the vertex shader. Supply a position and size, a velocity and elapsed travel, and the existing color. The shader also faces the camera and applies the perspective or orthographic size limit. Births, lifetime, compaction, curves and colors remain CPU work. The first trial copied two ordinary attributes through TSL. The second writes the packed storage arrays directly to avoid the temporary vectors in TSL's refreshCopies.

| Native frame 12 | Live count | Indices × instances | Large buffer writes, bytes |
|---|---:|---:|---|
| CPU | 100,000 | 6 × 100,000 | 6,400,000 + 1,200,000 |
| Attribute copy | 100,000 | 6 × 100,000 | 1,600,000 + 1,600,000 + 1,200,000 |
| Direct storage | 100,000 | 6 × 100,000 | 1,600,000 + 1,600,000 + 1,200,000 |

The direct path removes 3.2 MB of the 7.6 MB per frame. On NVIDIA, 6 of 921,600 pixels at frame 12 and 4 at frame 60 differed by more than 8 levels from the CPU build. The shader multiplies velocity by accumulated travel. A synchronous read instead replays the original f32 additions in order. The per-system ring holds up to 4,096 steps. A long-lived particle reaching that limit forces a replay. GetParticles and SetParticles keep subsequent motion on the CPU. Callback collisions, sub emitters, trails, spin, changing forces and systems needing CPU visibility checks retain CPU motion.

The final Intel run had 7 pixels outside 8 at both frames. Against the Unity goldens, Linux and Chromium each matched 100% on the three moving quads and both sorting scenes, and 99.953125% on the trail. The browser test also verified two distinct 37 × 16 byte GPU buffers.

### Measured pairs (coordinator, 2026-12-30)

Three alternating pairs for each case on the desktop, load 2.9 to 5.0, ThreeBlood v1.2.1 against gpu-cost. p50 in ms.

| Case | Time | Before | After | Change |
|---|---|---:|---:|---:|
| stress | frame | 1.439 | 1.323 | −8.1% |
| stress | GPU | 1.389 | 1.275 | −8.2% |
| stress | main | 0.765 | 0.837 | +9.4% |
| game | frame | 0.3665 | 0.3655 | none |
| particles, motion in the shader | frame | 1.974 | 2.888 | **+46%** |
| particles, motion in the shader | GPU | 0.283 | 0.569 | **+101%** |

Keep the shadow culling: it shipped in ThreeBlood v1.2.2. **Reject the particle motion in the shader.** It writes 42% fewer bytes, but each of the three writes is above 1 MiB and the shader reads storage buffers. Only a complete simulation on the GPU, with births and lifetimes, can come near Godot. The code is in commit 9abdfcb.

### Timing gate

Three attempts to start paired timings through desk.sh found load1 at or above 5 after admission. The last wait ended at 6.25 / 7.78 / 10.66. No new speed result counts. The [previous pairs](#native-uploads-and-graph-edits-ua026h-2026-12-30) and the official rounds remain the reference. Keep both temporary trials out of the branches pending a measured gain.

| Open gate | Previous reference | Needed | Remaining cost |
|---|---|---|---|
| AC-4 cubes | 0.4415 ms main in ua026f | 0.325 ms | Moving 10,000 transforms and uploading 640,000 bytes |
| AC-4 particles | 1.9591 ms main in ua026h | 0.0445 ms | CPU lifetime and appearance work and 4.4 MB of writes |
| AC-5 stress | 690.36 FPS in ua026h | about 938 FPS and lower p95 | Three nearly full shadow maps and color |
| AC-7 game | 2563.91 FPS in ua026h | about 3496 FPS | Color and resolve at 1920×1080 |

## Linux CPU profiles and alternating pairs (ua026i, 2026-12-30)

Base ecdcc3b, ThreeBlood v1.2.1. Debian built the release server app with
`--symbols`. As in the first profile, the compiler wrapper zeroed oversized
debug columns. On the desktop, `desk.sh` ran `perf record -e cycles:u -c 150000`
on CPUs 0–5 and 12–17. Enable the counter through a FIFO after 100 warmup
frames of `drive.py`, advance the frame clock at 60 Hz and count 500 frames.
Boxes start stepping only after warmup. Aggregate self samples by symbol across
workers. Load 9.89/17.38/22.62 rules out timing claims.

| Case | Largest costs | End state from same_work |
|---|---|---|
| agents | processSample 30.43%, queryItems 6.47%, sampleVelocityAdaptive 5.83% | 300 of 300 moving |
| boxes | solve 10.51%, prepare 8.99%, push 8.50%, all ConvexW8 | 1,000 awake, top 9.545475 m |
| transforms1 | Bench.Step 88.62%, including the inlined list and transform reads | 10,000 roots, nonzero sum |

The first trial skipped Detour candidates whose two velocity penalties already
matched or exceeded the best score. It also split Box3D contact blocks from
four wide constraints to two and held the transform list handle across the two
loops. The second trial started again from base. It included the minimum impact
penalty in the rejection test, tried eight wide constraints per block and removed
overflow branches from address calculations inside allocated rows. Neither trial
changed the solver iterations, sample pattern, generation checks or role checks.

On CachyOS (i5-7300U), run base, first, second three times in that order
through `laptop.sh --small` and `tools/gpu-lock`. Same fixed frames, no perf.
Load 1.97–2.26, 77 °C at admission check. Each cell lists three p50s in ms.
Use main for agents and script for the other cases. All 36 content checks passed.

| Case | Base | First | Second |
|---|---|---|---|
| agents | 1.1428, 1.1364, 1.1415 | 1.0869, 1.0716, 1.0840 | 1.0908, 1.0604, 1.0099 |
| boxes | 2.0422, 2.0646, 2.0783 | 2.0737, 2.0535, 2.0415 | 2.0622, 2.0568, 2.0515 |
| transforms1 | .1755, .1744, .1775 | .1675, .1646, .1640 | .1597, .1529, .1584 |
| transforms8 | .2685, .2730, .2675 | .2604, .2610, .2582 | .2562, .2629, .2584 |

Keep the simpler velocity bound. The impact bound adds a division and did
not beat it in every pair. Keep the list alias. Although removing overflow
branches won on the laptop, desktop cycles rose in every depth-one pair
(229/235/230 → 252/249/243 million). The alias reduced desktop instructions
from 938 to 893 million at depth one and 1,343 to 1,298 million at depth eight.
Keep four wide constraints per block. Both alternatives lost a laptop pair.
Two increased desktop instructions in all three pairs (11,979 → 12,068 million
median) and eight increased cycles in two pairs. Desktop load exceeded five
during both counter runs. No desktop speed claim follows from these counts.

### Final alternating pairs

Same laptop and procedure, 71 °C at status, load 1.28–1.36 during sampling.
All 24 content checks passed. The list handle stays live while no script
changes the list. Each access still checks bounds and the transform generation.

| Case | Base p50 ms | Final p50 ms | Median change |
|---|---|---|---|
| agents | 1.1857, 1.1578, 1.1248 | 1.0719, 1.0969, 1.0933 | −5.6% |
| boxes | 2.0662, 2.0740, 2.0570 | 2.0351, 2.0795, 2.0631 | mixed, unchanged solver |
| transforms1 | .1792, .1770, .1789 | .1660, .1669, .1593 | −7.2% |
| transforms8 | .2697, .2689, .2696 | .2573, .2600, .2557 | −4.6% |

Desktop final pairs with `perf stat -e instructions:u,cycles:u` on the same
frames ended at load 7.51/10.63/16.54. Agent instructions fell from 4,860
to 4,705 million each time. Depth-one instructions fell from 938 to 893
million each time, but cycles rose in two pairs. No desktop timing result.
The existing depth-one server rows give 0.095939 ms against Unity IL2CPP
0.1714 ms (1.79×, loads 1.39–2.73). Several archived box and agent rows
exceed load five. No new three-engine round qualified. Leave AC-3 open.

## Linux CPU round two (ua026i, 2026-12-30)

### Crowd

On top of fae43d8, pack up to six Detour circles per query into groups of
four. Keep side accumulation scalar and in insertion order. Only the avoidance
translation unit needs Wasm SIMD. No new threads or persistent state.
`test/navigation/samples` compares the time and side sum against the scalar
loop for 100,000 deterministic samples per target. Both targets passed.
`node test/navigation.mjs --native` passed, including all 300 positions
bit for bit between Wasm and Linux after 120 frames.

Repeat the fixed-frame procedure above with frame times at 60 Hz and
`same_work` after each run. CachyOS, load 1.35–1.40 (89 °C at initial
status), via `laptop.sh --small` and `tools/gpu-lock`. Agent main p50 in ms
for three alternating pairs was 1.0763 → 1.0498, 1.1282 → 1.0869 and
1.1085 → 1.0672. All 300 agents were moving. No rival timing.

`queryItems` depends on the four cell bounds of the search rectangle and
every agent footprint in the rebuilt grid. An unchanged center cell and
previous neighbor list do not certify those inputs. A new arrival can enter
at any edge. Keep the grid query. Detour already caches the local boundary
until a quarter-range move or invalidation. Corner and visibility queries
depend on the exact start point, current corridor and target. Reusing them
by cell would change steering.

Desktop SIMD pairs on CPUs 0–5 and 12–17 through `desk.sh`, load 4.36.
Agents main p50 ms 0.4171 → 0.3898, 0.4041 → 0.4008, 0.4002 → 0.3842.
All six runs ended with 300 moving.

### Linux worker count

In a temporary build of fae43d8, set both worker counts before startup,
raise the crowd query and semaphore capacities to twelve and include the
caller. Keep the same CPU affinity. Alternate 6, 8, 10, 12 three times per
case. Desktop load 4.36–4.57 for the accepted rows. Drop the last five
box measurements because load reached 5.28. Each column is p50 in ms.

| Case | 6 | 8 | 10 | 12 |
|---|---|---|---|---|
| agents | .3945, .3964, .3797 | .3588, .3654, .3769 | .3562, .3537, .3556 | .3611, .3427, .3421 |
| boxes | .6610, .6575 | .6713, .6783 | .6435, .6568 | .6862 |

Use up to twelve logical CPUs in the Linux crowd pool. All three twelve-worker
runs beat six with unchanged counts. Keep Box3D on physical cores. Twelve lost
the first pair, and ten's second win was less than a microsecond. Keep both
pools asleep between jobs. The navigation test budgets one pool of each size
and still checks the 300 positions against Wasm after 120 frames.

### Box step

For 500 steps, `perf record -e instructions:u -c 40000` with symbols,
frame submission excluded during counting. `perf report --comms python3
--percentage relative` gives the caller's self samples only. Load 6.51.
A separate temporary bridge used CLOCK_MONOTONIC and b3World_GetProfile
for the shares of elapsed time inside physics_step at load 10.31. These
shares include worker waits. They are diagnostic, not speed measurements.

| Caller work | Caller instruction share | Bridge elapsed share |
|---|---:|---:|
| Sync bodies and fixtures, pack rows, accelerate | 5.09%, 5.67%, 1.78% | outside |
| physics_step including its inlined loops | 8.61% | checks 0.60%, uploads 3.49% |
| Broad-phase pairs and collision | b3CollideTask 2.54% | 1.42%, 7.91% |
| Solve including parallel tasks | b3SolverTask 13.45%, convex solve 7.83%, push 7.11% | 82.09% |
| Contact begin/end, event publication | included in physics_step | 0.48%, 2.35% |
| Copy moved bodies to rows | included in physics_step | 1.49% |
| Copy rows to engine columns and transforms | physicsFinish 3.32%, SetPositionAndRotation 0.87%, setLocalRotation 1.66% | outside |

All 1,000 bodies produced moves every step. The bridge already uses the move
list. Skipping position or velocity updates would drop real changes. Instead,
try deferring stay events when the entire contact set persists. Preserve the
pre-step centers so a later read can reconstruct contact anchors.

CachyOS at 65 °C on admission, load 2.27–2.41, script p50 ms
2.0584 → 2.0233, 2.0958 → 2.0266, 2.0715 → 2.0548. Each run reported
1,000 awake and top 9.545475 m. The trial compared active pairs to all
body rows. Exclude the static sentinel from that threshold so a single
body on a floor also takes the path. If scratch allocation fails, use
the original eager publication. Test reading a stay after SyncTransforms.

With the sentinel excluded and the transform trial enabled, repeat on
CachyOS at load 0.68–0.73 (47 °C at status). Boxes p50 ms 2.0697 → 2.0156,
2.0689 → 2.0054 and 2.0545 → 2.0425. All six end states matched.

### Worker count cross-check with SIMD

Same desktop, alternating counts with SIMD enabled, load 2.31–3.89.
The 12-worker crowd again beat six every time. Eight workers won this
box series but lost the original first pair. Keep the Box3D default.
These are fixed-frame engine trials. The coordinator owns rival rounds.

| Case | 6 | 8 | 10 | 12 |
|---|---|---|---|---|
| agents | .3749, .3662, .3731 | .3491, .3505, .3500 | .3351, .3361, .3336 | .3299, .3273, .3278 |
| boxes | .6463, .6661, .6382 | .6272, .6455, .6262 | .6543, .6545, .6478 | .6686, .6719, .6942 |

### Transform root flags

A root read returns LOCAL directly, so MOVED can remain set between
writes. After storing LOCAL, try returning when FLAGS equals exactly
MOVED | STALE | CHANGED. This skips a redundant store while retaining
the slow paths when a matrix was refreshed or a script cleared hasChanged.
The workload and all handle checks stayed unchanged.

| CachyOS script p50 ms | Before | With flag check |
|---|---|---|
| Depth 1, load 2.27 | .1641, .1614, .1670 | .1620, .1610, .1613 |
| Depth 8, load 2.17–2.27 | .2623, .2591, .2572 | .2601, .2660, .2657 |
| Depth 1 with box change, load 0.73–0.75 | .1619, .1638, .1650 | .1681, .1622, .1631 |
| Depth 8 with box change, load 0.75 | .2572, .2573, .2605 | .2603, .2581, .2556 |

Reject the extra check. The first set of depth-one pairs showed a small
win. The second set lost its first pair and depth eight regressed in four
of six pairs. Keep the original setter and the benchmark unchanged.


## Root transform profile (ua026l, 2026-12-30)

Desktop Ryzen 5900X, 602c960, ThreeBlood 1.2.2. The native release server ran
under desk.sh with `perf record --no-inherit -e instructions:u -c 60000 --delay 3000`
and `python3 bench/cases/drive.py dist-speed/blood/server/app.so CASE OUT 1`.
These are caller samples under load, unsuitable for a speed comparison.

| Case | Load at start | Observation |
|---|---:|---|
| transforms1 | 10.09 | 65,971 samples. Setter loop 56.39%, reader loop 39.67%, including list access and arithmetic |
| boxes | unrecorded here | 500 steps, 1,000 awake, top 9.545475 m. The renderers also require dirty transform publication |
| cubes | 10.00 | 10,000 instances. 5.96% of samples at the first of four consecutive YMM stores to the stack at 0x345fec |

For this server binary, perf reports file offsets. Add 0x1000 for objdump.
The loop estimates sum rounded percentages in [0x2d5c80,0x2d5f00) and
[0x2d5f00,0x2d6208). Samples at the jumps after the generation comparisons
were 10.14% and 11.50%. Sampling skid prevents assigning this to branch cost.
The setter writes offsets 8, 12, 16 and 44. The root reader checks parent at
32 and reads offsets 8, 12 and 16. Both check the ID at 0 and role at 60.
Each aligned 64-byte row fits one cache line. Consecutive GameObject and
Transform pairs put successive transforms 128 bytes apart. Test packing
even and odd rows separately within each page while keeping generation checks.

## Root layout, column jobs and physics copies (ua026l, 2026-12-30)

Three alternating pairs per change on the CachyOS laptop (i5-7300U, 2 cores,
4 threads), through `laptop.sh --small` and `pairs-speed.py`, load 0.9–4.1.
Both arms were built on that laptop with the same toolchain. Each cell is the
p50 of one arm in ms; `main` is the step and the frame, `script` the step.
The server player is headless and draws nothing. The desktop stayed above
load five all afternoon, so there is no pairs result from the Ryzen.

| Change | Case and number | Base | Change | Median change | Pairs |
|---|---|---|---|---:|---|
| Row permutation | transforms1:server script | .1692, .1775, .1691 | .1766, .1771, .1768 | +4.5% | lost 3 of 3 |
| Row permutation | cubes:server main | 1.226, 1.224, 1.228 | 1.339, 1.331, 1.335 | +8.9% | lost 3 of 3 |
| Column packing | cubes:server main | 1.236, 1.231, 1.232 | 1.241, 1.229, 1.232 | −0.0% | no win, 2 cores |
| Column packing | cubes:server main | 1.232, 1.230, 1.223 | 1.228, 1.239, 1.236 | +0.5% | no win, 2 cores |
| Column packing | transforms1:server script | .1652, .1691, .1673 | .1698, .1655, .1652 | −1.1% | noise |
| Column packing | transforms8:server script | .2478, .2371, .2444 | .2453, .2412, .2394 | −1.3% | noise |
| Physics copies | boxes:server script | 1.990, 1.987, 1.992 | 1.991, 1.994, 1.987 | +0.1% | no win, 2 cores |
| Physics copies | transforms1:server script | .1753, .1651, .1680 | .1661, .1646, .1677 | −1.1% | noise |
| Layout, packing, copies | cubes:server main | 1.222, 1.224, 1.227 | 1.164, 1.166, 1.164 | −4.9% | won 3 of 3 |
| Layout, packing, copies | cubes:server main | 1.218, 1.232, 1.231 | 1.173, 1.165, 1.168 | −5.1% | won 3 of 3 |
| Layout, packing, copies | transforms1:server script | .1738, .1718, .1686 | .1821, .1886, .1767 | +6.0% | lost 3 of 3 |
| Layout, packing, copies | boxes:server script | 2.060, 2.114, 2.088 | 2.055, 2.150, 2.095 | +0.3% | lost 2 of 3 |

- **Row permutation.** `location` rotates the low six bits of the slot index,
  so a 64-slot page holds 32 GameObject rows and then 32 Transform rows. Values
  of cases 1, 2, 4 and 5 were equal to the base, and frames 12 and 60 of the
  cube player were byte-identical. It costs about 5 instructions per access:
  transforms1 loses 4.5% to 6% in every pair, and the serial dirty loop of the
  cube frame loses 8.9%. The 10,000 rows still touch 10,000 lines, so the
  packing saves no line per access.
- **Column packing.** A `ColumnJob` per 128 dirty transforms, run on the pool
  of `tools/recast/parallel.h` through `nav_rigs`; each job calls
  `dequeueMatrix` and `setMatrixAt`. It engaged (threads 1 → 4 on the laptop,
  6 → 17 on the desktop) and changed nothing on its own: 0.0% and +0.5% in two
  runs of three pairs. No win on 2 cores, not decided on many cores: the pool
  exists for 8 to 12 threads.
- **Physics copies.** `physicsFinish` copies the rows to the body columns and
  the transform rows in 32-body jobs on the same pool when every body is awake,
  is a root and has no child. Boxes did not move: +0.1% (that is 1.990 to
  1.991 ms). No win on 2 cores, not decided on many cores. Box3D's own step
  was 0.481 ms of the 0.620 ms desktop boxes time (ua026g), so a copy of about
  6% of the caller's work cannot reach the 0.4615 ms limit.
- Only the three changes together moved the cube headless frame, 5% in every
  pair of two runs, while they lost transforms1 6% in every pair. The row
  permutation is rejected. The packing and the copies are not decided on many
  cores and stay as candidate code on the side branch `prd-026l-pack`; the
  sections below measure them on 16 threads.

## Many cores and the drawn player (ua026l, 2026-12-30)

The 2-core CachyOS laptop could not decide the column packing or the parallel
physics copies. The Debian laptop (16 threads; the gate pins to CPUs 0-15;
`parallelWorkers()` 12; `laptop.sh`) ran three alternating pairs per case at
load 3.1-4.8, both arms built there with the same toolchain. The Ryzen
desktop (RTX 2080; `desk.sh`; `PAIR_LOAD=60`) ran six alternating pairs with
the load beside each value. Thread counts are `threadprobe.py` reading the
server app before and after three frames of the case: cubes base 1, packing
12; boxes base 1 → 8 (Box3D's own workers), copies 19.

| Change | Case and number | Base | Change | Median change | Pairs |
|---|---|---|---|---:|---|
| Column packing | cubes:server main, Debian | .724, .6737, .4861 | .659, .5803, .4152 | −13.9% | won 3 of 3 |
| Column packing | cubes:server main, Debian | .4671, .4605, .4604 | .4123, .4188, .4041 | −10.5% | won 3 of 3 |
| Column packing | cubes:server script, Debian | .1709, .1659, .1675 | .1748, .1795, .1699 | +4.3% | noise |
| Column packing | cubes:player main, Debian | .5049, .528, .5195 | .6156, .6675, .666 | +28.2% | lost 3 of 3 |
| Column packing | cubes:player main, Debian | .5101, 1.091, 1.003 | .6687, .6358, .9432 | −33.4% | lost 1, won 2; base spread 2.1× |
| Column packing | cubes:player main, Debian | .7619, .5223 | 1.378, .781, .6433 | +21.6% | lost 2; first base skipped at load 8.4 |
| Column packing | cubes:player main, Debian, host 1 thread | .6719, .6861 | .89, .8598 | +29.7% | lost 2, won 1 |
| Physics copies | boxes:server script, Debian | .946, .8992, .9144 | 1.036, .9801, .9436 | +7.2% | lost 3 of 3 |
| Column packing | cubes player main, desktop | .5955, .7539, .7403, .7161, 1.721, .7729 | .7357, .8751, .8655, .6529, 2.611, 1.795 | +16.5% | lost 5 of 6 |
| Column packing | cubes:server main, desktop | .5515, 1.017, .7896, .6141, .5864, .6073 | 1.821, 1.479, 3.12, 1.207, .6543, .7173 | +119.9% | lost 6 of 6 |

Desktop loads (1 minute, before each run): player base 35.6, 40.7, 40.8,
33.9, 32.9, 44.5 and packing 35.3, 43.1, 39.8, 36.7, 38.2, 40.6; server base
30.6, 45.3, 50, 57.8, 52.2, 47.4 and packing 28.9, 37.7, 50.6, 53.9, 50.7,
48.5. The desktop server step also rose, .2314 → .3519 (+52.1%).

- **Column packing.** On 16 threads the pool shortens the headless cube
  frame: main .6737 → .5803 and .4605 → .4123, all six pairs of two runs,
  while the step does not move. The saving is the frame part, main minus
  script, .293 → .238 ms: the serial publication of the 10,000 root rows.
  The drawn player loses on the same laptop: .5195 → .666 (+28.2%, three of
  three) in the steady run, .6421 → .781 (+21.6%) in the third, and with the
  host on one thread (`STRESS_THREADS=1`, main is the frame and then the
  draw) .6861 → .89 (+29.7%). The first player run had a base spread of 2.1×
  (.5101 to 1.091) and won two pairs of three while other jobs loaded the
  laptop. The desktop lost 5 of 6 pairs in the player at load 33-45, and all
  six in the server at load 29-58, where 11 workers on a machine two to three
  times over its 16 threads wait for a core longer than the serial loop
  takes.
- **Where the time goes in the drawn player.** Its number is
  max(app_ms, draw_ms): the app thread's step, frame and packet copy, and the
  host's draw thread. A profile of the desktop player (`perf record -e
  cycles:u -c 300000`, `STRESS_MODE=measure`, 2 s settle and 3 s profile, both
  arms in one desk.sh job at load about 35) has the same shares in both arms:
  app.so 64%, libc 12%, the NVIDIA driver 12%, the host 5.5%, `[unknown]`
  3.6-4.1%. With the packing the same window has 10.6% more user cycles (46.3k
  to 51.2k samples): the app side 33.3k to 37.6k (+12.8%) and the host thread
  13.0k to 14.0k (+7.8%). The extra cycles are spread over the same libraries
  and functions, not a new loop. The code says why: every `setMatrixAt` of a
  batched root writes its 64 bytes of `BW_MATRICES` and calls `batchChanged`,
  `put64(part+BW_REVISION, get64(part+BW_REVISION)+1)` in `batched.blood`,
  10,000 read-modify-writes to one cache line per frame, and the app thread
  then reads the 640 KB back to write the upload words and the draw thread
  reads it for the draw. On one core those lines and that word stay in its
  cache; across 12 workers they cross cores every frame, which costs more
  than the 55 µs the parallel publication saves.
- **Physics copies.** They lose boxes:server on 16 threads, script .9144 →
  .9801 (+7.2%, three of three) and main 1.293 → 1.37 (+6.0%), with the pool
  taking the machine from 8 threads to 19: the validation of 1,000 bodies,
  `queueBodyRoots` and 32 job pushes cost more than the copy saves. Box3D's
  own step is 0.481 ms of the 0.620 ms desktop boxes time (ua026g) and the
  copy is about 6% of the caller's instructions. Rejected and dropped from
  `prd-026l-pack`.
- **Verdict.** Neither change is committed. The column packing wins the
  headless cube server on Debian but loses the drawn cube player on both
  machines and the server under desktop load: mixed, and undecided under load
  with these numbers. It stays as candidate code on `prd-026l-pack` at
  4ccfae3 (column packing only). AC-3 and AC-4 stay open.

## A bulk write of instance matrices (ua026l, 2026-12-30)

ThreeBlood v1.3.1 (`cpu-pack` 6af87a8; the coordinator cuts the tag at the release). The drawn cube player spent its main
thread in 10,000 `setMatrixAt` calls that each increment the batch revision
word, and in a stage copy of the same matrices. `Object3D.writeMatrices(first,
count)` returns the address of `count` instance matrices and marks them for
upload once; `GpuCache.instances` uploads the attribute memory itself.
`updateTransforms` writes the dirty roots of one instance group into those
matrix words, marks the batch once and clears QUEUED. Roots with rotation or
scale, a parent, an anchor or in another order fall back to the normal pass.

Values equal for cases 1, 2, 4 and 5; the cube player pictures at frames 12
(427043 bytes) and 60 (428030 bytes) byte-identical. With rotated roots
allowed in the pass (below) the box pictures at frames 12 (24902 bytes) and
60 (30240 bytes) are identical too.

| Change | Case and number | Base | Change | Median change | Pairs |
|---|---|---|---|---:|---|
| Bulk write | cubes:player main, desktop | .5202, .4961, .5323, .4888, .4881, .4707 | .3672, .3622, .3474, .355, .3595, .343 | −27.5% | won 6 of 6 |
| Bulk write | cubes:player frame, desktop | .5221, .498, .5359, .4902, .4891, .4715 | .3694, .364, .3487, .3566, .3611, .344 | −27.4% | won 6 of 6 |
| Bulk write | cubes:player gpu, desktop | .1099, .1411, .1577, .1317, .1269, .1346 | .1031, .1047, .1031, .1028, .1046, .1029 | −22.6% | won 5 of 6 |
| Bulk write | cubes:player main, Debian | .5193, .5067, .5134 | .5583, .4991, .5237 | +2.0% | lost 2, won 1 |
| Bulk write | cubes:player frame, Debian | 1.726, 2.113, 2.032 | 1.864, 1.844, 1.886 | −8.2% | lost 1, won 2 |
| Bulk write | cubes:player gpu, Debian | 1.195, 1.511, 1.418 | 1.263, 1.263, 1.325 | −10.9% | lost 1, won 2 |
| Bulk write | cubes:player main, Debian, lowest | .5144, .5467 | .513, .527 | −3.5% | 2 pairs at load 1.0-1.1 |
| Bulk write, rotated roots | boxes:player main, desktop | 1.7, 1.567, 1.685, 1.496, 1.515, 1.532 | 1.708, 1.595, 1.509, 1.495, 1.578, 1.513 | −0.2% | mixed |
| Bulk write, rotated roots | boxes:player main, Debian | 2.217, 2.211, 2.245 | 2.216, 2.206, 2.238 | −0.0% | flat |
| Bulk write, rotated roots | cubes:player main, Debian | .5127, .5121, .5157 | .5842, .5821, .5903 | +13.9% | lost 3 of 3 |

Desktop player loads (PAIR_LOAD=60, before each run): cubes base 29.2, 22.6,
22.2, 16.9, 16.1, 12.7 and bulk write 27, 24.2, 20.6, 18.3, 15.2, 14.8;
boxes base 12.5, 11.5, 9.5, 7.1, 6.7, 5.5 and bulk write 11.2, 11.4, 9.4,
8.1, 6, 5.6. Debian cubes loads 4.6/3.2/3.0 against 3.8/3.3/2.9 for the
three pairs, 1.0-1.1 for the two lowest, and 0.7-0.9 for the final build
(rotated roots allowed); boxes 0.9/1.5/2.2 against 0.8/1.4/1.9.

- **Bulk write.** On the Ryzen desktop the drawn cube player loses 27% of its
  main thread time and its frame time in all six pairs, the gpu 22.6% (five of
  six). On the 16-thread Debian laptop the main thread stays where it was
  (+2.0% in three pairs at load 2.9-4.6, −0.3% and −3.6% in the two lowest at
  load 1.0-1.1) while its gpu drops 10.9% and its frame 8.2% in two of three:
  that player is bound by its Intel graphics card at 1.3-1.5 ms, and its
  faster path on the CPU is smaller than the desktop's, where the revision
  word and the draw thread share a cache line every 0.5 ms.
- **Rotated roots.** Allowing rotation, scale and any order of instance
  indices (a span from the lowest to the highest index) so the 1,000 boxes
  take the same path changes nothing there (boxes:player −0.2% desktop,
  −0.0% Debian: the box step is 1.55 ms and the transform pass is 1,000 roots
  of it) and makes the cube player 13.9% slower on the Debian laptop in all
  three pairs at load 0.7-0.9; the extra read of the pose and instance per
  root costs more than the pass saves. Reverted. Boxes and roots that are not
  a plain instance group keep the normal pass.
- **Direct upload.** Only `writeMatrices` leaves its matrices in the attribute for the direct upload
  (word 3 is 2); every other writer stages a copy. An open direct upload is kept with the
  place of its command in the command stream, and a later write (`writeMatrices`,
  `setMatrixAt`, `setInstanceMatrix`, the float array), dispose, resize or count change of
  the same attribute in the same frame copies the old matrices into the stage and points
  that command there first, and removes the part from the frame's list of open uploads,
  so the flush never writes into a part that a dispose freed and another object owns
  (a disposed child frees its part when it leaves its parent, so the test removes it
  from the scene too). Without it, one frame with two render calls and a move between
  them drew the second positions in the first picture.
- **Verdict.** Keep the bulk write: ThreeBlood v1.3.1 and the engine pass,
  committed together. AC-4's cubes box stays open: the quiet official rounds
  decide it (main 0.357 ms on the desktop, Godot 0.650 ms). AC-3 stays open.

## GPU pass checkpoint (ua026k, 2026-12-30)

ThreeBlood v1.2.2, RTX 2080, Vulkan. Diagnostic runs under load, ineligible for the quiet gate. A temporary native host recorded render pass beginning and end timestamps and the whole encoder interval. One second settle and three seconds measured, retaining the last three quarters of five-pass samples. Independent medians in µs exclude gaps between passes from the individual columns.

| Case | Load 1/5/15 | Samples | Whole | Cascade 1 | 2 | 3 | 4 | Color and resolve |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Game | 9.75/7.55/6.66 | 5945 | 353.44 | 7.94 | 5.92 | 5.06 | 4.26 | 296.83 |
| Stress | 9.85/7.60/6.68 | 1242 | 1266.40 | 77.82 | 219.47 | 214.94 | 212.93 | 504.51 |
| Game repeat | 11.70/8.03/6.82 | 7011 | 352.26 | 8.19 | 4.86 | 6.14 | 4.35 | 294.50 |
| Stress repeat | 11.17/7.98/6.81 | 1635 | 1292.38 | 86.37 | 225.28 | 217.06 | 214.88 | 507.90 |

Color alone exceeds half the recorded Unity game frame. In stress the last three cascades together cost more than color. Fragment costs, pictures and alternating pairs remain open. No renderer change.


## GPU fragment and base costs (ua026k, 2026-12-30)

Diagnostic ablations on the same probe host, RTX 2080 Vulkan, stress at 1280×720 and game at 1920×1080, 4× MSAA. For each arm the probe substituted WGSL modules with the same source hash. Load was 9 to 34 through the series, so these numbers choose levers and decide nothing for the quiet gate. Medians in µs of the retained last three quarters; the game columns are whole then color, the stress columns whole, cascades 1 to 4, then color.

| Game arm | Whole | Color | Removed |
|---|---:|---:|---|
| Baseline | 344–353 | 287–297 | — |
| Lit fragment returns 0.5 | 196.9 | 137.2 | lit fragment work |
| Lit vertex at clip (2, 2, 2, 1) | 180–188 | 111–116 | lit raster and fragments |
| Shadow samples return 1.0 | 303.1 | 242.1 | 5-tap filter and cascade selection |
| Light loop breaks at once | 235.6 | 174.5 | direct light |
| Ambient and sky reflection zero | 314.3 | 256.2 | indirect |
| Non-skinned lit fragment 0.5 | 205.1 | 143.4 | most of the lit fragment |
| Textured fragment 0.5 | 354.3 | — | none |
| Skybox fragment 0.5 | 350.2 | — | none |

The game color splits into 112 µs base (draws, vertex, resolve, tone map) and about 150 µs lit fragments, of which the light loop is 114: 47 for the five shadow samples and their coordinates, 67 for the BRDF and light setup, and 33 for ambient harmonics and the sky reflection.

| Stress arm | Whole | Cascade 1 | 2 | 3 | 4 | Color |
|---|---:|---:|---:|---:|---:|---:|
| Baseline | 1220–1266 | 74–86 | 208–225 | 206–217 | 205–215 | 487–508 |
| Lit fragment returns 0.5 | 1157.6 | — | — | — | — | 401.2 |
| Lit vertex at clip (2, 2, 2, 1) | 1095–1097 | — | — | — | — | 362.5–362.8 |
| Skinned lit vertex empty | 1146.5 | — | — | — | — | 372.8 |
| No depth paste | 1190.9 | 59.5 | 199.9 | 203.7 | 200.8 | 492.6 |
| Skinned depth position constant | 880.1 | 47.8 | 96.3 | 98.2 | 102.9 | 498.4 |
| Same, no paste | 820.8 | 31.2 | 84.5 | 84.5 | 84.5 | 501.2 |
| Skinned depth vertex empty, no paste | 806.9 | 30.8 | 84.3 | 84.3 | 84.3 | 489.0 |
| Skinned depth bones identity | — | 47.4 | 200–219 | — | — | — |
| Skinned lit vertex bones identity | — | — | — | — | — | 475.9 |

The stress color splits into 362 µs base and 126 µs lit raster and fragments (90 of that shading). The base holds the 608 color draws, among them 600 props with one material each, the vertex work of 915K skinned and 1.26M instanced vertices, resolve and tone map. Each of the last three cascades holds about 60 to 70 µs of depth paste and 84 µs of vertex fetch and raster that remain with an empty skinned vertex shader and no paste.

### Rejected trials

- **Back faces skipped in the light loop.** The engine's hooked lighting model folds `reached` to true. Forcing `v531 > 0.0` in the lit modules gave alternating medians game color 292.9 and 295.3 → 284.7 and 292.8, stress color 495.6 and 501.4 → 498.6 and 490.9. Not a consistent win. Reject.
- **Singleton cascade specialisation.** Folding the light kind, cascade count, shadow and hemisphere branches to constants made game color 330–332 against 289–295. Slower. Reject.
- **Skinning as four dot products.** No change in stress whole, 1267 µs. Reject.
- **Picture-pass culling by posed bounds.** In a temporary ThreeBlood worktree the picture pass also culled skinned casters against the posed sphere that `signCasters` keeps (only for frustum-culled casters, so the skinned test expectation for `frustumCulled = false` stayed). It changes nothing in either speed case: the engine's rig import and draw paths set `frustumCulled = false`, and the stress orbit camera at 70 m and 60° shows the whole crowd, all 120 walkers in color. Captures at 4, 10 and 20 s stayed byte-identical for game and stress. Shadow, skinned, crowd, instances, animation, lights and render passed on Debian. `test/stress.mjs` failed its 600-frame memory-growth check on the laptop the same way on v1.2.2; its pictures matched 99.99–100%. No ThreeBlood change and no commit.

Both boxes stay open. In the game, reaching 0.25 ms needs about 40% of the lit fragment or part of the base: the five shadow samples cost 47 µs, and a coarse shadow mip that proves all five samples equal would need a pass per cascade that costs more than it saves at four cascades; resolve and tone map are already separate hardware and screen passes. In stress, culling and skinning no longer reach the target: the next lever is the 600 individual prop draws, which need per-instance material data in ThreeBlood, or fewer repeated walker draws in the four shadow maps.

## Particles on the graphics card (ua014i, 2026-12-30)

A compute pass moves, ages, sizes and colors the particles. The CPU uploads each birth once and keeps one clock for each lifetime cohort. The draw is indirect. This is the complete path that the [rejected vertex trial](#measured-pairs-coordinator-2026-12-30) asked for.

| Uploads per frame, 100,000 particles at 60 Hz | Before | After |
|---|---:|---:|
| First frame | 7.6 MB | 4.8 MB |
| Other frames | 7.6 MB | 0 to 19,200 bytes |

Six alternating pairs on the desktop, RTX 2080, invisible screen, player at 1280×720, 602c960 against 7c92b07. The desktop was loaded by other projects, so these are not quiet numbers. p50 in ms.

| Pair | Load before / after | Main before / after | GPU before / after | Frame before / after |
|---|---|---|---|---|
| 1 | 36.3 / 34.3 | 5.451 / 0.126 | 0.599 / 0.169 | 5.453 / 0.260 |
| 2 | 39.1 / 35.0 | 6.690 / 0.127 | 0.608 / 0.170 | 6.675 / 0.263 |
| 3 | 37.4 / 36.8 | 6.215 / 0.120 | 0.609 / 0.168 | 6.178 / 0.244 |
| 4 | 34.9 / 37.3 | 5.968 / 0.119 | 0.595 / 0.168 | 6.046 / 0.243 |
| 5 | 35.8 / 35.1 | 5.463 / 0.124 | 0.598 / 0.168 | 5.504 / 0.254 |
| 6 | 36.3 / 37.2 | 4.678 / 0.122 | 0.590 / 0.168 | 4.714 / 0.247 |

The median main time fell by 97.9%, the GPU time by 71.9% and the frame by 95.7%. The new path wins all six pairs. The ratio on a quiet machine is smaller, because the old path needs many threads: it took 1.97 ms there. The frame of the app alone, without a host, took 0.010 ms against 1.39 ms at load 15.

What made it work:

1. Record the step, not the position. A script read replays the recorded steps with the function of the CPU path and gets the same bits.
2. Read the state back every 512 steps. Without it, a read at a high frame rate replays thousands of steps for each particle.
3. Lifetimes in birth order need no compaction: the oldest particles leave the ring at one end. Random lifetimes break this order and stay on the CPU.
4. A variable (`toVar`) outside a `tsl.Fn` in a position node gave an empty picture and no error in the test. Use plain nodes there.
5. Nothing draws a system on a server or behind the camera, so its steps wait for a reader. In batches of 32 one frame of single-thread Wasm took 19 ms. Batches of eight take 7 ms at most, with a mean of 0.80 ms for each step at load 13 (1.85 ms before, on the desktop). Judge this case by its mean and maximum: the median counts only the recorded steps.


## Shadow cascade caster culling (ua026k, 2026-12-30)

ThreeBlood v1.2.2 culls rigid casters with the outline planes of each cascade, the edges around the visible slice seen along the light, and skinned casters with the view frustum alone. In ThreeBlood branch `gpu-cascades` every cascade also keeps its receiver band: the six planes of the camera frustum slice from `start` to `end` of the shadow depth range, widened by the normal bias, the filter radius in texels and twice the near plane. A caster's bounding sphere is swept along the light for `t >= 0` against those planes and drawn only when the sweep meets the band; the sweep covers the depth bias, which moves the receiver along the light. Rigid and skinned casters use the same test.

Shadow draws per frame in the stress probe, RTX 2080 Vulkan, 1280×720:

| Arm | Cascade 1 | 2 | 3 | 4 | Color |
|---|---|---|---|---|---|
| v1.2.2 | 3 draws, 87 instances, 1,772,979 indices | 3, 241, 4,947,843 | 3, 241, 4,947,843 | 3, 241, 4,947,843 | 608, 15,081, 6,209,046 |
| cascade cull | 1, 1, 3 | 3, 33, 659,715 | 3, 229, 4,700,451 | 3, 241, 4,947,843 | same |

Pass timestamp p10 in µs, three alternating probe pairs, base then cull, load 19 to 26. The third pair ran in a load spike that also lowered the GPU clock, seen as cascade 4 at 269 µs against 205:

| Pair | Arm | Whole | Cascade 1 | Cascade 2 | Cascade 3 | Cascade 4 | Color |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | base | 1216.5 | 71.6 | 205.2 | 208.1 | 205.5 | 487.6 |
| 1 | cull | 1011.7 | 38.7 | 42.6 | 199.4 | 205.9 | 487.8 |
| 2 | base | 1221.3 | 72.7 | 205.7 | 208.9 | 206.3 | 489.5 |
| 2 | cull | 1028.8 | 43.0 | 46.9 | 200.2 | 206.8 | 489.7 |
| 3 | base | 1613.9 | 109.1 | 287.0 | 274.0 | 269.2 | 629.5 |
| 3 | cull | 1306.3 | 49.2 | 55.3 | 258.9 | 268.1 | 630.8 |

Whole falls 16 to 19% in all three pairs, cascade 1 by 41 to 55%, cascade 2 by 77 to 81% and cascade 3 by 4 to 6%; cascade 4 draws the same and color stays. An earlier p50 sample of six alternating pairs through desk.sh at load 35 to 60 gave main 3.031 → 2.264 ms, gpu 1.395 → 1.006 ms and frame 3.124 → 2.297 ms; not a gate number.

Captures frozen at 10 s are byte-identical on both arms for game (35cfae2d8dec1dece1b1755bfe4f82a0) and stress (aaf6f85390196d4898f3dd6b3b953e7e). Pictures: `test/lights/pictures.blood` case 100 puts a rigid caster behind the camera under a low sun so its shadow lands in a near cascade; with the sweep replaced by a test of the sphere alone the picture falls to 96.76%. The skinned test places an animated mannequin behind the view; the first two cascades cull it and the third draws it (cascade shadow draws [0, 0, 2], 22 pixels differ), and the test fails when the skinned cull is removed.

CPU cost of the cull: the Debian laptop never came quiet, other jobs kept it at load 8 to 44. Three alternating pairs through pairs-speed gave app-thread main 7.939 → 8.072 ms, burdened by the load; four pairs of the per-frame CpuTime p10 gave 5.986 → 5.359 ms; the lowest frame over the runs was 3.758 ms base against 3.734 ms cull. No added cost appears above the noise; the test replaces the outline loop the rigid casters already ran.

## Sample game GPU profile and two design trials (ua026m, 2026-12-30)

The game on the Debian laptop's Intel Iris Xe (Vulkan, 1920×1080) is eleven times the RTX 2080 time of ua026k: whole GPU p50 3.87 to 4.03 ms against 0.324 ms, under other lanes' load (12 to 26 on 16 threads). The whole profile below ran there; the kept change was then confirmed on the RTX card with the same probe when the desktop freed up. A temporary native probe host, removed with the lane, wrote a timestamp pair around every render pass, and could replace one WGSL module by hash or discard the MSAA store. Each arm ran two seconds, alternating arms in a session; the tables give the p10 of each pass in µs.

The frame is five passes: four shadow cascades (21, 29, 29 and 29 draws), then the colour pass, 29 draws. The colour pass renders into a 4× MSAA depth buffer and an 8-bit sRGB colour attachment and resolves straight into the canvas; there is no separate tone map pass and no wider target, and the skybox is a full-screen draw inside the colour pass. Base arm, one session:

| Arm | Cascade 1 | Cascade 2 | Cascade 3 | Cascade 4 | Colour | Whole GPU p50 |
|---|---:|---:|---:|---:|---:|---:|
| base | 88.5 | 98.1 | 96.6 | 96.1 | 3570.2 | 4030 |

### Ablation of the colour pass (Intel)

One module replaced or one probe switch, two runs each, p10 in µs:

| Arm | Colour p10 | Change | What it removes |
|---|---:|---:|---|
| base (six sessions) | 3379 to 4029 | | |
| all draws off | 332, 183 | −93% | every draw; pass start, clears, resolve and store remain |
| lit vertex at clip (−2,−2,−2,1) | 889, 905 | −74% | lit raster and fragments; the vertex stage stays |
| lit fragment returns 0.5 | 1220, 1260 | −67% | the lit shading; raster and interpolation stay |
| five shadow compare samples return 1.0 | 2323, 2195 | −41% | the five shadow taps with their coordinates |
| ambient harmonics and sky reflection zero | 3470, 3467 | −7% | the ambient probe and the procedural sky reflection |
| skybox fragment returns 0.5 | 3899, 3322 | none | skybox |
| MSAA colour and depth store discarded | 3825, 3447 | none | the stores that the resolve reads |
| resolve target dropped | 3631, 3563 | −4% | the MSAA resolve |
| depth and colour clear skipped | 849, 847 | | every fragment sits behind the previous frame's depth, so this repeats the clip row; the clear is inside the all-draws-off row |

Overdraw was not measurable on the Intel card: the pipeline statistics query returned zero invocations for the pass (Mesa does not implement it there). The raster share is bounded from above by the fragment and clip rows instead. Split of the colour pass, about 3.6 ms: pass start, clear, resolve and store 260 µs (7%); vertex and primitive front end of the 29 draws 630 (18%); lit raster and interpolation 343 (9%); shading 2480 (69%), of which the five-tap shadow filter is 1480 (41% of the pass), the Burst and GGX BRDF with the light setup 750 (21%), the ambient harmonics and sky reflection 250 (7%). The game's lit shader has no texture reads (0 `textureSample`; the 11 `textureSampleCompareLevel` are the shadow depth taps, 5 executed per pixel), so mip level, anisotropy and filtering of material textures have nothing to change here.

These proportions are not the RTX ones. ua026k put the RTX colour pass at 290 µs: base 112 (39%), shadow filter 47 (16%), BRDF and setup 67 (23%), ambient and sky 33 (11%). The sample-heavy shadow filter costs far more on the Intel card than on the RTX card, so an arithmetic lever measured here is smaller there and a shadow-sample lever would be larger. The base part has no merge, format or discard lever left: the target is already an 8-bit sRGB canvas with no tone map pass or intermediate target, and the store discard and resolve drop moved nothing (none and −4% on Intel).

### Trials

1. ThreeBlood `src/lights/shade.blood`, the shadow filter: the Vogel disk rotation as one cos and one sin for each pixel, the five tap constants as constants, and the layer, tile size and bounds hoisted out of the five taps. Rigid fragment WGSL 1237 → 1207 lines, `let` 814 → 764, cos 11 → 2, sin 11 → 2, sqrt 13 → 3, divisions 30 → 20, storage loads 56 → 48. Three alternating pairs, colour p10 3762, 3576, 3599 (base) → 3828, 3635, 3620: all three higher, by 0.6 to 1.8%. No gain: the five compare samples dominate, not the trigonometry. Reverted; ThreeBlood stays at v1.2.3.
2. Engine `src/render/standard.blood` and `src/lights/reflectionProbe.blood`, the lit shader: one `LitSurface` record for each pixel (the material values and the terms shared by the direct, ambient and reflection code: albedo, metalness, the two `(1 − a)` factors, f0 and its complement, the diffuse factor, the material normal, the normalized view), one `lightHarmonics` node shared by the ambient and the sky reflection, and the duplicate `normalize` of the already normalized `materialNormal()` dropped. Rigid fragment WGSL 1237 → 1204 lines, `let` 814 → 781, `normalize` 18 → 16; the 11 `textureSampleCompareLevel`, 2 `pow`, 30 divisions and 13 `sqrt` are unchanged. Capture at 10 s byte-identical to base (d3ced8e583e6d5d9fded0134de6ab9da). Intel, three alternating pairs, colour p10 3570, 3769, 4181 → 3476, 3587, 4059: all three lower, median −4.8%. RTX 2080 confirmation, alternating pairs: the clean pair (4821 and 4809 frames) colour p10 291.9 → 292.9 µs, p50 297.0 → 297.5, whole GPU p50 0.3543 → 0.3545 ms, frame p50 0.410 → 0.411: flat, though a 4% gain would have read as 280 µs. Two further pairs ran into other jobs (332 and 554 frames, frame p50 2.3 to 3.7 ms) and are not comparable (base 290.2 → 346.1, 344.7 → 336.1). Kept: the Intel gain does not carry to the RTX card, but the change removes duplicate work with byte-identical pictures and no cost there. The RTX probe reproduces ua026k: cascades 6.1, 4.3, 4.7, 4.1 µs, colour 291.9 µs p10 against 290 µs.

The largest item left in the game on both cards is the five-tap shadow filter (47 µs on the RTX card). Its two levers were both measured before: a cheaper filter (hardware bilinear compare or fewer taps) moves the shadow edges against the Unity goldens and the r188 reference; a per-cascade coarse shadow that proves the five taps equal costs more than it saves at four cascades (ua026k). AC-7 stays open for the quiet round on the RTX card: the kept change is flat there (291.9 → 292.9 µs colour p10), so the shadow filter remains the only lever of size measured on the gate card.

## What the browser main thread waits for (2026-12-30)

The browser rounds have no frame limit, so Chromium draws about 920 to 1,080 pictures per second and its own work becomes the limit. The final build at 32ac7d7, RTX 2080, 1280×720, invisible screen. Main thread p50 in ms, 6 to 8 s for each run, one run each, so these are not official rows.

| Case | No frame limit (the rounds) | 60 Hz limit | Native Godot, main thread |
|---|---:|---:|---:|
| Camera only | 0.125 | 0.185 | |
| 100,000 particles | 0.605 | 0.310 | 0.083 |
| 120 characters | 0.590 | 0.975 | |
| 300 agents | 0.555 | 1.535 | |

CPU profile of the particles without a limit, self time as a share of the whole time: `getCurrentTexture` 27.2%, `submit` 21.9%, other browser code 35.0%. The largest Wasm function takes 4.2%. With the 60 Hz limit `getCurrentTexture` falls to 0.1%.

1. In the particle case the browser waits for the graphics process, and the measured main time contains this wait. The characters show the same wait (27.4%). The crowd does not (0.9%): there most of the time is Wasm.
2. **The particle case cannot reach the native Godot number in Chromium.** The frame with only a camera takes 0.125 ms, more than the 0.083 ms of the complete Godot frame.
3. At 60 Hz the processor runs at a lower clock, so the other cases take longer. Compare the 60 Hz column with itself only.


## Shadow LODs, background last and the frame gap (ua026o, 2026-12-31)

ThreeBlood 1.4.0 (29e0b46) with the Rust host, RTX 2080 Vulkan, 4× MSAA, uncapped. Three alternating pairs for each lever (old build, new build, in turn) through desk.sh, `STRESS_MODE=measure STRESS_SETTLE=3 STRESS_PROFILE=5` for stress and 4 for game, with the desktop load of each run beside it. p50 in ms unless named. The probe and statistics numbers below are diagnostics under the desktop's load; the quiet official rounds belong to the coordinator.

### Shadow LODs (kept, ThreeBlood 36c3ec8)

`tools/meshopt` here holds only the cache and fetch shims, with no simplify binding, so the LODs use the `simplifyQem` already in `src/pipelines/meshlets.blood` (face and border quadrics, point regularization, flip test, error in normalized units). `src/render/shadowlods.blood` simplifies a geometry once, when a shadow draw first needs it: four levels at 0.55, 0.25, 0.12 and 0.06 of the triangles with error caps 0.004, 0.02, 0.06 and 0.15 of the mesh extent and regularization 0.01, 0.01, 0.01 and 0.1; geometries under 600 indices, wide, instanced, pooled, morphed, indirect or without an index attribute keep their full list. Each level stores its cumulative world error. `ShadowView.texel` is the larger texel side of the orthographic cascade (from the clip matrix) and `drawShadows` passes half of it to `drawRuns`, which picks the coarsest level whose error times the widest row of the object's world matrices stays under that half texel; skinned rows use a scale of 1. Non-cascade shadow types and special draws (hooked, counted, partial ranges, groups, lines, points, sprites) keep the full list. The simplifier runs once per geometry at load, not per frame.

Stress, load 11 (last pair 10.99→11.05), three pairs, base 29e0b46 against 36c3ec8:

| Arm | Frame p50 | GPU p50 | Main p50 | FPS |
|---|---:|---:|---:|---:|
| Base | 1.0601, 1.0839, 1.0763 | 1.0057, 1.0097, 1.0260 | | 882 (median) |
| Shadow LODs | 0.9328, 1.0489, 0.9653 | 0.6968, 0.6983, 0.7000 | | 941 (median) |
| Median change | −10.3% | −30.8% | −2.2% | +6.7% |

GPU won all three pairs by 30 to 32%; the frame followed the GPU down except the second pair, where the main thread (load spike) held it. Pictures at 10 s (`STRESS_MODE=capture STRESS_FREEZE=10 STRESS_FRAMES=12`): base against LODs 99.999% within 8 levels, 41 different pixels (0.0044%), max 36, mean 0.0003; both against the r188 golden 89.945% within 8 and 99.326% within 32, the same for both arms (a player-vs-golden difference, not the LODs). Debian laptop: `test/shadow.mjs`, `test/skinned.mjs`, `test/lights.mjs` (99 light and shadow cases match r188 in 9 frames and 2 native-host frames; 600 frames keep 160 live GPU objects) and the `test/stress.mjs` pictures (crowd-t00 99.99%, t10 99.99%, t25 99.99%, close-t10 99.95%, close-t25 99.97%) pass; `stress.mjs` fails its 600-frame memory-growth check as it did on v1.2.2.

### Overdraw on the RTX card (pipeline statistics)

Temporary probe host `/tmp/ua026o/threeblood-host-stats` with `QueryType::PipelineStatistics` (vertex, clipper, fragment invocations) begun in every render pass with color attachments (the four shadow passes have none), `STRESS_STATS=1`, base 29e0b46 player. Per frame:

| Case | Viewport | Vertices | Primitives | Fragments | Overdraw |
|---|---|---:|---:|---:|---:|
| Game, base | 1920×1080 | 18,307 | 10,531 | 4,260,845 | 2.06 |
| Game, background last | 1920×1080 | 18,279 | 10,333 | 2,193,535 | 1.06 |
| Stress, base | 1280×720 | 3,107,877 | 1,831,530 | 2,062,940 | 2.24 |
| Stress, background last | 1280×720 | 3,108,191 | 1,832,079 | 2,063,130 | 2.24 |

The game's overdraw is the procedural sky drawn first, with depth test off, over the whole canvas; the rest of the pass is 1.06. The stress scene has no backdrop (`clearFlags` solid color) and its 2.24 is the crowd and props over each other; its GPU time is 0.70 ms and its frame is main-thread bound, so no sort was tried there. After the background change the game's overdraw is below 1.2, so a front-to-back sort or a depth pass for the large meshes has at most 6% of the fragments to save and was not added.

### Background last with a depth test (kept, ThreeBlood ebe7e8f)

`src/environment/sky.blood`: the backdrop material has `depthTest` on (still no depth write). `src/render/draw.blood`: `Frame.backdropLate` is set in `renderScene` when the pass is not reversed, clears color and depth (`autoClear`, `autoClearDepth`) and clears depth to 1.0; the backdrop run then goes after the opaque part (before the transparent part) instead of before all runs. Reversed depth buffers, kept depth, other clear depths, the hooked path (`f.late`) and non-opaque-only scenes keep the r188 order.

Game, load 17 to 20, three pairs, base 36c3ec8 against ebe7e8f:

| Arm | Frame p50 | GPU p50 | Main p50 | FPS |
|---|---:|---:|---:|---:|
| Base | 0.3756, 0.3767, 0.3765 | 0.3224, 0.3237, 0.3238 | 0.1878, 0.1997, 0.1896 | 2568 (median) |
| Background last | 0.3324, 0.3360, 0.3356 | 0.2785, 0.2806, 0.2826 | 0.1717, 0.1740, 0.1666 | 2894 (median) |
| Median change | −10.9% | −13.3% | −9.4% | +12.7% |

Frame, GPU and FPS won all three pairs (GPU 0.3224 → 0.2785, 0.3237 → 0.2806, 0.3238 → 0.2826). The GPU time is 0.2806 ms, still 0.0036 above the 0.277 ms that the 2× game frame allows, and the frame is 0.3356 ms with the 0.053 ms gap below. Stress under load 17 to 22: GPU 0.7025 → 0.7014 (−0.2%, one of three pairs lower), frame 1.1517 → 1.1486 (−0.3%), main-thread bound. Captures at 10 s of the engine game and stress players: 0 differing pixels, byte-identical. Debian laptop: `test/render.mjs` (118 scenes, 0 differing), `test/lights.mjs`, `test/skinned.mjs`, `test/shadow.mjs` pass; `test/stress.mjs` pictures 99.95 to 99.99% as above.

### Where the GPU waits between frames (out: no renderer lever)

Temporary probe host `/tmp/ua026o/threeblood-host-probe2` (old Rust host, `STRESS_MODE=measure STRESS_SETTLE=3 STRESS_PROFILE=4 STRESS_UNCAPPED=1`, RTX 2080). It records a timestamp pair around each frame's commands (`BeginTicks`, `EndTicks`, period 1 ns), the CPU intervals (acquire, pull, draw, present, loop), the number of queue submissions, writes and write bytes in the profile window, and `STRESS_LATENCY` for `desired_maximum_frame_latency` (swapchain images = latency + 1). Diagnostics, load 7 to 16:

| Arm | Frame p50 | GPU p50 | End→next Begin p50 | Submits | Writes / bytes per frame |
|---|---:|---:|---:|---:|---:|
| Game, default | 0.3863 | 0.3325 | 0.0532 | 1.0 | 6.0 / 3,047 |
| Game, `STRESS_NOTIMER=1` | 0.3724 | — | — | | |
| Game, `STRESS_NOWRITES=1` | 0.3867 | 0.3293 | 0.0553 | 1.0 | 6.0 (skipped) |
| Game, latency 2 | 0.3706 | 0.3219 | 0.0474 | | |
| Game, latency 3 | 0.3633 | 0.3201 | 0.0471 | | |
| Game, latency 4 | 0.3614 | 0.3188 | 0.0511 | | |
| Stress, default | 1.1215 | 1.0444 | 0.0492 | 1.0 | 4.3 / 375,095 |

The gap is the same 0.047 to 0.055 ms in both cases and does not change with the timer (frame 0.3722 against 0.3724), with more images in flight (gap 0.0473, 0.0471 and 0.0511 at latency 2, 3 and 4; the acquire wait 0.0973, 0.0660 and 0.0811; the frame 0.3706, 0.3633 and 0.3614, within run noise), with the writes removed (0.0553), or with the write volume (375 KB in stress against 3 KB in the game). The CPU is not the limit: it runs one frame ahead (acquire waits 0.108 ms, draw 0.188 ms, frame 0.372 ms) and there is one submit per frame with no write after a pass began. The acquire already happens before the app's commands are pulled and encoded in both hosts. The 0.05 ms is a fixed GPU-side cost of the per-frame submission boundary (queue submit, swapchain barrier and present, and the tail of the last pass after the end timestamp); no ThreeBlood or host change in the lane moved it. `STRESS_NOTIMER=1` saves 34 µs of CPU (draw 0.188 → 0.154, acquire 0.108 → 0.148) and no frame time.

### Rejected levers

- **Skip the five-tap shadow filter for faces turned away from the light** (`src/lights/shade.blood`, hooked models, a real `dotNL > 0` branch before the filter). Game, load 19 to 27: GPU 0.3236, 0.3215, 0.3295 → 0.3253, 0.3256, 0.3279; frame 0.3809, 0.3749, 0.3816 → 0.3775, 0.3797, 0.3797; medians GPU +0.6%, frame −0.3%: no win. Stress pairs ran base (no LODs) against LODs plus the branch: GPU 1.0583 → 0.7154, against the 0.6983 of the LOD-only pairs at load 11, so no gain there either. Out. Faces outside the shadow distance already skip the filter: `cascadeRecord` finds no cascade and `shadowOf` returns 1 without calling the filter.
- **Discard the MSAA colour and depth stores** (`src/render/draw.blood` `beginTarget`: `storeOp: "discard"` on a colour with a resolve target and on the depth of a colour pass). Game, load 7 to 9, base ebe7e8f: GPU 0.2832, 0.2857, 0.2857 → 0.2889, 0.2896, 0.2896; frame 0.3337, 0.3382, 0.3387 → 0.3417, 0.3425, 0.3432; all three pairs worse (+1.4% GPU, +1.3% frame). Matches ua026m's "none" on the Intel card. Out.

The game's 0.3356 ms frame (0.2806 GPU + 0.053 gap) is 21% above the 0.277 ms limit; the GPU time alone is 0.0036 above it. The game's 0.2806 ms GPU time is the four shadow passes (23 µs in ua026k's pass profile) and the colour pass with resolve (about 257 µs: ua026k's 290 µs less the 43 µs the hidden sky fragments cost; of the rest, base 112 and lit fragments about 150). The only remaining item of size is the five-tap shadow filter (47 µs), whose cheaper variants and coarse-shadow alternatives were rejected in ua026k and ua026m, and f16 shading, which ThreeBlood's TSL emitter does not express today and which would need the adapter feature, a fallback and a picture check. AC-7 stays open. Stress GPU is 0.698 ms against the 1.018 ms that the 2× frame needed; its frame is main-thread bound (0.957 ms main against 0.70 ms GPU). AC-5 stays open for the coordinator's quiet round.

### Old and new native host

For the coordinator's host change: `~/.cache/herdr-prd-fleet/unity-api/evidence/ua026o-host.md` compares ThreeBlood 29e0b46 (Rust host, two threads) against 3e41b21 (Blood host, one thread) on the unchanged engine 3ff25e5, stress and game, three alternating pairs each. Stress frame 1.1047 → 1.6785 (+51.9%, main 0.9756 → 1.5967), GPU 1.0305 → 1.0163 (−1.4%); game frame 0.3808 → 0.3825 (+0.5%), main 0.1985 → 0.2725 (+37.3%), GPU 0.3274 → 0.3274 (0.0%). The new host's single thread makes stress main-thread bound; the game stays GPU bound.

## Shadow LOD review round: five faults fixed, the first-frame cost and the game pass table (ua026o, 2026-12-31)

Review round 1 of the shadow LODs (ThreeBlood `36c3ec8`) and the background drawn last (`ebe7e8f`) found five faults and asked for a game pass table. All five are fixed on `origin/ua026o` on top of v1.4.0; the engine pin stays at v1.4.0.

### The five faults and their tests

Nine picture cases in `test/lights/pictures.mjs` (kinds 101 to 109, `test/lights/pictures.blood` for the Blood side) are the red tests: they fail on `ebe7e8f` and pass on the fix, in the browser and in the native host. Kinds 101 to 107 use a coarse 64-texel shadow map over 8 m so a dense ball (8928 indices) gets a list; the picture limit for kinds 101 and up is 98% (a half-texel list error shows as about 1% of pixels at 256 px with that map).

| # | Fault | Red test | Fix |
|---|---|---|---|
| 1 | A mesh that changes keeps its old lists | 101: half the indices collapse at frame 2; the stale list drew 1071 indices, the fresh mesh must draw 8928 and match r188; 107: a dynamic position attribute got a list (1068 instead of 8928) | `refreshAt` drops the lists into `GpuCache.retiredLods` (destroyed after the render call in `dropRetired`) and sets `lodTried` on a position or index rewrite; `shadowLods` gives no lists to a geometry with a dynamic watched attribute |
| 2 | Cut-out materials and vertex displacement | 102: alphaTest checker ball drew 2229 indices and moved its holes (before the UVs were added the map was cut everywhere); 103: position-node ball drew 1068 and the picture was 95.8% | `shadowLodAt` returns the full list when the depth pipeline cuts: `V_ALPHA_TEST` or `looks[look].cuts(tested || lights.transmitted)` |
| 3 | Background last over opaque meshes without depth write | 104: sky plus opaque `depthWrite = false` spheres was 86.7% | `Look.hides` (no NO_DEPTH_WRITE, NO_DEPTH_TEST, NO_COLOR, STENCIL; NormalBlending; LessEqualDepth); `Frame.opaqueHides` scans the view's opaque items and `backdropLate` is off when any fails; the late order also needs no render callback (`exact`) |
| 4 | Skinned mesh counted as scale 1 | 105 vs 106: the same strip at 1 and at geometry 1/100 with the skeleton at 100 drew 576 against 285 indices and 98.2% picture | `Frame.notePaletteScale` keeps the square of the largest bone-row scale of the frame from the rows `Frame.palette` writes; a skinned run uses it as `widest` |
| 5 | First-frame build time | 108: three dense balls must build one mesh a frame (18924, 11064, 3204 indices); 109: a 100,352-triangle sheet must keep its full 301,056-index list | `GpuCache.shadowLods` builds at most one geometry a frame (`lodFrame`), queues the rest in `lodWaiting` and `buildWaiting` serves one per frame even when no shadow map redraws; a geometry over 60,000 indices (20,000 triangles) gets no lists |

### First-frame build time (fault 5), measured

The build is `simplifyQem` over the four levels in `GpuCache.shadowLods`, on the app thread at the first shadow frame of a geometry. Browser: the stress scene built by `tools/web/build`, 21 ticks timed with `performance.now()` (a scratch copy of `test/stress.mjs`); and `TIME=1 WEB=1 KIND=109 node test/lights.mjs` for the 100,352-triangle sheet (frame 0 includes the pipeline creation of the frame). Native: the ThreeBlood host in measure mode (`STRESS_MODE=measure STRESS_SETTLE=0 STRESS_PROFILE=0.4-0.5 STRESS_UNCAPPED=1`), the stress player of the engine, RTX 2080 desktop.

| Case, browser (wasm, laptop) | Frame 0 | Frame 1 | Frame 2 | Steady p50 |
|---|---:|---:|---:|---:|
| Stress before (3 meshes built in frame 0) | 277.43 | 3.36 | 8.11 | 1.0 |
| Stress after (one mesh a frame) | 269.96 | 17.89 | 6.77 | 1.3 |
| 100,352-triangle sheet before | 285.42 | 0.75 | 0.16 | 0.14 |
| 100,352-triangle sheet after (over the limit) | 99.85 | 0.80 | 0.13 | 0.15 |

Native, the first six CPU times of the measure window in ms (the window records from the first tick after the start, so the first shadow pipelines are in the second row):

| Case, native host (RTX 2080) | Rows |
|---|---|
| Stress before (three meshes in one frame) | 1.30, 151.79, 3.91, 3.21, 3.99, 2.10 |
| Stress after (one mesh a frame) | 1.79, 138.54, 11.74, 3.60, 3.95, 1.92 |

The largest mesh (8012 triangles) dominates its frame in both arms; the other two (5732 and 1548 triangles) move to the next two frames (11.7 and 3.6 ms).

The stress scene has three geometries over 600 indices: the two mannequin meshes (5732 and 8012 triangles) and the warden (1548 triangles). Before the fix all three lists build in frame 0 (277.43 ms with the pipelines); after the fix frame 0 is 269.96 ms, frame 1 is 17.89 ms (the 8012-triangle mannequin mesh, about 2 µs a triangle in wasm on the laptop) and frame 2 is 6.77 ms, then frame 3 is back at 1.37 ms. The 100,352-triangle sheet cost about 185 ms in the browser before the limit and nothing after.

### Game pass table after both levers (RTX 2080, Vulkan, 1920×1080, load 9)

| Pass | p50 µs | Vertices | Primitives | Fragments |
|---|---:|---:|---:|---:|
| Shadow cascade 1 (2048×2048 depth) | 17.6 | 6,668 | 5,690 | 0 |
| Shadow cascade 2 | 12.7 | 15,302 | 10,236 | 0 |
| Shadow cascade 3 | 13.3 | 11,650 | 8,136 | 0 |
| Shadow cascade 4 | 12.3 | 11,650 | 8,136 | 0 |
| Colour 1920×1080, 4× MSAA resolve to the canvas, depth 24 | 254.9 | 18,360 | 10,980 | 2,198,947 |
| Sum of the pass p50s / whole GPU p50 | 310.8 / 317.3 | | | |

The table is the 237 frames of a 635-frame run at the normal 0.317 ms whole GPU p50; later frames of the run slowed to 0.78 to 0.90 ms while another job was on the card. The colour pass draws 2,198,947 fragments for 2,073,600 pixels, an overdraw of 1.06 after the background is drawn last. The four shadow passes are 56 µs of 317 µs (18%); the colour pass is 255 µs (80%), its base about 112 µs and its lit fragments about 150 µs of which the five-tap shadow filter is 47 µs (ua026k). What bounds the three largest: the colour pass is fragment bound (2.2 million fragments at 1.06 overdraw, 18,360 vertices and 10,980 primitives are small); the cascades draw 0 fragments and 5,690 to 10,236 primitives, and their time does not follow the vertices: cascade 1 has the fewest vertices (6,668) and the highest time (17.6 µs) while cascade 2 has 15,302 vertices at 12.7 µs, so the fixed cost of a pass over the 2048×2048 depth target (16.8 MB clear) bounds them. The single idea that remains for AC-7 is that five-tap Vogel-disk filter in `softShadow` (`src/lights/shade.blood`): a cheaper filter (one or two taps) would save up to 47 µs and the GPU time is only 3.6 µs over the 0.277 ms limit; it changes the soft shadow edge a little and needs a picture decision.

### Memory growth of test/stress.mjs on Debian (review point 8)

`node test/stress.mjs` fails its 600-frame memory-growth assertion on the Debian laptop on v1.4.0 and on the lane alike: `actual: true, expected: false`. The growth of `wasm.memory.buffer` over the 600 frames, from a copy of the test that logs the lengths instead of asserting (same day, same laptop):

| Arm | Before (bytes) | After (bytes) | Growth |
|---|---:|---:|---:|
| v1.4.0 `29e0b46` | 57,344,000 | 57,868,288 | 524,288 (8 pages) |
| ua026o `ebe7e8f` | 57,737,216 | 58,261,504 | 524,288 (8 pages) |

The growth is the same on both arms and is not from the shadow lists. Pictures: v1.4.0 crowd-t00/t10/t25 99.99%, close-t10/t25 99.99%; the lane with the lists 99.99/99.99/99.99 and close-t10 99.95%, close-t25 99.97%.

### The callback guard and the cascade skip (review point 6)

The first late-background order tested `callbacks == 0`. In the game the engine calls `setTransparentSort` during camera setup, which creates the renderer's callback record, so the late order was off in every frame: pairs against the sky-last build went GPU 0.2785 → 0.3112 ms (+11.7%), frame 0.3311 → 0.3658 (+10.5%), fps −9.0%. `f.hooked`, set while collecting the meshes of the frame, is the real guard; without `callbacks == 0` the pairs were flat again (GPU 0.2800 against 0.2822).

The game pass table's idea: a cascade that no visible receiver reaches needs no map. `Frame.receiverReach` is the depth hull of the frame's items along the view axis, skinned meshes by the sphere of their posed bones, and `LightList.cascadeShadow` drops cascades whose band `near+start*span` to `near+end*span` lies outside it while the shadow updates. Grouped, culled, hooked, sprite and bad-pose items keep the full range. In the game the hull ends at the far wall's bounding sphere (42.7 m), so cascade 4 (74.8 to 160 m) draws no map: 3 shadow passes.

With fewer than four cascades the shader took its loop path, and the colour pass rose 254.9 → 264.2 µs (+9 µs, more than the 12.3 µs the skipped cascade saved; pairs +0.8%). `cascadeRecord` now reads up to four splits unrolled with a `count > i` guard and loops only above four. Picture case 110 (four cascades over 160 m, the scene inside the first two) draws 8 passes without the skip and 4 with it (two cascades, moving and still layers); the lights suite matches r188 in all 109 cases. The skinned behind-view scene gained a near receiver in the third cascade: without it the skip left that cascade with no receiver and the caster culling check had no pass to count (shadows `[0, 2]` now).

The first build posed all 240 skinned items of the stress scene inside the hull, on top of the pose the caster culling makes: the stress main thread rose 0.96 → 1.24 ms. The hull now stores the pose in the caster record with the call number and the caster culling reuses it (main 0.879 → 0.896 ms).

| Pairs, skylast vs `63b1483` (three each) | skylast | `63b1483` | Change |
|---|---:|---:|---:|
| Game GPU p50 (ms), load 4.8 to 6.4 | 0.2822 | 0.2765 | −2.0% |
| Game frame p50 (ms) | 0.3341 | 0.3282 | −1.8% |
| Game frames per second | 2950 | 2987 | +1.2% |
| Stress GPU p50 (ms), load 6.4 to 8.5 | 0.6972 | 0.6399 | −8.2% |
| Stress frame p50 (ms) | 0.8847 | 0.8984 | +1.5% |

The stress frame is main-thread bound and the hull costs 0.017 ms a frame there. An earlier game run at load 6.8 to 9.4 gave GPU 0.2806 → 0.2765 ms, frame 0.3348 → 0.3280 ms, fps +2.2%.

Pass table of `92fc010` (RTX 2080, Vulkan, 1920×1080, load 9.4; the pose sharing of `63b1483` is CPU only): shadow cascades 16.8, 13.5 and 12.5 µs (10,098, 15,302 and 11,650 vertices; 7,493, 10,236 and 8,136 primitives), colour 259.2 µs (18,360 vertices, 10,997 primitives, 2,197,496 fragments), pass sum 302.0 µs against a whole GPU p50 of 307.5 µs (317.3 µs before the skip).

## Overflow checks in the link path (ua026p, 2026-12-31)

`transforms1` is 56% setter loop and 40% reader loop of `Bench.Step` (ua026l). Each element touches the
list link of `items` and the link of the Transform, and every link check did its address arithmetic with
overflow checks: `base + idx(id)*64` emitted a `jb` after the add, and `at + ROLE` emitted `mov; add $0x3c;
jb` instead of folding the constant into the compare. `@overflow(wrap)` on `location`, `checkedLink`,
`addressOf`, `objectLink` (`src/core/translation.blood`) and `componentData` (`src/core/component.blood`)
wraps only those address adds; the generation, bounds and role checks stay.

Server player, desktop under load 9.1 to 11.7, three alternating pairs, `transforms1` script p50:
0.1093/0.1089/0.1109 base against 0.1001/0.0995/0.0986 wrap (median −9.0%, won 3 of 3), built values equal.
`perf stat -e instructions:u` over 5 s: 75.36 G base against 76.25 G wrap, which is about 7% fewer
instructions for each frame because the wrap build ran 9% more frames in the same time. The hot loop's
role check is now `cmpl $1,0x3c(%rdx)` and the id check `cmp %r15,0x0(%r13,%r15,1)`, with no add or `jb`.
An earlier attempt that also put the attribute on `Transform.position`, `setLocalPosition` and the other
public accessors made `Bench.Step` grow from 557 to 816 instructions and won 1 of 3 pairs; the attribute
belongs on the small inlined helpers only.

## Browser cubes: a mapped staging ring for large writes (ua026p, 2026-12-31)

CPU profile of the browser cubes case (desktop, 1280×720, no frame limit, `web-prof.mjs`, 100 µs samples):
`writeBuffer` 32.9% of the main thread, wasm functions 46% (bench step, `updateTransforms`, render),
browser code 7%, `submit` 0.7%, `getCurrentTexture` 0.6%. The 10,000 instance matrices are one
`GPUQueue.writeBuffer` of 640,000 bytes each frame, and four small uniform writes of 4 to 720 bytes.
`queue.writeBuffer` copies into a transfer buffer that the GPU process copies again.

ThreeBlood `host/web/gpu/exec.js` (branch `ua026p`, a8375d2): a ring of eight mapped staging buffers
(`MAP_WRITE | COPY_SRC`, 1 MiB each, made on the first large write and grown when a write is larger). The
page copies the bytes once with a typed-array `set`, unmaps, and a `copyBufferToBuffer` in the frame's
encoder moves them on the GPU; the slot is mapped again right after the submit that reads it. Writes
under 64 KiB, unaligned ones, ones that do not fit the destination, and frames where no slot is mapped
fall back to `writeBuffer`. A four-slot ring with the re-map behind `onSubmittedWorkDone` starved: 2,655
of 5,078 large writes fell back, and growing the ring while a slot was encoded destroyed a buffer the
submit still used (WebGPU validation error). Eight slots and the direct re-map leave 193 of 2,913
falling back. The profile after the change: `writeBuffer` 10.4% (the small writes), `stageWrite` 2.4%.

Desktop under load 12 to 17 (other lanes), three alternating pairs, browser cubes `main` p50:
1.345/1.170/1.290 ms base against 1.245/1.010/1.135 ring (median −12.0%, won 3 of 3); built values
`[10000, 10000, 10000, 10000, 10000, 10000]` in all six runs. The runs are busy, so the quiet round
decides the browser cubes box (0.775 → 0.664 ms target). The same ring serves every large write of the
web host, not only instances.

A second ring of sixteen 4 KiB slots for the small uniform writes (4 to 720 bytes each) was measured against
the eight-slot ring alone: browser cubes `main` p50 1.000/0.810/0.745 → 0.765/0.835/0.685 ms, three
alternating pairs at load 9.8 to 10.0, won 2 of 3 (−23.5%, +3.1%, −8.1%). Not kept: a lever stays only when
it wins all three pairs, and the small writes are 10.4% of the profile at most.

## Browser cubes ring: one submit for each large write, a 4 MiB limit and a test (ua026p review 1, 2026-12-31)

The ring kept `if (encoder) submit()` in command 16, so the write after a staged copy submitted the encoder.
Submits per frame (instrumented dist, desktop): base `writeBuffer` 1.00 in cubes, stress and characters; ring
a8375d2 stress 1.275 (931 submits for 730 frames), cubes 1.00, characters 1.00; after the fix stress 1.00
(974 for 974), cubes 1.00 (1539 for 1539), characters 1.00 (1195 for 1195). A `copies` flag marks an encoder
that holds only staged copies: a staged write joins it; a direct `queue.writeBuffer` submits only when the
encoder holds anything else or a staged copy of the same buffer overlaps it; `writeTexture` submits only for a
non-copy encoder. Slots are capped at 4 MiB (larger writes take `writeBuffer`) and old slots are destroyed
after the submit that reads them instead of being left to the collector. Writes under 64 KiB stay direct.

ThreeBlood `test/gpu/browser.mjs` has a `staging` phase, called from `test/gpu.mjs`: two large writes to one
buffer, large then small and small then large on an overlapping range, a write after a copy that reads the
buffer, more large writes than slots (the ninth overlapping the first), growth in the middle of a frame, and a
buffer destroyed in the same frame after a write. The bytes must equal `writeBuffer`'s. With the ordering
removed (`if (encoder && !copies) submit()`, the `copies` branch and the overlap check) the phase fails:
`growth, buffer: byte 0 is 5, not 133`.

Browser pairs at the quiet load of the review (desktop, load 5.5–8.5, three alternating pairs, base `writeBuffer`
against the fixed ring, `main` p50 in ms):

| Case | Base runs | Ring runs | Median | Pairs won | Target |
|---|---|---|---|---|---:|
| cubes | 0.805 / 0.715 / 0.680 | 0.760 / 0.630 / 0.755 | 0.715 → 0.755 | 2 of 3 | 0.664, not reached by either |
| characters | 0.555 / 0.550 / 0.660 | 0.415 / 0.445 / 0.535 | 0.555 → 0.445 (−19.8%) | 3 of 3 | 0.533, passed with the ring |
| stress | 1.600 / 1.615 / 1.765 | 1.620 / 1.675 / 1.640 | 1.615 → 1.640 (+1.5%) | 0 of 3 | — |

The ring is a clear win for characters (its 120 instance matrices, 122,880 bytes, take the staged path) and
mixed for cubes and stress at quiet load, where `writeBuffer` is cheap. Built values equal in all 18 runs.

## Particles: the checkpoint is on the shorter thread (ua026p review 1, 2026-12-31)

`particleCheckpoint` was 13.7% of the app thread's samples in the player profile, so the review asked whether
the work could go where it fits better. Two answers, both measured:

- The server build does not run the checkpoint (particles main p50 0.0104 ms there, base 0.0104/0.0102/0.0104
  against 0.0101/0.0099/0.0103 in place).
- In the player, the app thread is the shorter thread: 28.5 µs against 101.9 µs of drawing (frame table in
  `evidence/ua026p-frame.md`). `main` is the longer thread, so work removed from the app thread does not move
  it. In-place checkpoint (field stores, no modulo) against base, three alternating pairs at load 4.5–5.1:
  main 0.0817/0.0831/0.0813 → 0.0824/0.0819/0.0817, median 0.0817 → 0.0819, won 1 of 3. Not kept.

The particles gap (0.081 → 0.042) is the draw thread: the GPU is the longer side (gpu 0.168 ms) and the draw
thread waits on it, so a lever there must be in the host or in what the GPU draws.

## What a frame waits for: the longer thread (ua026p review 1, 2026-12-31)

`evidence/ua026p-frame.md` has the tables. Old host (two threads), longer thread per case: empty is the draw
thread (133 µs against 13 µs of app), particles the draw thread (197 against 29), cubes the app thread (359
against 236). New host (one thread): acquire + app + run + present = 158.5 / 576.8 / 216.0 µs for empty /
cubes / particles, with the app at 21 / 370 / 41 µs and run + present at 61 + 49, 236 + 49, 98 + 51. So moving
the app work of particles (the checkpoint) moves nothing — main is the draw thread — and a split with recording
on one thread and submit + present on another bounds the drawing side at max(record, submit + present): 61 µs
for empty, 98 for particles, 236 for cubes (which stays app-bound). A small trial of that split in the old host
did not run: deferring the submit also defers the readback `map_async` and the timer read, and wgpu refuses the
next submit with a buffer still mapped; the readback and timer paths would have to move first.

## Boxes and the crowd on several cores (ua026n, 2026-12-31)

Base 3ff25e5 on the CachyOS laptop (i5-7300U, 2 cores, 4 threads), built there with the same toolchain for both
arms. Alternating pairs through `offload.sh` on the cachyos-laptop, `bench/cases/drive.py`: `script` p50 for the
boxes (500 steps) and `main` p50 for the agents (5 s). Load1 is written beside each pair. The desktop was above
load 40 all session, so these pairs compare revisions on the laptop only; the official rounds on the Ryzen decide.

### The parallel shape of dtCrowd::update

Temporary monotonic timers around every phase of `dtCrowd::update` and the pre and post loops of `nav_step`
(not committed), averaged over 256 updates, 300 agents, cachyos-laptop, load1 1.1-2.2, µs per update. `crowd` is
the whole `dtCrowd::update`, which is the sum of the phases below.

| Phase | µs | Runs on |
|---|---:|---|
| checkPathValidity (`valid`) | 67.7 | serial |
| updateMoveRequest (`move`) | 3.3 | serial |
| updateTopologyOptimization (`topo`) | 7.2 | serial |
| proximity grid build (`grid`) | 16.9 | serial |
| boundary and neighbours (`neigh`) | 98.0 | pool |
| corners and visibility (`corner`) | 209.5 | pool |
| off-mesh trigger (`offmesh`) | 1.8 | serial |
| steering (`steer`) | 5.1 | serial |
| velocity planning (`avoid`) | 267.5 | pool |
| integrate (`integ`) | 5.6 | serial |
| collision iterations (`coll`) | 15.5 | serial |
| corridor movePosition (`movepos`) | 46.4 | pool |
| off-mesh update (`offupd`) | 1.5 | serial |
| whole `dtCrowd::update` | 747.4 | |
| nav_step pre / post loop | 5.7 / 4.5 | serial |

The serial phases are 125 µs of the 747 (17%); the four pool phases are the rest. `valid` is the largest serial
phase, then `grid` (17), `coll` (15) and `topo` (7).

1. **`checkPathValidity` on the pool.** Each agent's check writes only its own fields and reads the navmesh, so
   the loop runs in blocks of four with one navmesh query for each worker, as the other crowd loops do.
   Kept: agents main p50 ms 0.9506 → 0.8908, 0.9435 → 0.8811, 0.9425 → 0.8753 (load1 0.9-2.2), all three pairs;
   values equal, `node test/navigation.mjs --native` passed, 300 agents at the same places after 120 frames bit
   for bit.
2. **PGO of Detour on Linux.** clang `-fprofile-instr-generate` on the private build of Detour and its bridge,
   trained by the agents case (5 s, 300 agents), merged with `llvm-profdata merge` into `tools/recast/recast.profdata`
   and used with `-fprofile-instr-use` (still `-ffp-contract=off`). The profile is relative to `tools/recast`, so
   every checkout uses it. Kept: agents 0.8794 → 0.8574, 0.8828 → 0.8497, 0.8848 → 0.8523 (load1 1.9-2.1), all
   three pairs; boxes 2.0874 → 2.0566, 2.0718 → 2.0549, 2.0791 → 2.0693, also three pairs; values equal and
   `node test/navigation.mjs --native` passed.
3. **PGO of Box3D on Linux.** The same procedure, trained by the boxes case (500 steps) into
   `tools/box3d/box3d.profdata`. Out: boxes script p50 ms 2.0792 → 2.0578, 2.0634 → 2.0716, 2.0744 → 2.0806
   (load1 2.6-3.1), lost two of three pairs. Not kept; the profile is not committed.
4. **LTO of Detour with its bridge on Linux.** `-flto` for the Linux target of `tools/recast/build` (Detour,
   Recast and `bridge.cpp` compile as bitcode; the Blood linker runs the LTO codegen; it reads the bitcode of
   clang 23.1.7 with an LLVM 22 reader and warns once about an attribute). Kept: agents main p50 ms 0.8679 →
   0.8163, 0.8566 → 0.8125, 0.8506 → 0.8184 against the PGO build (load1 2.8-3.3), all three pairs; values equal
   and `node test/navigation.mjs --native` passed. Boxes were mixed (2.0895 → 2.0300, 2.0182 → 2.0825, 2.1056 →
   2.0688): Box3D is not touched by this lever.
5. **LTO of Box3D with bridge.c.** The same `-flto` for the Linux Box3D build. Out: boxes script p50 ms 2.0987 →
   2.0709, 2.0590 → 2.0695, 2.0631 → 2.0877 (load1 1.7-1.9), lost two of three pairs. Not kept.
6. **AVX2 copy of the avoidance unit, chosen at run time.** `tools/recast/samples.h` holds the circles in one
   vector: four lanes before, eight lanes in the AVX2 copy (`__AVX2__`), so the six circles of a crowd agent fit
   in one group instead of two. `tools/recast/avoid_avx2.cpp` is appended to a second compile of
   `DetourObstacleAvoidance.cpp` with `-mavx2` and the class renamed, and `avoid.h` picks it once with a CPUID
   and XGETBV test (AVX2 bit and YMM state). The arithmetic of each lane and the order of the side sum are
   unchanged, so the bits are equal. Kept: agents main p50 ms 0.8006 → 0.8000, 0.8218 → 0.7853, 0.8064 → 0.7921
   (load1 2.9-3.3); four more pairs 0.8137 → 0.7974, 0.8029 → 0.7837, 0.7913 → 0.8019 (one loss), 0.8046 →
   0.7764 (load1 2.6-3.3): six of seven pairs, median −2.5%. Values equal and `node test/navigation.mjs --native`
   passed, 300 agents bit for bit. The gain is small because `sample()` divides and takes a square root, which
   cost the same per lane in 256-bit vectors.
7. **Box3D stage waits.** Temporary monotonic timers in `physics_world.c` and `scheduler.c` of the private Box3D
   build (not committed), 1,000 boxes, 500 steps, cachyos-laptop (2 workers: the caller and one thread), µs per
   step over 100 steps. On Linux the built-in scheduler is used: `b3RunTaskBatch` waits through
   `b3SchedulerFinishTask`, which polls the task slots and yields, not through the batch semaphore.

   | Stage | µs | | Wait | µs |
   |---|---:|---|---|---:|
   | solve | 936 to 1616 | | background worker asleep in sem_wait | 1670 to 1900 |
   | collide | 142 to 205 | | caller polling in finishTask | 5 to 8 |
   | finalize | 85 to 97 | | tasks per step | 3.1 to 4.7 |
   | pairs | 0.4 to 50 | | batches per step | 3.2 to 5.0 |
   | bullets, sensors | 0 | | | |

   The worker is idle almost the whole step; the caller waits 5 to 8 µs per step for it.
   - **Spin before the sleep.** 3,000 `pause` iterations polling the task slots before `b3WaitSemaphore` in
     `b3SchedulerWorkerMain`, Linux target only (the wasm builds use the external task system). Kept: boxes
     script p50 ms 2.0789 → 2.0305, 2.0886 → 2.0430, 2.0787 → 2.0778, 2.0734 → 2.0520,
     2.0637 → 2.0840, 2.0800 → 2.0719, 2.0335 → 2.0133, 2.0404 → 1.9865, 2.0510 → 1.9739 (load1 1.6-2.4): eleven
     of twelve pairs, one loss, median −1.6%. 300 iterations lost one pair of three (2.0814 → 2.0757,
     2.1002 → 2.0630, 2.0550 → 2.0639) and was not used. Values equal; `node test/physics.mjs` passed on the
     cachyos-laptop: Linux replay matched twice, Chromium replay matched twice.
   - **Block size.** `blocksPerWorker` 32 → 8 in `b3StageParallelFor`. Out: boxes script p50 ms 2.0766 → 2.0696,
     2.0776 → 2.1232, 2.1179 → 2.0673 (load1 2.7-3.0), lost one of three pairs. Not kept.

### Confirmation on the Debian laptop (16 threads)

Base `3ff25e5` and the head (levers 1-5) both built on the Debian laptop with the same toolchain, alternating
pairs through `offload.sh` (`bench/cases/drive.py`), load1 4.1-5.8. Agents (12 crowd workers) main p50 ms
0.2932 → 0.2828, 0.3036 → 0.2906, 0.3078 → 0.2956 (all three, median −4.0%). Boxes (8 Box3D workers) script p50 ms
0.8877 → 0.8754, 0.9264 → 0.8512, 0.8975 → 0.8389 (all three, median −6.5%). Values equal.
`node test/workers.mjs` on the Debian laptop with `offload.sh --gpu` passed: 1,000 boxes and 300 agents at the
same places as the Linux native build, bit for bit, with 1, 2, 4 and 8 workers and with no isolation (0).

### Browser build, base against head (Debian laptop)

`bench/cases/web.mjs` in Chromium on the Debian laptop (Intel Iris Xe, load1 5.5-6.5), both web builds made there
with `tools/web/build`, three alternating pairs each, p50 ms. The browser build has only lever 1 of the five (the
crowd's `checkPathValidity` on the pool); PGO, LTO, AVX2 and the Box3D spin are Linux only. Agents main 0.590 →
0.735, 0.750 → 0.720, 0.765 → 0.740; boxes script 1.535 → 1.540, 1.620 → 1.645, 1.625 → 1.615. Mixed within noise
(the browser's `performance.now()` steps by 5 µs; the load was 5.5-6.5). No browser lever was measured: no quiet
GPU host was free and the two browser compiler trials of 2026-12-30 are already rejected.

### Review 1: fixes, the parallel shape on 12 workers, the caller side of the boxes

**Fixes from the review.**

- `tools/recast/samples.h`: `CircleSamples` is in an anonymous namespace, so the SSE and the AVX2 copy of the
  avoidance unit no longer define a weak constructor of the same name with two layouts. `tools/recast/build`
  compiles the AVX2 unit without `-flto` and checks it with `nm` (llvm-nm or nm): no W or V symbol, and the only
  T symbol another object needs is `crowdSampleAdaptiveAvx2`. The check fails the build when a weak symbol comes
  back (verified with the namespace removed).
- `tools/recast/build`: the LTO codegen is one relocatable link (`clang++ -flto -r -nostdlib`), so `recast.o` and
  `DetourObstacleAvoidanceAvx2.o` are both ELF objects in `librecast.a` (`file` says ELF for each member); the
  probe tries `-fuse-ld=lld` first because the Debian clang 23.1.7 has no LLVMgold, and falls back to plain
  objects when neither linker can read bitcode.
- `tools/recast/build`: `recast.profdata` is probed with a tiny compile (`-fprofile-instr-use`); a damaged or
  newer profile makes the probe fail and the build runs without the profile (verified with `garbage` in
  recast.profdata: the build passed, both members ELF).
- `tools/box3d`: the spin is `b3SpinHint()` in `spin.h` (pause on x86, yield on ARM, nothing elsewhere), 200
  rounds, only while `b3World_Step` runs (`b3SchedulerStepping`), and a task the spin claimed gives its semaphore
  post back with `b3TryWaitSemaphore` (sem_trywait). At 1,000 boxes and 60 steps a second (300 paced steps, Debian
  laptop, user+sys of the process): base 1.745, 1.741, 1.745 s; new 1.741, 1.762, 1.780 s (+0.2%, +1.2%, +2.0%);
  the old spin without the fixes: 2.407, 2.386, 2.450 s (+38%). The fixes cost the spin part of its gain: boxes
  against base 0.9018 → 0.8591, 0.8680 → 0.8570, 0.8671 → 0.8661 ms (two won, one tied); against the previous
  head (0.8606, 0.8280, 0.8328) the new build is about 3% slower, because the stale posts of the old code kept
  the worker spinning. 3,000 rounds with the step gate rose 2-5% in CPU time and was not kept.

**The parallel shape of `dtCrowd::update` with 12 workers** (Debian laptop, 16 threads, 300 agents, temporary
monotonic timers in `parallel.h` and around the serial parts, not committed; medians over 5,347 updates, µs):

| Phase | wall | sum of work | last worker starts | wait at the end |
|---|---:|---:|---:|---:|
| valid (checkPathValidity) | 65.2 | 106.4 | 64.2 | 41.4 |
| neighbours + corners (one phase) | 125.3 | 1372.0 | 0.5 | 12.5 |
| velocity planning (avoid) | 126.7 | 1329.4 | 0.6 | 18.1 |
| move positions | 20.8 | 223.0 | 0.5 | 2.0 |

Serial parts per update: setup 1.5, move request + topology + grid 33.0, offmesh + steering 17.3, integrate +
collisions 28.5, offmesh animation 1.5. The first phase of an update pays the wake (last worker starts 64 µs
after the main thread), the later phases 0.5 µs: the workers were kept awake across the phases of one update
(`parallelSleep()` at the end of `nav_step`). The barrier tail (wait) is 12-21 µs per phase. Total work of the
four phases is 3,030 µs, 252 µs on 12 workers.

- **Join neighbours and corners into one parallel phase.** Both loops write only the agent they visit; kept,
  it removes one phase and one wake. Against base on the Debian laptop (load1 4-6): agents main p50 ms 0.2870 →
  0.2814, 0.3057 → 0.2863, 0.2999 → 0.2875 (all three); boxes unchanged (the crowd is not in the boxes case).
- **Keep the workers awake across an update (spin with pause, sleep after nav_step).** Kept in a short form: 200
  pause rounds between phases, workers sleep on the semaphore after that, the main thread sleeps on a semaphore
  and is woken once per phase (an earlier form with an unbounded spin and a spinning main thread won 14% on the
  desktop at load 0.3 but stalled 7-24 ms per frame at load 5-15, because 12 spinning threads on 6 physical cores
  with SMT steal the main thread's cycles and a preempted worker waits for a spinning slice). With 200 rounds the
  agents pairs are as above; the phase-0 wake and the barrier tails remain.
- **Block size.** Left at 4: 300 agents over 12 workers gives 75 blocks, and the measured tail wait (12-21 µs)
  is smaller than a block's work (about 18 µs per block of 4 in the two large phases).

**The caller side of the boxes** (1,000 boxes, temporary `bench_mark` timers in `tools/box3d/bridge.c` and
`src/physics`, desktop, loaded, µs per step): sync bodies 18.6, sync fixtures 34.4, pack rows bodies 14.2, pack
rows fixtures 15.8, finish 32.6, total 115.6 µs outside `b3World_Step` (the review measured 113 µs of 594). The
fixture loop does a `parent()` lookup per collider and `physicsFinish` does `SetPositionAndRotation`, whose
`setRotation` calls `parent()` for every body. A fast root test (`link(at+PARENT)`) and a `setRotation` fast path
in `src/core/transform.blood` were tried and reverted: boxes pairs against the same build were 0.9514 vs 0.9566,
0.9353 vs 0.9326, 0.8917 vs 0.9323 ms, inside the noise, and the file belongs to another lane.

**The browser, base against head** (Debian laptop, Intel Iris Xe, `bench/cases/web.mjs`, 5 s, three alternating
pairs, load1 2.7-3.9, p50 ms; the web builds made on the desktop and copied). Agents main 0.535 → 0.710, 0.720 →
0.710, 0.725 → 0.715; boxes script 1.515 → 1.515, 1.575 → 1.575, 1.525 → 1.575. Equal within noise: the wasm
pool (`tools/box3d/jobs.c`) already keeps its workers awake across a step until `parkWorkers`, so the merged
phase removes only a submit/finish pair there. The desktop card slot was held by other lanes for the whole
window (a `desk.sh` browser job waited 12 minutes and was cancelled), so the browser pairs ran on the Debian
laptop with `offload.sh --gpu`. No browser compiler lever was tried this round.

### Review 2: the pool and the spin go out, one translation unit

**Removed.**

- The pool of `parallel.h` (59ffedd) is reverted to the semaphores of origin/main, with the joined
  neighbours+corners phase and `parallelSleep()`. The review found the race: `job`, `workers` and `finished`
  change before `phase`; a worker that skips phase N can load phase N, pause, then read `workers` of phase N+1,
  run that job with seen = N, lose its count to `finished.store(0)` and run it again, so `finished` reaches the
  end early and the caller returns while a worker still uses its stack. The pairs showed no gain against the
  previous head either.
- The Box3D spin is rejected and removed (`spin.h`, `scheduler.patch`; `tools/box3d/build` is origin/main
  again). The guarded form (200 rounds, step gate, try-wait) gave −4.7%, −1.3%, −0.1% on boxes against base
  and up to +2% processor time at 1,000 boxes and 60 steps a second: too little for a patch of four Box3D files.

**One translation unit instead of link-time optimization.**

- `tools/recast/build` generates `.cache/<target>/recast.cpp` with `#include` of the private avoidance unit,
  every `{Recast,Detour,DetourCrowd,DetourTileCache}/Source/*.cpp` (DetourCrowd.cpp, RecastMeshDetail.cpp,
  DetourTileCache.cpp and DetourTileCacheBuilder.cpp from the private copy) and `bridge.cpp`, and compiles it
  once with the profile. No `-flto`, no lld, no relocatable link and no probes: the same inlining on every
  target (the wasm build compiles the same unit). `RecastMesh.cpp` stays its own object because it shares ten
  file-local helpers with `RecastContour.cpp`; `prev`/`next` of `RecastMeshDetail.cpp`, `computeTileHash` of
  `DetourTileCache.cpp` and `distancePtSeg`/`prev`/`next` of `DetourTileCacheBuilder.cpp` are renamed with sed
  in the private copy. The AVX2 avoidance unit stays its own object with its symbol check; `librecast.a` holds
  `recast.o`, `RecastMesh.o` and `DetourObstacleAvoidanceAvx2.o`, all ELF.
- `recast.profdata` is trained again with this form (instrumented build, profile runtime linked into
  `recast.o`, 6 s of the agents case, `llvm-profdata merge`; 831 functions, 146 KB). The probe and the
  checked-in profile stay.
- Single unit against the LTO form (Debian laptop, load1 4-9, agents main p50 ms, 14 alternating pairs): 8 of
  14 pairs faster, median −1.9%, minima 0.3501 (LTO) against 0.3544 (unit, +1.2%). The pair swings are ±20% at
  that load, so the two forms are equal within noise and the unit is not slower by more than 1%.

**The kept form on the desktop** (Ryzen 5900X, threads 0-5,12-17, load 8 to 12, `bench/cases/drive.py`, `agents`, `main` p50, `main` branch
against the four kept changes in one translation unit): 0.2733 → 0.2387, 0.2987 → 0.2693, 0.2782 → 0.2579,
0.3046 → 0.2663, 0.3022 → 0.2646, 0.3076 → 0.2736 and 0.2964 → 0.2711 ms. The new form wins seven of seven pairs, median −11%.
`bridge.cpp` belongs to the key of the build cache, because the unit includes it.

### Review 2, points 6 to 8: the worker-count tables, the barrier and the caller side

**Crowd worker table** (desktop, temporary `CLOCK_MONOTONIC` timers in `parallel.h` and the private
`DetourCrowd.cpp`, 300 agents, medians per update in µs, one 4 s run for each row, load1 7-10 pinned and 5-10
free):

Pinned to 0-5,12-17 (six physical cores, one L3):

| workers | main p50 ms | phase wall | work sum | work / 1 worker |
|---:|---:|---:|---:|---:|
| 1 | 0.8741 | 735.8 | 735.8 | 1.00 |
| 2 | 0.5650 | 428.8 | 818.0 | 1.11 |
| 3 | 0.4303 | 296.6 | 816.6 | 1.11 |
| 4 | 0.3714 | 240.7 | 847.9 | 1.15 |
| 6 | 0.2893 | 176.5 | 868.5 | 1.18 |
| 8 | 0.2604 | 143.1 | 876.3 | 1.19 |
| 12 | 0.2466 | 128.3 | 1014.9 | 1.38 |

Free (unpinned):

| workers | main p50 ms | phase wall | work sum | work / 1 worker |
|---:|---:|---:|---:|---:|
| 1 | 0.7693 | 657.3 | 657.3 | 1.00 |
| 2 | 0.4983 | 379.0 | 726.0 | 1.10 |
| 3 | 0.4099 | 289.5 | 796.6 | 1.21 |
| 4 | 0.3372 | 225.6 | 794.8 | 1.21 |
| 6 | 0.3054 | 175.0 | 857.1 | 1.30 |
| 8 | 0.2995 | 167.2 | 1006.5 | 1.53 |
| 12 | 0.2977 | 150.0 | 1156.8 | 1.76 |

Phases at 1 and 12 workers, pinned (µs per update):

| phase | 1 worker | 12 workers wall | 12 workers sum |
|---|---:|---:|---:|
| valid (`checkPathValidity`) | 13.7 | 10.0 | 37.7 |
| neighbours | 97.2 | 19.7 | 131.9 |
| corners | 257.4 | 38.4 | 337.1 |
| avoid | 329.4 | 48.3 | 442.8 |
| move positions | 38.1 | 11.9 | 65.4 |

Serial parts at 12 workers: setup 0.4, move request 1.8, topology 1.8, grid 4.9, offmesh 1.1, steering 3.1,
integrate 2.9, collisions 6.4, animation 0.3 µs (25.4 at 1 worker).

The work sum at 12 workers is 1.38 times the row of 1 worker when pinned and 1.76 free: at the threshold the
correction named (1.7) for shared cache lines, and the pinned row is well below it, so no `perf c2c` pass and no
padding was done; the time went into the serial parts and the barrier instead. Twelve workers pinned are the
best row (0.2466 ms, against 0.2604 at eight and 0.2893 at six); the Linux pool stays at min(CPUs, 12).

**Box3D worker table** (desktop, temporary timers in the scheduler's task execution, 1,000 boxes, one 500-step
run for each row, load1 5-10; `solver` is the `b3_taskSolver` stage: wall from the first solver task start to
the last end, sum of the task times, tasks the scheduler ran in a step):

| workers | pinned script p50 ms | pinned solver wall | pinned solver sum | free script p50 ms | free solver wall | free solver sum |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 1.2444 | — | — | 1.2566 | — | — |
| 2 | 0.9157 | 650.3 | 650.3 | 0.9206 | 645.2 | 645.2 |
| 4 | 0.6974 | 465.0 | 1385.8 | 0.7104 | 466.8 | 1385.2 |
| 6 | 0.6478 | 423.4 | 2020.3 | 0.6720 | 447.0 | 2124.3 |
| 8 | 0.6558 | 438.9 | 2720.9 | 0.9378 | 686.1 | 4129.2 |
| 12 | 0.6641 | 451.3 | 4125.4 | 0.9461 | 690.0 | 5477.0 |

Six workers are the best single row when pinned (0.6478 ms against 0.6558 at eight, 0.6641 at twelve) and the
solver stage wall is shortest at six (423.4 µs). The solver's task time sum grows with the worker count while
the wall stays at 423-451 µs: the extra workers spin inside the solver tasks without shortening the stage. With
one worker there is no scheduler, so no task row. The worker count stays at the default (up to 8, physical
cores): six workers won 2 of 3 pairs in two sets (0.6573 → 0.6393, 0.6724 → 0.6497, 0.6309 → 0.6525 and
0.6568 → 0.6590, 0.6437 → 0.6292, 0.6571 → 0.6505 ms, load1 6.1-6.9), 4 of 6, not three of three.

**The levers.**

- **Neighbours and corners in one parallel phase** (`tools/recast/crowd.patch`): both loops write only the agent
  they visit and read no state the other writes; one phase and one barrier less per update. Desktop pairs
  (agents main p50 ms, load1 5.5-6.5): 0.2812 → 0.2704, 0.2728 → 0.2687, 0.2697 → 0.2661, three of three won.
  `node test/navigation.mjs --native`: 300 agents at the same places after 120 frames, bit for bit. Kept.
- **Futex pool** (`parallel.h`): one futex word for the pool, one `FUTEX_WAKE` with `INT_MAX` for all workers
  and a futex wait on `finished` instead of eleven semaphore posts and eleven waits. The wake syscall still
  costs 7.4-8.1 µs per phase (the kernel wakes eleven threads), so the barrier did not get cheaper: agents pairs
  0.2552 → 0.2510, 0.2574 → 0.2799, 0.2552 → 0.2514 ms (load1 6.2-7.9, two won, one lost): rejected.
- **Futex and a 900-round pause spin in the workers** (12.7 µs, to cover the serial gaps between the phases of
  one update): agents pairs 0.3209 → 0.3994, 0.2971 → 0.3723, 0.2929 → 0.2790 ms (load1 12-16): rejected, the
  spinning threads steal cycles from the main thread under load, as the earlier unbounded spin did.
- **The caller side of the boxes** (`src/core/transform.blood`: root fast path in `setRotation` and
  `Transform.isRoot` for the scale test in `physicsSync`): boxes pairs 0.6464 → 0.6331, 0.6445 → 0.8081,
  0.6793 → 1.8208 ms (load1 12-16; the third new run hit a stall): rejected. The caller side of the boxes stays
  as it is (115 µs of sync, pack and finish in the earlier profile).

**Browser pairs on the desktop** (Chromium, `bench/cases/web.mjs`, 5 s, load1 6.4-8.4, main dist against the
joined-phase dist): agents (main p50 ms) 0.4500 → 0.4450, 0.4550 → 0.4500, 0.4400 → 0.4350, three of three won by
one 5 µs tick of the page clock; boxes (script p50 ms) 1.3900 → 1.1350, 1.3200 → 1.3450, 1.3500 → 1.3550, equal
within noise (the crowd change does not touch the boxes case).

**After the merge of `origin/main` `ecf9230` (PRD-032, new pin ThreeBlood `9acfb8e`).** Both main and the head
were rebuilt with the new pin (`tools/native/library`) and paired again on the desktop (agents main p50 ms,
load1 8.2-10.1 and 6.3-7.7): 0.3020 → 0.2734, 0.2761 → 0.2995, 0.3031 → 0.2780 and 0.2954 → 0.2796,
0.2936 → 0.2783, 0.2932 → 0.2835, five of six pairs won (set 2 three of three). `node test/workers.mjs --gpu`
(the same positions bit for bit with 1, 2, 4, 8 and 0 workers, kinds 4 and 9) passes, and
`node test/navigation.mjs --native` passes with the new pin.

**The caller side of the boxes** (after the review accepted it as the last part of the lane). Profile of one
step of the 1,000-box case on the desktop (temporary `clock_gettime` marks in `world.blood`, `solver.blood` and
`bridge.c`, 500 steps, mean µs per step; the instrumented build's script p50 0.608 ms): sync bodies 11.9, sync
fixtures 17.7, pack bodies 14.8, pack fixtures 13.1, reset check (`memcmp` of the shapes plus the body types) 3.3,
body diff loop 19.7, `b3World_Step` 484.0, contacts and body events 18.0, finish 26.5; the events read
(`physicsSendMessages`) 0.1. The Blood compiler emits every function of a file as its own object, so each
`std.web.load`, `checkedLink`, `active`, `alive`, `Transform.position` and `world().edit` closure in these loops
is a real call; that is where the time went.

Kept (boxes script p50 ms, desktop pairs, three of three won each):

- `669d48a`: `physicsSync` runs its two loops inside one `world().edit` and reads the slot fields for active,
  layer and the parent test; the scale test is a component compare; `physicsPackRows` writes the still, asleep,
  bullet, sensor and combine flags and the sleep speed without the helper calls; `physicsFinish` walks the
  bodies with the rows index and zeroes the constrained spin without a call. 0.6378 → 0.5964, 0.6235 → 0.5940,
  0.6169 → 0.5942 ms (load1 4.9-5.8).
- `099ada4`: `physicsFinish` writes a root transform directly (`writePosition`, the basis row, `setBasis`)
  instead of `SetPositionAndRotation`, and `physicsSync` hoists the translation page and reads position,
  rotation and local scale of a root with `addressOf`, `link` and the basis row. 0.6223 → 0.5968, 0.6259 →
  0.5926, 0.6222 → 0.6157 ms (load1 5.2-5.8).

Rejected (not three won pairs):

- `physicsAccelerate` written out in scalar arithmetic (load1 9.5-10.2): 0.6139 → 0.6393, 0.6390 → 0.5989,
  0.6200 → 0.6618 ms, one of three.
- `physicsSync` with `checkedLink`, `checked`, `alive`, `active`, position, rotation, local scale and
  `physicsMoment` written out inline (load1 9.6-11.2): 0.5753 → 0.5783, 0.5648 → 0.5658, 0.5725 → 0.5890 ms,
  none of three.

The bridge (`tools/box3d/bridge.c`) was measured and left as it is: the reset check is 3.3 µs (the `memcmp` of
all 1,000 shapes, 104 KB), the body diff loop 19.7 µs (`b3Body_SetTransform`, `SetLinearVelocity` and the
`previous` copy for every moved body), the contacts and body events 18.0 µs (the two Box3D velocity getters for
every moved body). Those calls are solver calls, and a skipped `memcmp` cannot be told from Blood without a
signature.

Browser boxes pairs on the desktop (Chromium, `bench/cases/web.mjs`, 5 s, load1 7.2-8.1, main dist against the
head dist with both commits): script p50 ms 1.3050 → 1.2950, 1.3150 → 1.3000, 1.3300 → 1.3000, three of three
won.

## Review round 2: the depth-less target, the unculled receiver and the scan costs (ua026o, 2026-12-31)

Two faults and a cost, each with a red picture case in test/lights first:

| Case | Fault | Red | Fix | Green |
|---|---|---:|---|---:|
| 111 render target without depth | `backdropLate` did not look at the target | 59.73% | `&& !f.rules.flat`: V_FLAT is the target or canvas without a depth buffer | 100.000% |
| 112 receiver moved by a position node | `receiverReach` trusted the sphere of a mesh without frustum culling | 98.334% | a non-skinned item without I_CULLED returns the full range | 100.000% |

Case 111 draws a background and one opaque 2.5 m box into a `RenderTarget(256, 256, { depthBuffer: false })` and shows the target's texture on a full-screen quad. r188 draws the background first and the box over it; the late background had the sky paint over the box. Case 112 is a ground 8 × 6 × 0.2 moved 30 m away by its material's `positionNode` with `frustumCulled = false`, and a 2.5 m caster at (0, 6, 6) that casts a shadow on it in the third of four cascades (camera far 60 m, splits 0.1, 0.3, 0.6, 1; sun at (0, 0.25, -1) with its shadow camera at the default near 0.5 and far 500, so r188's cascade camera reaches the caster and the ground): the hull ended at the floor's sphere around the origin and the third cascade was skipped.

InstancedMesh and BatchedMesh with frustum culling on use the node's own sphere in `meshWorldSphere` (`instanceSphere` and `batchSphereAt`), the sphere that r188 culls by: made at the first draw, or by computeBoundingSphere. An instance moved without computeBoundingSphere has r188's own limit, so nothing changed there.

The scans: `LightList.cascadeCasts` is set while the lights are collected for a visible directional light that casts shadows with a shadow node, and the hull is computed only for such a frame (lighting on, shadows on, no hooked or meshlet path). `Frame.hides` is set while the mesh path chooses its looks, next to `f.layered`; the backdrop item is left out, `retain` requires it, and `opaqueHides` reads the field, so a frame with a background no longer walks its items. The bone scale of a skinned shadow is read once per render call when a skinned mesh first asks for its shadow LOD, not on every palette write: the characters case writes 120 × 65 rows a frame, which cost 0.05 ms of its main thread in the first build of this round.

`ua026o-main` is ThreeBlood origin/main (521727c, the pin 9acfb8e with the two-thread host) plus the lane's seven commits; origin/ua026o stays at 63b1483. The engine branch merged main ecf9230.

Pairs on the RTX 2080, Vulkan, with the new two-thread host, base origin/main against ua026o-main `dde219e`, three alternating pairs each (load 5 to 10):

| Case | Frame p50 base → new | Main p50 base → new | GPU p50 base → new | FPS base → new |
|---|---|---|---|---|
| stress | 1.0878 → 0.8256 (−24.1%) | 0.8246 → 0.8125 (−1.5%) | 1.0502 → 0.7160 (−31.8%) | 909 → 1113 (+22.5%) |
| game | 0.3669 → 0.3275 (−10.7%) | 0.1808 → 0.1592 (−12.0%) | 0.3219 → 0.2807 (−12.8%) | 2686 → 2962 (+10.3%) |
| cubes | 0.3493 → 0.3472 (−0.6%) | 0.3386 → 0.3371 (−0.5%) | 0.1064 → 0.1027 (−3.5%) | 2705 → 2680 (−0.9%) |
| characters | 0.2911 → 0.2913 (+0.1%) | 0.2344 → 0.2172 (−7.4%) | 0.2561 → 0.2551 (−0.4%) | 2813 → 3172 (+12.8%) |

Cubes and characters main are not slower: cubes −0.5% with its GPU as the control (−3.5%); characters −7.4%, whose pairs are 0.2344 against 0.2427, a base run under another job (main 0.8361), and 0.2158 against 0.2142 ms. Stress main is not slower either after the bone scale stopped being read for every palette: the run before it had main 0.9008 → 0.9424 (+4.6%); the pairs with the lazy read are −1.5% (−2.7%, +3.6%, −1.5%), and the frame wins 0.26 ms.

Tests on Debian at `dde219e`: render EXIT 0, lights EXIT 0 (111 cases match r188, kinds 111 and 112 included, native too), shadow EXIT 0, skinned EXIT 0, stress EXIT 1 only on the 600-frame memory growth of v1.4.0. Engine pictures with the new host (10 s, 12 frames): game base against new 0 differing pixels, stress base against new 99.998% within 8 (58 px, max 43), game new against the old-host lane build 0 differing, stress new against the old-host lane build 100.000%, stress new against the r188 golden 89.945% within 8 and 99.326% within 32 (the same as before).

## Review fixes on the main line (ua026p review 1, 2026-12-31, late)

ThreeBlood branch `ua026p-main` from `origin/main` (521727c) with the two ring commits cherry-picked
(`ebaa2e7` ring, `c497db4` one submit per frame, 4 MiB slots, destroyed old slots, `staging` test); branch
`ua026p` stays as it was. Engine branch `prd-026p-twice-as-fast` merged `origin/main` (ecf9230, pin ThreeBlood
9acfb8e, two-thread Blood host); `.tools/threeblood` is the `ua026p-main` worktree.

Browser pairs on the merged engine (base = ThreeBlood 521727c host, new = the ring; `main` p50 ms):

| Run (load) | Case | Base runs | Ring runs | Median | Pairs won |
|---|---|---|---|---|---:|
| load 8.8–11.6 | cubes | 0.785 / 1.380 / 1.420 | 0.870 / 0.790 / 0.795 | 1.380 → 0.795 | 2 of 3 |
| | characters | 1.510 / 1.590 / 0.545 | 0.460 / 0.495 / 0.435 | 1.510 → 0.460 | 3 of 3 |
| | stress | 1.645 / 1.555 / 1.555 | 1.555 / 1.560 / 1.550 | 1.555 → 1.555 | 0 of 3 |
| load 9.4–16.5 | cubes | 0.710 / 0.810 / 0.835 | 0.805 / 0.735 / 0.675 | 0.810 → 0.735 | 2 of 3 |
| | characters | 0.855 / 0.555 / 0.555 | 0.555 / 0.580 / 0.435 | 0.555 → 0.555 | 2 of 3 |
| | stress | 1.700 / 1.600 / 3.505 | 1.670 / 1.680 / 1.625 | 1.700 → 1.670 | 2 of 3 |

The desktop was at load 9–16 for both runs (other lanes), so the A runs were hit by spikes (cubes 1.38/1.42 with
1972 and 2571 frames, stress 3.505 with 1398 frames). The clean pairs agree with the quiet run above: characters
0.555 → 0.435–0.445 ms (−20%), cubes small and mixed, stress equal within noise. `test/gpu.mjs` passes with the
`staging` phase in the harness (24 cargo tests ok, native pictures match Chromium, staging ok).

## The browser staging ring is rejected (ua026p review 2, 2026-12-31)

The coordinator measured `web2-base` (ThreeBlood origin/main 521727c, plain `writeBuffer`) against `web2-new`
(`ua026p-main` with the ring, `c497db4`), eight pairs in turn, desktop load 5 to 13, median p50 ms:

| Case | main | pairs won | frame |
|---|---|---:|---|
| cubes | 0.7525 → 0.7575 | 5 of 8 | 0.81 → 0.895 |
| characters | 0.5475 → 0.530 | 6 of 8 | 0.675 → 0.6775 |
| stress | 1.8425 → 1.7375 | 6 of 8 | 1.975 → 1.9075 |

Cubes has no gain and a slower frame, so the ring is rejected: `ua026p-main` is reset to ThreeBlood
origin/main (`521727c`), `origin/ua026p` stays as the record (`fc33848`), and the web host keeps plain
`writeBuffer`. What the ring taught stays above: large writes of the browser host are `writeBuffer`-bound,
and the submit counts and the staging test showed how the host orders writes and copies.

## Particles in the two-thread host: the draw path is wgpu-native finish and submit (ua026p review 2, 2026-12-31)

Temporary timers in `host/blood` of ThreeBlood origin/main, median µs per frame, `evidence/ua026p-submit.md`:

| Case | main | draw | decode+record | queueWriteBuffer | commandEncoderFinish | scope | queueSubmit | timer | gpuTimes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| empty | 50.9 | 49.3 | 2.4 | 0 | 18.4 | 0.2 | 26.1 | 1.1 | 1.3 |
| particles | 77.6 | 75.9 | 10.2 | 1 × 20 B, 5.2 | 34.3 | 0.2 | 30.5 | 1.1 | 4.8 |
| cubes | 307.7 | 122.0 | 64.9 | 1 × 640 KB, 60.6 | 22.7 | 0.2 | 31.5 | 1.1 | 1.5 |

The write is inside the command loop, so decode includes it. Particles: a + b + c + d + f = 50.6–55.8 µs > 42 µs,
so by the stop rule a submit thread cannot reach the 0.042 ms limit (even with `queueSubmit` at zero the draw
thread keeps 45.8 µs without `gpuTimes`). Nothing is left to remove in a to d and f: the stream is 22 commands
with one compute and one render pass, four distinct bind groups per pass none set twice, one write of 20 bytes
(the two changed words `frame.w` and `gravity.w` around three unchanged zero rows; the value is `deltaTime`), a
0.2 µs scope, and a timer whose `copyBufferToBuffer` cannot be dropped (wgpu refuses `MAP_READ` with
`QUERY_RESOLVE`: `Buffer with '' label is invalid` in `wgpuBufferUnmap`). `commandEncoderFinish` and
`queueSubmit` are wgpu-native's own work and grow with commands and passes (empty 18.4 + 26.1 with 32 commands,
particles 34.3 + 30.5 with 58, cubes 22.7 + 31.5 with 52). Not reachable from this host's draw path.

## transforms1: the wrap does not reproduce, and the next two levers (ua026q, 2026-12-31)

The 9% of ua026p was measured on the server library (`tools/native/library` app.so through
`bench/cases/drive.py`), not on the drawn player, but it does not reproduce on c4008e9. Five alternating
pairs at load 1.7–2.2, `main` 0.0967 ms against `origin/main` with only the src of 70ddbb8 reverted
(`nowrap`) 0.0957: nowrap won 3 of 5, −1.1%. `perf stat -e instructions:u` over 2000 counted steps: main
3,208.53 M instructions, nowrap 3,348.96 M (+4.4%), so the wrap removes instructions and not time: its
`and $0x3fffffffc0` is one cycle more on the address chain of the row load. Later commits against main,
five alternating pairs each: 75afa3b (physics) 0.0989 → 0.0981 (−0.8%, 2 of 5, neutral); ThreeBlood
9acfb8e instead of v1.5.1 (`pin9`) 0.0972 → 0.0963 (−1.0%, won 5 of 5): v1.5.0/1 costs about 1% on
transforms1, with the same engine source and only renderer and lights changed (code layout).

Profile (`perf record -e cycles:u -c 200000` on a `--symbols` build, 100 warm + 500 counted frames, 1087
samples): 99.5% in `Bench.Step` (all inlined), setter loop 60.3% and reader loop 36.5%. Top innermost
sites: `translation.blood:36` generation load 26.6%, bench line `i % depth` 10.6%, bounds 8.6%, TLS
`spareWord` 5–6%, role check 4.6%, `componentData` 3.0%. PMU: 1.67 M instructions and 0.455 M cycles for
10,000 transforms (167 instructions and 45.5 cycles per transform; IPC 3.68), 2.3 L1 load misses per
transform (rows of 64 B, 10,000 rows = 640 KB > 512 KB L2), 3,598 branch misses in 170 M branches.

Trials, all `tools/native/library` app.so with `bench/cases/drive.py`, alternating pairs:

| Trial | Change | Numbers | Verdict |
|---|---|---|---|
| nozero | drop `id==0 \|\|` from `checkedLink` | instructions 3,068.49 M (−4.4%), pairs 0.1037 → 0.1016 median (−2.0%, 1 of 5, load 4.4–9.3) | redundant test: `idx(0)=0` and word 0 of the page is the capacity, so the generation check traps for id 0; not kept alone |
| nowrap | src of 70ddbb8 reverted | instructions +4.4%, pairs −1.1% (3 of 5); `perf stat` cycles −1.6 to −4.6% in 3 of 3 | not kept alone |
| v2 | nozero + nowrap | pair 6: 0.1023 → 0.0981 (−4.1%, 5 of 5, load 6.0–8.0); pair 8: 0.1016 → 0.1000 (−1.5%, 5 of 5, load 6.4–7.0); instructions 3,188.94 M (−0.6%) | kept |
| v3 | v2 + `@overflow(wrap)` on `writePosition`, `resolvePosition`, `Transform.position`, `Transform.localPosition` | 0.1014 → 0.0997 (−1.7%, 4 of 5, load 6.4–7.0) | rejected: no better than v2; ua026p had also seen `Bench.Step` grow 557 → 816 instructions with the public accessors wrapped |

The limit 0.0893 ms is not reached. The kept pair reads 0.098–0.100 ms at load 6–7 and main at quiet load
was 0.0967. What stays is the L2/L3 miss latency of the 640 KB of transform rows: any second pass over
rows in slot order thrashes the L2 sets (8 lines of 64 B per set, 9.8 rows a set), and no instruction
lever removes it. AC-3 stays open.

## The game's frame gap: what Unity and the Blood host ask of Vulkan (ua026q, 2026-12-31)

A small Vulkan layer (`dist-ua026q/vklayer`, intercepts `vkCreateSwapchainKHR`, `vkGetSwapchainImagesKHR`,
`vkAcquireNextImageKHR`, `vkQueueSubmit`, `vkQueuePresentKHR`, `vkCmdPipelineBarrier` and prints them; the
run is a measurement, not a speed number) on both game players, main c4008e9, 1920×1080 on the same
gamescope XWayland display:

| | Unity game (`Speed.x86_64 -case game`) | Blood game (`threeblood-host`, v1.5.1 host) |
|---|---|---|
| present mode | 0, `IMMEDIATE` | 0, `IMMEDIATE` |
| min images | 3 | 3 |
| format, colour space | 50 (`B8G8R8A8_SRGB`), 0 | 50 (`B8G8R8A8_SRGB`), 0 |
| usage | 0x93: TRANSFER_SRC, TRANSFER_DST, COLOR_ATTACHMENT, INPUT_ATTACHMENT | 0x13: TRANSFER_SRC, TRANSFER_DST, COLOR_ATTACHMENT |
| composite alpha, transform, sharing, clipped | OPAQUE, IDENTITY, EXCLUSIVE, 1 | OPAQUE, IDENTITY, EXCLUSIVE, 1 |
| per frame | 1 acquire, 2 `vkQueueSubmit` (first: 2 command buffers, no semaphores, fence; second: 1 command buffer, waits the acquire semaphore, signals the present one), present waits 1 semaphore, 16–18 image barriers of which 1 touches `PRESENT_SRC` | 1 `vkQueueSubmit` with 1 command buffer waiting the acquire semaphore and signaling the present semaphore (from `host/blood/commands.blood`) |

So the present mode, image format, image count, composite alpha and transform are equal; WebGPU cannot
request `INPUT_ATTACHMENT`. The layer made the Unity run, then wgpu-native's `wgpuSurfaceConfigure` failed
with `Parent device is lost` right after creating the swapchain under it, so the per-frame lines of the
Blood host are from its source, not from the layer. Baseline measured the same hour (two-thread host, load
~6): frame p50 0.3148, cpu 0.1513, GPU 0.2713, gap 0.0433 ms; Unity on the same display frame p50
0.5553, GPU 0.5348, gap 0.0205 ms. The gap therefore is not the present mode or the swapchain config.
What stays untested is the layout change to present as its own cost, rendering to an own target with a
copy, a resolve to an own target and the two-submit shape of Unity; the shadow passes (56 µs in the pass
table, 23 µs in the newer run) and the resolve were not re-measured. AC-7 stays open.

## Browser cubes: the run-to-run spread and the CPU profile of the page (ua026q, 2026-12-31)

`dist-ua026q/speed_web_spread.mjs` (the harness of `bench/cases/web.mjs` plus the first and last 2 s of
the measured window and a CDP CPU profile of the page during it), Chromium 1280×720, desktop, the web
dist of main (`dist-speed/blood/web/dist`, no staging ring), 5 s window:

| Run | main p50 | first 2 s | last 2 s | frame p50 first → last 2 s |
|---|---:|---:|---:|---:|
| 1 | 0.6550 | 0.6550 | 0.6550 | 0.75 → 0.97 |
| 2 | 0.6750 | 0.6750 | 0.6600 | 0.68 → 1.03 |

Warm-up and tier-up are not the spread: after the 3 s warm-up, the first and last 2 s agree and 0.5 s
buckets stay in 0.645–0.700 ms. The 15% between official runs (0.625 to 0.72) is the level of the desktop
between runs (load and CPU clocks), not drift inside one. Inside a run the frame period grows from
0.68–0.75 to 0.97–1.03 ms while the work of the callback stays the same, so the later frames wait for the
page's GPU work to drain. CPU profile of the page during 2 s in the measured window (CDP, 100 µs, 12,752
samples): `writeBuffer` 21.2%, wasm functions 48.5% (`5003` 18.9%, `1232` 15.7%, `4151` 6.5%, `1234`
3.8%, `3820` 1.9%, `1463` 1.7%), `getCurrentTexture` 15.6%, (program) 6.6%, idle 0.9%, `submit` 0.7%,
`beginRenderPass` 0.5%. The largest item is still `writeBuffer` for the 640 KB of instance matrices; the
mapped staging ring for it was rejected (ua026p review 2) and is not repeated. In these runs main p50
0.655–0.675 ms is above the 0.626 ms limit; AC-6 stays open.

## The game: a second submit for the shadows does not win (ua026q review 1, 2026-12-31)

wgpu does give the acquire wait only to the submit that uses the surface texture: wgpu-core 30.0.2
`src/present.rs` (`acquire_texture`, `acquired_texture`) and `src/device/queue.rs` collect the
`surface_textures` of each submission, and wgpu-hal 30.0.2 `src/vulkan/mod.rs` (`submit`, lines 1373 and
1408–1410; same in 31.0.1) pushes the acquire wait semaphore only when `surface_textures` is not empty.
The trial therefore split the frame in the host (`host/blood/commands.blood`, patch
`dist-ua026q/tb-2sub.patch`, reverted): a `canvasUsed` word in `Exec`, `beforeCanvas` called from
`Exec.beginRender` when a colour or resolve attachment is one of the canvas views, which submits the
encoder's finished passes and starts a new encoder, and a reset in `Exec.run`.

Five alternating pairs of the game (two-thread host, 1920×1080, `STRESS_MODE=measure STRESS_SETTLE=3
STRESS_PROFILE=5 STRESS_UNCAPPED=1`, load 13.4–14.8):

| Pair | frame base → 2-submit | GPU base → 2-submit | gap base → 2-submit | fewest frames |
|---|---:|---:|---:|---:|
| 2 | 0.3188 → 0.3249 | 0.2741 → 0.2830 | 0.0444 → 0.0404 | 14786 |
| 3 | 0.3220 → 0.3289 | 0.2762 → 0.2867 | 0.0459 → 0.0409 | 14177 |
| 4 | 0.3222 → 0.3328 | 0.2783 → 0.2903 | 0.0439 → 0.0402 | 13888 |
| 5 | 0.3268 → 0.3341 | 0.2826 → 0.2928 | 0.0439 → 0.0404 | 14387 |

The first pair (load 9.3–13.2) was disturbed by the desktop (751 and 836 frames) and is worse too
(3.3735 → 3.8547). Three earlier pairs at load ~6 had the same shape: frame 0.3166/0.3190/0.3216 →
0.3258/0.3287/0.3285, GPU 0.2734/0.2758/0.2785 → 0.2846/0.2867/0.2871, gap 0.0432/0.0434/0.0433 →
0.0405/0.0404/0.0407. The split does what it should to the gap (about −3 µs) but the extra submit and
relay semaphore cost the GPU about 10 µs, so the frame is 6–10 µs slower in every pair. Rejected; it
never came near the 0.280 ms the round needs. The fallback (colour pass into an own resolve texture, copy
into the canvas in a second submit) was not tried because the two-submit shape does not win; stress,
cubes, characters, the one-pass empty scene and the timer span over two submits were not reached.

## Cubes: instance matrices as three vec4 rows (ua026q review 1, 2026-12-31)

ThreeBlood branch `ua026q` (merged with v1.5.2, commit 07879f2): an affine instance matrix has the last
row 0 0 0 1, so InstancedMesh and BatchedMesh upload three vec4 rows (48 bytes) and the vertex shader
rebuilds the mat4; the public arrays keep 16 floats. The mesh keeps a rows buffer beside the float array
(PART word 29: bit 0 array current, bit 1 projective) and syncs it when a setter or a reader needs the
other layout. `Object3D.writeMatrices` returns the rows directly, and the engine's `writeRoots` stores
three rows at once (`std.web.store<[f32;12]>`). A projective matrix (last row not 0 0 0 1) keeps the old
64-byte column layout behind shader key bit `V_PROJECTIVE` (bit 53): 4 vertex attributes, `instance3` in
WGSL, 16-float upload; `writeMatrices` returns 0 for such a mesh. Tests: `bench/instances` sets one
instance matrix with m30 = 8 and `test/instances.mjs` still matches r188 (within 1, upload 640000 B for
10,000 instances, proving the old path; the other 1024/10000 cases upload 480000 B), and the batched
picture sets one instance with m30 = 2 and matches r188 in the browser and natively.

Browser cubes (`speed_web_spread.mjs`, Chromium 1280×720, RTX 2080, alternating pairs pinned to the
other L3 list 6-11,18-23, 5 s, loads 6.8–8.4):

| Pair | main p50 base → rows | frame p50 base → rows | load |
|---|---:|---:|---:|
| 1 | 0.6750 → 0.6300 | 0.7350 → 0.6950 | 8.4→7.8 |
| 2 | 0.7400 → 0.6400 | 0.8100 → 0.7050 | 7.9→7.8 |
| 3 | 0.7950 → 0.7200 | 0.8500 → 0.7800 | 7.3→8.2 |
| 4 | 0.7900 → 0.7050 | 0.8450 → 0.7600 | 7.9→7.6 |
| 5 | 0.7900 → 0.7550 | 0.8450 → 0.8200 | 6.9→6.8 |

Median main p50 0.7900 → 0.7050 (−10.8%), rows won 5 of 5; script p50 median 0.2750 → 0.2750; values
identical `[10000, 10000]`. The load inflates both sides (quiet baseline was 0.655–0.675), so the
absolute 0.626 ms limit is not judged here; the pair delta is the lever.

Native cubes player pairs (load 5.6–7.5): cpu p50 base 0.3117/0.3096/0.3184/0.3212/0.3180 → rows
0.2989/0.2992/0.3213/0.3197/0.2985, median 0.3180 → 0.2989 (−6.0%, won 4 of 5); frame p50 median 0.3271
→ 0.3095; GPU p50 unchanged 0.102–0.104; values identical.

## transforms1: the translation rows are reserved on Linux (ua026q review 1, 2026-12-31)

On Linux and Android the whole index range of the translation page is reserved once with `mmap`
(`PROT_READ | PROT_WRITE`, `MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE`, 2^32 rows of 64 bytes =
256 GiB of address space, no resident pages until written): `tools/platform/platform.blood` gains
`reserve(bytes)`, `tools/platform/bridge.c` implements `platform_reserve` (0 on Wasm, Windows, macOS).
`src/core/translation.blood` reads the pages as zero until an object is placed on a row, so the
generation check traps by itself (`inPage` is `base != 0` on Linux) and the index is already masked to
32 bits by `idx(id) = id & 0xffffffff`. The basis rows live in their own grown page whose pointer is
word 1 of the reserved page; Wasm, Windows and macOS keep the grown page and its capacity test.
`src/core/component.blood`'s `checked` uses `inPage` too. Committed as `ae0c67c` (merged with main in
`cfb5846`).

Alternating pairs of `tools/native/library` app.so through `bench/cases/drive.py`, case 1 (transforms1),
load 5.7–6.5: base 0.1052/0.1050/0.1059/0.1062/0.1086 → mmap 0.0996/0.0963/0.0907/0.0980/0.0975; median
0.1059 → 0.0975 (−7.9%, won 5 of 5; main p50 0.1133 → 0.1047, −7.6%); values identical
`[10000, 1, 1, 1, 1, 1]`. Three earlier pairs at load ~6–8 gave 0.1090/0.1033/0.1020 →
0.0954/0.0931/0.0934, median 0.1033 → 0.0934 (−9.6%, won 3 of 3). transforms8 (case 2): median
0.1526 → 0.1476 (−3.3%, won 4 of 5, one pair +0.2%). updates (case 3): script p50 stays 0.0004–0.0005; main
p50 over two 5-pair sets 0.0543 → 0.0528 (−2.8%, all 5 pairs lower) and 0.0576 → 0.0620 (4 of 5 lower,
median moved by one noisy pair at load 13–16). The trap test `test/objects/trap.mjs` builds
`test/objects/trap` with `tools/native/library` and checks a dead object, id 0 and a made-up index
(`0xffffffff`): all three trap with code 18 (`use_after_free`); with the Linux branch changed to Windows
and no reservation it segfaults instead (red). The trap app with 10 objects reads VmRSS 14220 kB on the
baseline and 14428 kB on the reservation (+208 kB, under the 1 MB limit). The best median is 0.0934 ms,
still above the 0.0893 ms limit: AC-3 stays open.
## The crowd outside `dtCrowd::update`, and the wake tree (ua026r, 2026-12-31)

Base `c4008e9` (main), 300 agents (`bench/cases/drive.py`, case 9), 5 s, pinned `0-5,12-17` on the desktop
at load1 13.6-14.3, `main` p50 301.3 µs. Temporary `CLOCK_MONOTONIC` timers in a copy of the tree (not
committed); `perf record -F 1999` on the stripped `app.so` gave only raw addresses. µs per frame, p50 of
each part:

| Part | µs |
|---|---:|
| Python loop and ctypes call | 3.8 |
| `bench_step` (agents' destinations) | 4.4 |
| frame entry pre and flush | 0.36 |
| `navFrame` early checks and carve | 0.15 |
| prepare agents (rows, active flags) | 9.9 |
| `nav_step` before `dtCrowd::update` | 1.9 |
| `dtCrowd::update` phase walls | 147.3 |
| `dtCrowd::update` serial parts | 22.1 |
| `nav_step` after `dtCrowd::update` | 0.8 |
| sync agents and transforms | 72.8 |
| player loop after the script | 23.0 |
| render | 9.2 |
| player loop end | 0.15 |
| **sum** | **295.8 (98.2% of main p50)** |

The four phase walls are posts 36.8 + main body 85.2 + waits 24.8 = 146.8 µs (146.8 against 147.3 of wall:
the p50 of a sum is not the sum of p50s). `dtCrowd::update` 171.7 µs = 147.3 + 22.1 + 2.3 quantile
residual. So the ~95 µs "outside" in the 0.2466 ms official row is not a barrier cost hidden somewhere: at
that row the phases are 128.3 and serial 25.4, and the rest is the main-thread work in this table outside
`dtCrowd::update`: agent sync and transforms, prepare, the player loop after the script (23.0 + 9.2), and the
driver. `main` p50 with no agents (case 0, same driver) is 4.81 µs. Posting and waiting are inside the phase
wall; at load 10 they scale with the rest.

**Kept: the agent rows and transforms outside `dtCrowd::update`** (`src/ai/agents.blood`, `src/ai/nav.blood`).
The prepare loop gathers the 300 component ids and their `isActiveAndEnabled` bits in one `world().edit`
instead of three accesses for each agent, hoists `navRevision` and the surface lookup out of the loop, and
loads each `AgentRow` once. The sync loop loads the row once, writes a root transform by its translation
row (`writePosition` and `setBasis`, as the physics finish does) instead of `setPosition`/`position`/
`setRotation`/`rotation` (each recomputes the link, and `setRotation` also walks `parent()` with a
`world().edit`), and keeps the upright `up.y` check in four products instead of the two quaternion products
when the quaternion is near unit length (cases within 1e-4 of the threshold take the exact products).
Profiled result of one sample: sync loop 72.8 µs p50 to 55.4 µs p50 at a lower load; `src/ai/agents.blood`
`prepare` loop 9.9 to 6.6 µs at that load.

**Kept: the grid beside `checkPathValidity`** (`tools/recast/parallel.h`, `tools/recast/crowd.patch`).
`parallel.h` splits into `parallelBegin`/`parallelEnd` on Linux, web threads and single-thread wasm.
`dtCrowd::update` starts the validity loop on the workers, builds the proximity grid on the main thread, and
joins. Independence, from the code: the grid loop reads only `ag->npos` and `ag->params.radius`; the validity
loop reads and writes `corridor`, `boundary`, `targetReplanTime`, `targetState`, `targetRef`, `targetPos` and
`state`, none of which the grid touches. Its one write to `npos` (an invalid first poly, `DetourCrowd.cpp`
`checkPathValidity`) is kept in `corrections[]` and applied after the join; if any correction was made the
grid is rebuilt after the join, which is the old result. `updateMoveRequest` and
`updateTopologyOptimization` do not read or write `npos` or `radius`, so moving the grid before them does not
change their inputs. Web without atomics runs validity then the grid, the same values; the 300-agent web and
Linux places match bit for bit after 120 frames.

**Rejected: the wake tree** (`parallel.h`). The main thread woke one or two roots, each worker woke its
children before taking work, an atomic counter let the last worker post `done` once and the main thread
waited once. Two shapes:
- binary tree (main woke workers 1, 2; each woke up to 2 children): 3 pairs, 2 of 3, pairs at load 12.8-18.4
  were +47.3%, -5.6%, -2.7% (the load moved during the first pair); earlier K=1 and K=3 runs won 1 of 3 each.
- depth-2 tree (main woke workers 1 and 2; worker 1 woke 3-7, worker 2 woke 8-11): against flat, 5 pairs at
  load 6.8-9.5: +3.5%, +4.4%, +2.3%, +9.5%, +3.3%, won 0 of 5; with the grid beside it, 4 pairs at load
  8.3-12.4: +12.0%, -7.1%, +3.4%, -0.6%, won 2 of 4, median +3.4%.
Temporary timers in the tree build explain it: posts fell from 15.5 to 1.5 µs p50 and the main body grew
from 52.9 to 72.0 µs because the main thread starts its share earlier, but the last worker woke 15 µs later
(105.0 against 89.6 µs mean). In the flat pool the main thread's posts overlap the early workers' work; a
tree moves the posts to workers that themselves have to be scheduled first. No spin was added.
The same tree in the browser pool (`tools/box3d/jobs.c`: workers publish their children through a short
publish lock, `pending` counts unfinished jobs, one join) passed `node test/workers.mjs --gpu` and
`node test/physics.mjs --gpu` across worker counts 1, 2, 4, 8 and 0, bit for bit, but was dropped with the
native tree: its publish lock and two atomics run in every Box3D job in the shared pool. `jobs.c` and the
web `submit`/`finish` path stay as they were.

**Rejected: fewer phases** (`crowd.patch`). Avoiding with steering cannot share a phase: `avoid` reads
`nei->dvel` (`m_obstacleQuery->addCircle(nei->npos, nei->params.radius, nei->vel, nei->dvel)`) and steering
writes every agent's `dvel`, so one block would read another block's stale value. Moving `movePosition` into
the next step's validity phase removes the update's final position from what `bridge.cpp` and
`runAgentSync` read at the end of the same `dtCrowd::update` (the render and the next frame's start would
land one step behind). Not committed.

**Pairs** (desktop, `bench/cases/drive.py`, `main` p50, 5 s):

| Base vs final | Load1 | Pairs won | Result |
|---|---:|---:|---|
| agents | 6.8-11.0 | 3 of 4 | 0.2719→0.2975 (+9.4%), 0.2725→0.2587 (-5.0%), 0.2791→0.2588 (-7.3%), 0.2721→0.2556 (-6.0%), median -5.0% |
| agents | 9.0-10.6 | 2 of 3 | 0.2798→0.3048 (+8.9%), 0.2743→0.2604 (-5.0%), 0.2812→0.2597 (-7.7%) |
| agents | 13.8-16.0 | 3 of 3 | 0.3070→0.2950 (-3.9%), 0.3293→0.3246 (-1.4%), 0.2980→0.2777 (-6.8%) |
| browser agents (`web.mjs`, 4 s) | 5.9-6.3 | 3 of 3 | 0.4550→0.4450, 0.4900→0.4450, 0.4600→0.4450 (-2.2%, -9.2%, -3.3%) |

`characters` (case 7) against base: 0.1678→0.1693 (+0.9%), 0.1677→0.1699 (+1.3%),
0.1846→0.1696 (-8.1%), median +0.9%, within 2%. `boxes` (case 4, ``script`` p50) runs 6 pairs:
+13.9%, -9.2%, +4.6%, +1.4%, +2.8%, -1.5% (median +2.1%, Box3D code untouched; the spread is load noise).
Tests: `node test/navigation.mjs --native` (300 agents at the same places after 120 frames, bit for bit),
`node test/workers.mjs --gpu`, `node test/physics.mjs --gpu`, `node test/naming.mjs` passed.

## Review round 2: probe rows, instance copies and a 16 GB object page (ua026q review 2, 2026-12-31)

Three edge cases from the review of the kept changes.

**Probe grid rows** (ThreeBlood `c71a296`, `src/helpers/probe_grid.blood`). `resizeProbeGridInstances` replaced
the float matrix array and the count but kept the rows buffer in word 29; the next upload packed the larger
count past its end. It now drops the rows and clears word 29. `test/probes/main.blood` exports `helper_grow`:
a 1-probe helper grows to 8192 probes (32×16×16), packs a canary after the helper and calls `writeMatrices`.
Red before the fix: `RuntimeError: memory access out of bounds`; green after it: `helper_grow` returns 1 and the
probe values still match r188 (23,120 values; capture, voxel and ranged browser/native pictures 1, max delta 0).
Audit of the INSTANCED count: only `openInstances`, `copyInstances` and this resize write `at+8` (count).
`setMatrixAt`, `setInstanceMatrix`, the JSON loader and `writeMatrices` write the matrix array without changing
the count and keep the rows sized for it.

**Copy between the 48-byte affine and 64-byte projective layouts** (ThreeBlood `c71a296`). `copyInstances` now
releases the GPU buffers when the PROJECTIVE bit differs as well as when the count differs. New browser test
`test/instances-copy.mjs`: a drawn affine InstancedMesh takes a projective source of the same count, draws like
the direct projective mesh, then takes an affine source and returns to the first affine picture; a projective
BatchedMesh drawn after `setInstanceCount(6)` and `setInstanceCount(2)` matches the direct projective batch.
Red before the fix: `WebGPU validation error ... Write range (bufferOffset: 0, size: 256) does not fit in
[Buffer "#25"] size (192)` at the first copy; green: exit 0, no validation error, pictures equal. A BatchedMesh
now recomputes `BW_PROJECTIVE` after its matrix array is copied or loaded (`setInstanceCount` and the JSON
object loader), and `setInstanceCount` still releases `BW_GPU` unconditionally. Note a projective cube picture
is byte-identical to an affine one in r188 too: `InstanceNode`'s `transformInstance` multiplies
`instanceMatrixNode.mul(positionLocal).xyz` and discards w, so the test checks equality with the direct mesh and
no validation error, not a picture change.

**28-bit object index and 16 GB page** (engine `cde45b3`, merged `beb9fa0`). `idx(id)=id & 0x0fffffff`,
`TRANSLATION_ROWS=1<<28` (16 GiB with 64-byte rows), `allocate` asserts `i<=0x0fffffff`; the generation check
still compares the full id. The only other low-32-bit user is `SceneHandle.ToString` in `src/core/scene.blood`,
a scene raw handle formatted as `lo:hi`, not an entity index; it needs no change. `test/objects/trap.mjs` now
checks four traps (dead, id 0, index 0xffffffff and index 0x0fffffff), all code 18 `use_after_free`, and is
imported by `test/objects.mjs` on Linux so it runs with the objects suite. On a failed reservation the engine
prints `cannot reserve 16 GB of address space for objects` and exits 1; verified under `ulimit -v 4194304`
(exit 1, that line on stderr) instead of a bare assert. `transforms1` on the merged engine (`tools/native/library`,
case 1, 3 alternating pairs, load 14.6–15.5): mmap arm 0.1005/0.0990/0.0973 ms, 28-bit arm
0.0985/0.0974/0.1029 ms; medians 0.0990 → 0.0985 ms (−0.5%, won 2 of 3; pair 3 +5.8% at load 14.8–14.9), main p50
0.1067 → 0.1063 ms, values `[10000, 1, 1, 1, 1, 1]` identical. An earlier 3-pair run before the crowd merge gave
median 0.0975 → 0.0983 ms (+0.8%, load 12.4–14.9); both are within the 1% requirement. The best transforms1
median stays 0.0934 ms, above the 0.0893 limit: AC-3 stays open.

## The caller of a parallel loop waited for workers that never started (2026-12-31)

`parallelEnd` in `tools/recast/parallel.h` waited for one `done` of each of the 11 workers in each phase, also of a
worker that had not been scheduled yet and had no block left. On a PC with other programs, every phase of the crowd
waited for the slowest wake-up. Two rounds in the afternoon showed it: `agents` runs 35% and 45% apart, while Godot stayed
within 5%.

**Kept: take back the start.** After the last block is taken, the caller tries to take the start signal of each worker
back (`Signal.take`, `sem_trywait` on Linux). When that works, the worker still sleeps and there is nothing to wait for.
Each block still runs one time, so the results stay the same.

Alternating pairs, `bench/cases/drive.py`, cores 0-5 and 12-17, main thread in ms, base a1a97ea:

| Case | Load | p50 | p95 | Won |
|---|---|---|---|---|
| `agents` | 6.1-10.5 | 0.669 → 0.264 | 1.987 → 0.384 | 8 of 8 |
| `characters` (without a window) | 7.7-9.3 | 0.183 → 0.155 | 0.842 → 0.208 | 5 of 5 |
| `particles` (without a window) | 8.3-12.4 | 0.0104 → 0.0103 | 0.016 → 0.018 | 3 of 5 |

`test/navigation/pool.cpp` holds it: with all threads on one processor the caller sleeps 0 times in 100 loops, 141 times
before. The scheduler of Box3D and the browser pool (`jobs.c`) already run a task that no worker started.

**A stale program in the rounds.** `dist-speed/blood/server/app.so` of the official rounds on this day was from 07:35. The
build script called `tools/native/build` for the server, which writes no `app.so`. All rounds without a window of this day
before 16:46 are void.

## Mesh levels: the most a quarter of the triangles can give (gain042, 2026-12-31)

PRD-042 phase 1, before any engine change: if far models had a quarter of their triangles, how much GPU time would a
frame save? Nothing in `src/` changed. Six new cases in `bench/cases/main.blood` (10 `DENSE`, 11 `DENSE_FAR`, 12
`DENSE_QUARTER`, 13 `STRESS_QUARTER`, 14 `COPIES`, 15 `COPIES_LEVELS`) are driven by `bench/cases/levels.mjs`. Scene A
uses four procedural models from `bench/cases/models.mjs` (one submesh, smooth normals, no textures, 91 to 357 KiB:
`tree0` 19,949 triangles, `tree1` 7,840, `rock0` 7,024, `rock1` 5,120); their quarter versions come from
`bench/cases/simplify.mjs` (`meshoptimizer` npm in a temp folder outside the repo, `simplifyWithAttributes` with
normals: 4,986, 1,960, 1,756 and 1,280 triangles, error 0.0004 to 0.0045). `bench/cases/models/mannequin-q.glb` is the
stress mannequin with a quarter of its triangles (5,732 → 1,433 and 8,012 → 2,003), joints, weights and clips kept.
The committed assets are 8 model files in `bench/cases/models` (897 KiB) and `mannequin-q.glb` (507 KiB) there, 1.37 MiB
together; `bench/cases/levels.mjs` copies the 8 models into the `assets/Resources/models` folder of its app and the two
mannequins beside it, so `bench/cases/assets/Resources` stays empty and the tests that copy `bench/cases` as an app
(`test/workers.mjs`, the gate) start without waiting for files.

Scene A: 2,000 instances (`Resources.Load<GameObject>` then `Object.Instantiate`), half trees and half rocks, z from
-20 to 210 at random x across the view, camera at (0, 14, -40) looking at (0, 3, 30) (60°, 16:9), soft directional
light, 4 cascades, shadow distance 160, shadow texture 4096, MSAA 4. `DENSE_FAR` swaps a model to its quarter file
where the model is behind the distance at which it is an eighth of the screen height (`4 * height < depth * tan 30°`):
213 stay full, 1,787 are quarter. `DENSE_QUARTER` is all quarter. `COPIES` is 500 copies of `tree0` on its shared
mesh, `COPIES_LEVELS` the same 500 with `Mesh.SetLods` (two levels, both the full index range).

RTX 2080 (Vulkan), 1280×720, `STRESS_MODE=measure STRESS_SETTLE=3 STRESS_PROFILE=5 STRESS_UNCAPPED=1` through
`desk.sh`, three alternating pairs (the first arm runs first in rounds 1 and 3). p50 in ms, spread is the largest minus
the smallest run in % of the median. Load is load5 before → after each run.

Scene A, `dense-full` against `dense-far`:

| Arm | Load | Frame p50 | Main p50 | GPU p50 | GPU p95 |
|---|---|---:|---:|---:|---:|
| Full, run 1 | 15.89 → 15.93 | 2.8296 | 0.5287 | 2.8045 | 2.8324 |
| Full, run 2 | 14.95 → 13.51 | 2.8733 | 0.4661 | 2.8485 | 2.8793 |
| Full, run 3 | 13.51 → 11.82 | 2.8832 | 0.5560 | 2.8560 | 2.8805 |
| Far, run 1 | 15.93 → 15.56 | 1.6620 | 0.5334 | 1.6350 | 1.6509 |
| Far, run 2 | 15.56 → 14.95 | 1.6715 | 0.4912 | 1.6450 | 1.6657 |
| Far, run 3 | 11.82 → 14.16 | 1.6870 | 0.7084 | 1.6622 | 1.6835 |
| Full median (spread) | | 2.8733 (1.9%) | 0.5287 (17.0%) | 2.8485 (1.8%) | |
| Far median (spread) | | 1.6715 (1.5%) | 0.5334 (40.7%) | 1.6450 (1.7%) | |
| Change | | −41.8% | +0.9% | **−42.3%** | |

Scene A, `dense-full` against `dense-quarter` (the limit):

| Arm | Load | Frame p50 | Main p50 | GPU p50 | GPU p95 |
|---|---|---:|---:|---:|---:|
| Full, run 1 | 10.81 → 11.02 | 2.8721 | 0.5126 | 2.8494 | 2.8774 |
| Full, run 2 | 11.17 → 10.12 | 2.9101 | 0.4828 | 2.8813 | 2.9094 |
| Full, run 3 | 10.12 → 9.33 | 2.9221 | 0.4524 | 2.8980 | 3.1673 |
| Quarter, run 1 | 11.02 → 11.80 | 1.2199 | 0.4820 | 1.1929 | 1.3063 |
| Quarter, run 2 | 11.80 → 11.17 | 1.2236 | 0.4552 | 1.1962 | 1.2083 |
| Quarter, run 3 | 9.33 → 9.15 | 1.2355 | 0.4544 | 1.2083 | 1.2206 |
| Full median (spread) | | 2.9101 (1.7%) | 0.4828 (12.5%) | 2.8813 (1.7%) | |
| Quarter median (spread) | | 1.2236 (1.3%) | 0.4552 (6.1%) | 1.1962 (1.3%) | |
| Change | | −58.0% | −5.7% | **−58.5%** | |

Draws and triangles of a frame, read from `renderer.info` (`bench_value` in Chromium on the Debian laptop, Intel graphics):

| Variant | Draws | Triangles | Near / far | Geometries | Batches ThreeBlood drew |
|---|---:|---:|---|---:|---:|
| `dense-full` | 2,001 | 19,966,512 | 2,000 / 0 | 6 | 5 |
| `dense-far` | 2,001 | 7,605,902 | 213 / 1,787 | 8 | 7 |
| `dense-quarter` | 2,001 | 4,991,012 | 0 / 2,000 | 6 | 5 |

Scene B, the stress scene, `stress-full` (case 6) against `stress-quarter` (case 13, the same scene with
`mannequin-q.glb`):

| Arm | Load | Frame p50 | Main p50 | GPU p50 | GPU p95 |
|---|---|---:|---:|---:|---:|
| Full, run 1 | 13.01 → 14.29 | 1.4235 | 1.3556 | 0.7244 | 1.2181 |
| Full, run 2 | 11.38 → 10.87 | 0.9201 | 0.9065 | 0.7115 | 0.7362 |
| Full, run 3 | 10.87 → 9.89 | 0.9149 | 0.9055 | 0.7005 | 0.7289 |
| Quarter, run 1 | 14.29 → 12.63 | 0.9717 | 0.9800 | 0.5495 | 0.5705 |
| Quarter, run 2 | 12.63 → 11.38 | 0.8987 | 0.8911 | 0.5489 | 0.5726 |
| Quarter, run 3 | 9.89 → 9.06 | 0.9015 | 0.8924 | 0.5374 | 0.5612 |
| Full median (spread) | | 0.9201 (55.3%) | 0.9065 (49.7%) | 0.7115 (3.4%) | |
| Quarter median (spread) | | 0.9015 (8.1%) | 0.8924 (10.0%) | 0.5489 (2.2%) | |
| Change | | −2.0% | −1.6% | **−22.9%** | |

Draws 617 for both; triangles 2,289,795 against 955,569 (−58.3%). The first full run (frame p50 1.4235, main 1.3556)
is the odd one and its spread shows in the frame and main columns; the GPU p50s stay 3.4% apart. The stress frame is
main-thread bound (main 0.906 ms against GPU 0.712 ms), so a GPU saving of 0.16 ms barely moves the frame: quarter
characters do not make the stress case faster unless the main thread follows (PRD-042 phase 3, AC-6). After the
`test/workers.mjs` fix (`benchStats` is installed for the new kinds only, so `stress-full` is built again without the
hook), a second pair at load 25 to 28 gave GPU p50 0.7245 against 0.5570 ms (−23.1%), spread 29.4% and 29.5% — as
large as the effect, so that run is not decided on its own; its medians match the quiet pair, which stands.

Step 6, the copies: 500 copies of `tree0` (19,949 triangles each), shared mesh against `Mesh.SetLods`:

| Arm | Load | Frame p50 | Main p50 | GPU p50 | Geometries | Batches ThreeBlood drew |
|---|---|---:|---:|---:|---:|---:|
| Copies, run 1 | 6.53 → 5.76 | 1.6091 | 0.0953 | 1.5799 | 2 | 1 |
| Copies, run 2 | 4.92 → 4.32 | 1.6097 | 0.0970 | 1.5815 | 2 | 1 |
| Copies, run 3 | 4.32 → 4.45 | 1.6140 | 0.1105 | 1.5871 | 2 | 1 |
| Levels, run 1 | 5.76 → 5.45 | 16.5170 | 16.5047 | 5.3952 | 501 | 500 |
| Levels, run 2 | 5.45 → 4.92 | 16.5699 | 16.5190 | 4.8701 | 501 | 500 |
| Levels, run 3 | 4.45 → 4.69 | 19.7535 | 19.6585 | 7.0184 | 501 | 500 |
| Copies median (spread) | | 1.6097 (0.3%) | 0.0970 (15.6%) | 1.5815 (0.5%) | | |
| Levels median (spread) | | 16.5699 (19.5%) | 16.5190 (19.1%) | 5.3952 (39.8%) | | |

Triangles 9,974,500 in both (500 × 19,949), `renderer.info` draw calls 500 in both, and the browser counted 1
instanced draw for the shared mesh against 500 for the levels. The PRD's fact from reading is confirmed: a
`MeshFilter` whose mesh has levels gets its own copied `BufferGeometry` (`src/render/lod.blood:212`), 501 geometries
against 2, so the copies no longer join (500 draws against 1 instanced draw) and the main thread takes 16.5 ms against
0.097 ms — 170 times more. The GPU medians (5.40 against 1.58) point the same way but their spread is 39.8%: not
decided there; the main thread and the geometry count are. Levels stored once per mesh (phase 2, item 3) are therefore
needed before `SetLods` can be used on many copies.

Pictures at 10 s (`STRESS_MODE=capture STRESS_FREEZE=10 STRESS_FRAMES=12`) of every scene were looked at: the field of
trees and rocks with shadows (`evidence/gain042-dense-full.png`, `-dense-far.png`, `-dense-quarter.png`), the copies
(`-copies.png`, `-copies-levels.png`) and the stress scene (`-stress-full.png`, `-stress-quarter.png`).

**Result: scene A with quarter models behind the eighth-height distance saves 42.3% of its GPU time (−41.8% frame)
with the main thread unchanged, and the limit of all-quarter models is 58.5% of GPU time for 75% fewer triangles. The
25% of AC-5 is passed with room.** Scene B's quarter characters save 22.9% of GPU time, but its frame is main-thread
bound and stays where it was. AC-5's proof on the engine build waits for phase 2; the numbers above are the ceiling.
Commands: `node bench/cases/levels.mjs speed dense-full dense-far 3 5` (and `dense-full dense-quarter`, `stress-full
stress-quarter`, `copies copies-levels`) for the numbers, `speed-draws <variant> 2` for draws and triangles,
`picture <variant> <png>` for a picture; the desktop load of each run is in the tables.

## Mesh levels: static models (levels042, 2026-12-31)

PRD-042 phase 2. A loaded static model gets levels with `meshopt_simplifyWithAttributes`, and each camera draws the
largest level whose error is below half a pixel. All objects of a mesh share one compact geometry for each level.

- A geometry for each `MeshFilter` was the fault of `SetLods`: 500 copies made 501 draws and 100.6 MB of vertex
  copies. One geometry for each mesh and level gives 3 draws with Unity instancing, and the model holds 321,480 bytes,
  1.6× one copy. Level 0 is the vertex buffer of the mesh, drawn with its range. Without instancing the
  same copies need 23 draws: the draws sort by depth and the levels select by distance, so a level starts more than once.
- The pass over 2,000 objects cost as much main time as the levels saved. `perf` on a build with symbols showed
  `GameObject.GetComponent` at 6.7% of all samples. Main p50 was 0.903 ms against 0.793 ms of the old build. With the
  `Renderer` and the drawn level kept for each object, and a node changed only when they change, it was 0.643 ms
  against 0.734 ms (one run each, RTX 2080, desktop load above 18: a profile, not the measurement of AC-5).
- In the quiet slot of 2027-01-01 the selection alone costs 0.095 ms of main thread time for 2,000 instances
  (a build that stops the pass: 0.465 → 0.370 ms; old 0.437 ms). The 16 more draws do not cost that much, and no
  buffer is written. Selection math without square roots or a 4×4 copy gave nothing: the reads for each instance
  are the cost.
- So a list of more than 256 objects is looked at in quarters, and all of it after a change or a cut of the camera:
  main p50 0.473 → 0.411 ms, old 0.440 ms (five turns, load 4 to 22). One plan for each mesh in place of one copy for
  each instance gave 0.004 ms, so it is not in the code.
- Old and new do not pace alike without a frame limit: the old frame waits 3.1 ms for the card and the new one 0.36 ms.
  The main thread of the new build then runs without a pause. Measure it with `STRESS_UNCAPPED=0` too.
- A stripped player has no names for `perf`. Build with `blood build --symbols` through a `BLOOD` wrapper. The mesh
  cases also need a `BLOOD_CC` wrapper that sets debug columns above 65,535 to 0.
- Count the users of level geometries in the scene only: the prefab of `Resources` holds the mesh too, and kept the
  buffers of each level after the last instance.
- A level lives on a node and can go at any script change. Copy the full mesh, not what the node draws: `Instantiate`
  and static batching copied a level that the next pass disposed. The draw range of a `SetLods` level lives on the
  shared mesh, so one drawn copy hides a missing range for all of them: test with one copy for each mesh.
- A range into a list is only as good as each writer of that list. `syncIndex` wrote level 0 alone, so each later
  write of a mesh (a copy, `MarkModified`, a buffer write, `lodCount`) emptied the other levels. A review named one
  caller. Repair the writer, and test more than one caller.
- A slot that is given away must dispose what it holds. Levels for each camera move an instanced copy between two
  groups in each frame, which an old overwrite in the grouping turned into a leak. A crowd with two copies in a level
  hides it: test with one, and count the live GPU buffers, uniform buffers too.
- `app.wasm` of the sample game grows by 0.8% with the simplifier and the level code.
