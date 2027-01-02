# PRD-028 — Threads for Blood code in the browser

**Status:** PARTIAL
**Release:** [v1.0.0](../../releases/v1.0.0.md)
**Blocker:** AC-4 is missed: `cubes` 0.86× and `particles` 0.12× of the faster native rival, `characters` 1.04× is not valid.
**Priority:** P1 — João, 2026-12-30: "Add Wasm threads to the Blood compiler".
**Complexity:** 9 (HIGH)
**Owner:** João
**Depends on:** PRD-027
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

The Blood compiler (`anomalyco/blood`, MIT, pinned by hash in ThreeBlood) builds single-threaded Wasm. `compiler/drive_core/link_policy.blood` exports the memory and has no shared memory option. `PoolTasks` runs inline on `wasm32`. So particles, skeletons and scripts use one core in the browser. `particles` needs 24.4 ms there against 4.9 ms in Unity, measured before the faster particle code.

We cannot push to that repository. The change is a patch that ThreeBlood applies to its pinned source when it builds the compiler.

## Solution

- The smallest compiler patch: the `atomics` feature for all objects, and an imported shared memory at the link. An option of the build turns it on, and the default output stays the same.
- Each worker needs its own stack and thread-local block. Start with parallel jobs over a fixed range, as `nav_rigs` does on Linux. Full OS threads in `std` are not needed.
- First prove three risks with a small program: an atomic add from 4 workers, the allocator from 4 workers, and a trap in a worker that reaches the page.
- Then run the particle jobs and the skeleton jobs on the workers of PRD-027.

**Files this lane owns:** in ThreeBlood `tools/compiler/` (the patch and its build) and `host/web/gpu/`, on its own branch. Here `src/particles/` and `src/animation/` only where a job starts, and `test/threads.mjs`.

**Not in this PRD:** async tasks on several threads, and an upstream release of the compiler.

## Acceptance Criteria

- [x] AC-1 [local] The patched compiler builds a program whose 4 workers share memory: atomics, the allocator and a trap work. — proof: `node test/threads.mjs` in Chromium
- [x] AC-2 [local] Without the option the compiler output is equal byte for byte to the output of the pinned compiler. — proof: `node test/threads.mjs`
- [x] AC-3 [local] The particle, animation and script suites pass in the browser with threads. — proof: `node test/particles.mjs`, `node test/animation.mjs`, `node test/scripts.mjs`. All three passed with `--threads` in Chromium and separately in Node. Again on 121fcc2, Debian laptop, with `test/threads.mjs`, `test/workers.mjs`, `test/build.mjs`, `test/audio/capture.mjs`, `test/physics.mjs` and `test/navigation.mjs`: all passed.
- [ ] AC-4 [local] `particles`, `characters` and `cubes` in the browser are at least as fast as the native build of the faster rival (PRD-026 AC-6). — proof: `tools/speed-gate --round web` — Evidence: Final, 2026-12-30: `characters` 1.04× (0.515 ms, Unity 0.533, our runs 12.6% apart, not valid), `cubes` 0.86× (0.775 ms, Godot 0.664), `particles` 0.12× (0.705 ms, Godot 0.084). [The table](../../performance/README.md). Reason: the frames of `particles` and `characters` mostly wait for the graphics process of Chromium. An empty browser frame needs 0.125 ms, so `particles` cannot reach 1×.
- [x] AC-5 [local] The patch is one file that applies to the pinned hash, and a clean clone builds with it. — proof: `node test/release.mjs` passed from a clean clone of 1803ea0 on Debian. Quick start ran on WebGPU and Linux, sample game on WebGPU. The two upstream Blood downloads used local copies of the exact archives with setup’s SHA-256 checks. ThreeBlood fetched the pinned commit. Repeated from a clean clone of 121fcc2 (ThreeBlood 8cedc95 on v1.2.3): passed.

## Decisions

- 2026-12-30. Keep one shared memory for the app, Box3D and Detour. On the quiet laptop it is as fast as the separate module of PRD-027 (pairs below), it needs no copies, and it removes the second module, `tools/web/solver.js` and `tools/web/helper.js`. Under load the desktop pairs are mixed, so the official rounds confirm it.
- 2026-12-30. `nav_build` now runs on the pool (main b39e607), so it parks the workers when it ends. Without that they spin until the next crowd step. `node test/workers.mjs` failed on it first and passes now.
- 2026-12-30. Pin ThreeBlood 8cedc957614c22deb10265325dfec2e9a966feb6 (based on v1.2.3) until João releases it. The compiler patch lives only in that repository. The ordinary build delegates to the pinned binary. The web build uses the threaded compiler and imports only env.memory. A page without cross-origin isolation runs the same app on the caller.
- Both particle ranges and skeleton jobs already call the same C function. Replace the serial Wasm adapter at that call, leaving the Blood algorithms and native scheduling alone. Use one queue and one instance per worker. The compiler's pthread mutex stubs cannot protect the Box3D contact lists, so use atomic locks there. The threaded runtime stores trap records in TLS. The updated four-worker probe read cause 9 from every worker and zero on the main instance.

- Phase 1, 2026-12-30. ThreeBlood a6c2478, engine 479b7b1. The pinned allocator shares unsynchronized boundary tags and free lists. Guard allocation, free and realloc with one atomic lock. Initialize TLS and a 1 MiB stack per worker. Chromium passed node test/threads.mjs with 8192 atomic increments, four correct Vec sums and four caught Wasm traps. The default driver delegates to the pin and produced identical bytes.

- 2026-12-30 (coordinator): A patch in ThreeBlood, not a fork, because the pin stays one hash and the patch stays readable.

