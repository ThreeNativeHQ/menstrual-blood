# PRD-027 — Physics and crowds on several cores in the browser

**Status:** PARTIAL
**Release:** [v1.0.0](../../releases/v1.0.0.md)
**Blocker:** AC-4 is missed: `boxes` 0.92× and `agents` 0.76× of the faster native rival.
**Priority:** P0 — João, 2026-12-30: "Put Box3D and the crowd code in their own Wasm module with a group of workers".
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** PRD-023, PRD-017, PRD-026
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

The browser build has two threads: the game runs in a worker and the page draws. Box3D and Detour run on one core there, because `tools/box3d/bridge.c` and `tools/recast/parallel.h` switch their threads off under `__wasm__`. Official rounds of 2026-12-30: `boxes` 0.5× and `agents` 0.3× the faster native rival. Box3D is 86% of the step.

The game reaches this C code through the 14 functions of `tools/box3d/box3d.blood` and `tools/recast/nav.blood`. They pass addresses in the memory of the app.

## Solution

- Build Box3D, Recast and Detour for the browser as one separate Wasm module with its own shared memory. The game worker calls it synchronously and is worker 0. Helper workers use the same module and memory, and sleep with `Atomics.wait` between jobs.
- The glue copies the inputs in and the results out. Copy only what a call reads or writes. Measure this copy as its own number.
- Count of workers: as on Linux, one for each two hardware threads, at most 8.
- `nav_rigs` runs Blood functions of the app, so it stays on the game thread here. PRD-028 is for that code.
- Without cross-origin isolation the build runs on one thread and gives the same results.
- Start with `step` for the boxes only and measure it. Go on with the crowd when the copy cost is known.

**Files this lane owns:** `tools/box3d/`, `tools/recast/`, `tools/web/`, `test/workers.mjs`. A change of the browser host belongs in ThreeBlood: put it in the evidence as a patch.

**Not in this PRD:** threads for Blood code (PRD-028), and a change of the Linux build.

## Acceptance Criteria

- [x] AC-1 [local] In Chromium the end state of `boxes` and `agents` is equal bit for bit with 1 and with 8 workers, and equal to Linux as before (PRD-023 AC-4). — proof: `node test/workers.mjs` Chromium and Linux matched SHA-256 of positions, rotations and velocities for all 1,000 boxes and positions and velocities for 300 agents after 500 frames. Tested 1, 2, 4 and 8 workers.
- [x] AC-2 [local] Without the COOP and COEP headers the game starts, runs on one thread and gives the same end state. — proof: `node test/workers.mjs` Same hashes without headers, no helper workers on 16 reported hardware threads.
- [x] AC-3 [local] The physics and navigation suites pass in the browser. — proof: `node test/physics.mjs` and `node test/navigation.mjs` both passed on Debian. They build standalone Wasm. Also ran the web-linked fixtures in Chromium with two workers, passing 1,801 physics and 199 navigation assertions.
- [ ] AC-4 [local] `boxes` and `agents` in the browser are at least as fast as the native build of the faster rival (PRD-026 AC-6). — proof: `tools/speed-gate --round web` — Evidence: Final, 2026-12-30: `boxes` 0.92× (1.015 ms, Unity 0.930, runs up to 12.5% apart), `agents` 0.76× (0.480 ms, Godot 0.366, valid). Before the workers they were 0.5× and 0.3×. [The table](../../performance/README.md). Reason: Box3D takes 88% of the box step, and more than 4 workers do not shorten it.
- [x] AC-5 [local] 1,000 steps after the warm-up do not grow either memory. — proof: `node test/workers.mjs` Frames 500 to 1,500, eight workers. App held 17,498,112 bytes for boxes and 7,143,424 for agents. Solver held 67,108,864 in both.

## Decisions

- Keep the 13 solver calls in the shared module. The fourteenth, nav_rigs, calls Blood functions and stays in the app. Build only the browser player with solver imports. Linux and Node test modules keep their current ABI.
- Use the existing build hook on the private copy of the pinned web host. The default page and the game worker both supply worker zero. Chromium allows shared Wasm memory without isolation but cannot share it with helpers there. Disable the optional packet worker there too.

- 2026-12-30 (coordinator): Two modules and a copy, not one shared memory, because the Blood compiler cannot link shared memory today. When PRD-028 passes, measure both and keep the faster one.

## Execution Phases

#### Phase 1: Boxes on several workers

**Status:** DONE

- [x] `physics_step` runs in the module, with the copy cost and the speed for 1, 2, 4 and 8 workers — covers AC-1. Chromium compared all 1,001 body rows after 500 benchmark steps, identical at every worker count. Desktop diagnostic via desk.sh, load 8.09–8.45, **excluded from speed gate**. Mean typed-array copy cost in µs for 1/2/4/8 workers was 8.21/8.20/7.95/8.86. Corresponding mean bench_step times in ms were 2.174/1.355/1.176/1.275. Quiet profile below.

#### Phase 2: All 14 functions

**Status:** DONE

- [x] The suites pass and the fallback works — covers AC-2, AC-3, AC-5.

#### Phase 3: Speed

**Status:** DONE

- [x] Ran the official browser rounds for the two cases with `tools/speed-gate --round web:boxes --no-build` and `tools/speed-gate --round web:agents --no-build` after building the release players. AC-4 remains open.
- Boxes missed at 0.97×. Median of three p50 values was 0.965 ms in Chromium, 0.9319 ms in Unity IL2CPP and 1.826 ms in Godot. Desktop load1 ranged from 2.16 to 3.69.
- Agents did not qualify. In the first complete comparison below load 5, Chromium took 0.545 ms versus 0.384 ms for Godot and 0.7331 ms for Unity (load1 2.70–4.84). The gate rejected the three-run result because Godot varied by 5.2%. Some later readings reached load 5 or higher and are excluded.

### Desktop profile

Chromium, 500 frames at fixed 20 ms intervals, through `desk.sh`. Mean milliseconds per frame, including startup of the scene at step 1. The step includes input and output copies. The navigation update runs in the player frame. Timed the two solver exports and typed-array copies separately in the worker test harness. This profile uses the first redesign. The official gate uses medians.

| Workers | Box step | Inside Box3D | Box copy | Agent frame | Inside nav_step | Agent copy |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1.962 | 1.817 | 0.0079 | 1.619 | 1.280 | 0.0460 |
| 2 | 1.325 | 1.177 | 0.0080 | 1.097 | 0.752 | 0.0457 |
| 4 | 1.224 | 1.066 | 0.0092 | 0.813 | 0.470 | 0.0457 |
| 8 | 1.266 | 1.120 | 0.0079 | 0.785 | 0.416 | 0.0465 |

Load1 was 4.56 for boxes and 4.36 for agents. With eight workers the solver still took 88% of the box step. The first redesign wakes helpers once per step and keeps them available between its short tasks. The second reuses the views for packed input and output, especially the 300 agent reads per frame. The worker count still follows the requested hardware rule.