## Execution Phases

#### Phase 1: Three risks

**Status:** DONE

- [x] The small program passes, or the PRD names what stops it — covers AC-1, AC-2.

#### Phase 2: Jobs of the engine

**Status:** DONE

- [x] Particles and skeletons use the workers — covers AC-3, AC-5. Both callbacks link into the pool via `nav_rigs`. Chromium passed the Unity suites. `node test/workers.mjs` matched native body and agent hashes after 500 frames for 1, 2, 4 and 8 threads and a non-isolated page, with no memory growth through frame 1500 at 8 threads.

#### Phase 3: Speed

**Status:** DONE

- [x] Official browser rounds ran on 2026-12-30 — covers AC-4, which stays open. Numbers there.
- [x] The shared memory against the separate solver module of PRD-027 — decided under Decisions.

### Browser pairs, 2026-12-30

Main thread p50 in ms (`boxes`: the step), `bench/cases/web.mjs`, headless Chromium, alternating runs. "Main" is 9207074 on the desktop and 602c960 on the laptop, with one thread for the app and the separate solver module. "Lane" is 8481fae on the desktop and 195424c on the laptop. Both are from before the GPU particles of 4aafbbf.

Debian laptop, Intel Iris Xe. The load is the one before each run of main. Every run started below 5, except the second particle pair (8.8 and 7.7).

| Case | Load | Main | Lane | Change |
|---|---|---|---|---|
| `particles` | 4.5, 8.8, 4.7 | 11.035, 10.870, 9.380 | 4.910, 4.570, 3.945 | −56%, −58%, −58% |
| `characters` | 4.1, 3.7, 4.4 | 0.995, 1.105, 1.540 | 0.760, 0.795, 1.445 | −24%, −28%, −6% |
| `cubes` | 4.8, 4.8, 4.7 | 2.440, 1.175, 1.200 | 0.940, 1.160, 1.170 | first pair disturbed, then −1%, −3% |
| `boxes` | 4.8, 4.5, 4.6 | 1.570, 1.545, 1.595 | 1.590, 1.650, 1.595 | +1%, +7%, 0% |
| `agents` | 4.7, 4.5, 4.6 | 0.795, 0.910, 0.925 | 0.800, 0.820, 0.895 | +1%, −10%, −3% |

Desktop, RTX 2080, six pairs under the load of other projects (rule of the coordinator: a win counts when all six pairs win by more than 10%).

| Case | Load | Main | Lane | Change | Result |
|---|---|---|---|---|---|
| `particles` | 32, 35, 42, 54, 56, 53 | 29.2, 35.8, 33.2, 37.3, 30.0, 25.2 | 17.4, 21.8, 21.4, 19.0, 21.6, 14.5 | −40, −39, −36, −49, −28, −43% | **win** |
| `characters` | 35, 34, 32, 34, 30, 29 | 1.33, 1.20, 2.89, 2.33, 1.09, 1.05 | 1.05, 2.86, 2.55, 1.52, 0.99, 0.83 | −21, +138, −12, −35, −10, −21% | undecided under load |
| `cubes` | 40, 44, 56, 54, 49, 44 | 1.60, 3.31, 2.95, 3.76, 1.87, 2.16 | 4.20, 3.41, 2.45, 2.37, 2.17, 3.17 | +162, +3, −17, −37, +16, +47% | undecided under load |
| `boxes` | 39, 49, 59, 54, 48, 43 | 5.93, 12.88, 7.41, 6.95, 8.00, 4.12 | 12.39, 14.62, 8.94, 7.04, 4.99, 3.22 | +109, +14, +21, +1, −38, −22% | undecided under load |
| `agents` | 45, 45, 39, 36, 36, 35 | 1.31, 1.20, 1.01, 0.87, 1.69, 1.71 | 1.48, 0.97, 0.79, 1.39, 1.64, 2.39 | +13, −19, −22, +61, −3, +39% | undecided under load |

One trial: the block packing of `cubes` from lane 026l (4ccfae3) on the browser workers. Six desktop pairs against main gave +201, +34, +21, −49, −4 and +11%. It is undecided under load and not in this branch.

After 4aafbbf the graphics card moves the particles of this case. Six pairs on that merge, d501987 against 4aafbbf, Debian laptop, load 31, 33, 32, 30, 26, 23: main 0.585, 0.585, 0.560, 0.440, 0.385, 0.575, lane 0.565, 0.575, 0.520, 0.370, 0.520, 0.625. That is −3, −2, −7, −16, +35 and +9%: no thread gain is left in this case. The workers still serve the systems that stay on the processor. Not measured again: `particles` on the desktop after 4aafbbf.

### Where the main thread goes

Chromium CPU profile, Debian laptop, build with `--symbols` of 195424c, self time as a share of the busy time.

| Case | Largest parts |
|---|---|
| `cubes` | `updateTransforms` 23%, `writeBuffer` 20%, `f64.sin` of the case 13%, `moveCubes` 7%, `setMatrixAt` 7%, `GpuCache.instances` 4% |
| `characters` | `getCurrentTexture` 56% (the page waits for the graphics card), `writeBuffer` 12%, `poseJoints` 8%, `Frame.collect` 3% |
| `particles`, before 4aafbbf | `writeBuffer` 25%, `GpuCache.instances` 17%, `particleRunJob` 14%, `particleMoveRange` 11%, `Vec.copy_within` 6% |

`nav_rigs`, where the page waits for the workers, takes 0.2% at most. So the pool is not the limit. `updateTransforms` belongs to PRD-026.
