# PRD-022 — Physics speed: one step faster than PhysX

**Status:** STOPPED on 2026-12-29, replaced by [PRD-023](PRD-023-box3d.md)
**Priority:** P0 — One step of 1,000 boxes takes 6 ms, more than a third of a 60 FPS frame.
**Complexity:** 9 (HIGH)
**Owner:** João
**Depends on:** PRD-010
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

PRD-010 gives the right motion. The time does not fit: 1,000 falling boxes take 5.962 ms for each step (p95 7.134), Unity IL2CPP takes 0.972 ms (p95 1.153). `bench/physics/profile.mjs`, medians in µs: broad 73, narrow 1541, prepare 276, solve 3983, finish 124.

The coordinator read `src/physics/packed.blood`:

- A SIMD value holds the four points of one manifold. Each impulse is then added across the lanes, and body values change between `Vector3` and SIMD many times. That is scalar work in a SIMD form.
- The batches of a color form a linked list through `w.batches`, so the solver jumps through records of about 500 bytes.
- `physicsPass` branches on the pass number, on `support` and on the point count for each batch.
- Points are solved together as one block with scaled masses, not one after the other.

## Solution

- **Wide layout**: one block holds four manifolds with eight different bodies. Each field is one f32x4 over the four manifolds: normal, both tangents, friction, and for each of the four points the anchors, separation, masses and impulses. Unused lanes and points have zero mass.
- **Contiguous colors**: count the manifolds for each color, then place the blocks of a color next to each other. Bodies of one color are disjoint. Few overflow constraints run in a scalar loop.
- **Gather and scatter**: load the velocity rows of four bodies and transpose them, solve all points of the block, transpose back and store. Body rows are packed f32x4, 32 bytes for velocities and 32 bytes for deltas.
- One function for each stage without branches: warm start, solve with bias, relax, restitution. Prepare writes the blocks once for each step, not for each substep.
- Read the published material on this method: Erin Catto's articles "Solver2D" and "SIMD Matters". Do not read PhysX or Unity source.
- **Narrow phase**: test the cached axis first, and keep a manifold when the relative motion of the pair is small. Update its separations from the anchors only. A resting pile should run no SAT.
- **Prepare and finish**: only awake bodies, only packed rows. Write poses through the translation page in one pass.
- Measure after each step with the profile, and check the generated Wasm of the inner loop: no calls, no bounds checks, no copies of whole records.

**Files this lane owns:** `src/physics/`, `bench/physics/`, `test/physics-speed.mjs`

## Acceptance Criteria

- [ ] AC-1 [local] 1,000 falling boxes: median at most 0.972 ms and p95 at most 1.153 ms for each step on one thread. — proof: `node test/physics-speed.mjs` — Evidence: Missed. Median/p95 4.21033/5.18630 ms at load 12.4/12.72/17.53. Top 9.53293 m vs Unity 9.53651 m. Zero allocations and zero memory growth.
- [ ] AC-2 [local] The profile table has all stages before and after each change. The solver costs at most 40 ns for each manifold and pass. — proof: `node bench/physics/profile.mjs` — Evidence: Missed. 58.69 ns per manifold per pass. See stage medians below.
- [x] AC-3 [local] 1,000 sleeping boxes cost at most 0.02 ms for each step. — proof: `node test/physics-speed.mjs` — Evidence: Passed. Median/p95 0.01328/0.01368 ms at load 12.4/12.72/17.53. All 1,000 asleep before and after.
- [x] AC-4 [local] `node test/physics.mjs` passes with unchanged limits, with equal bits in the browser and on Linux. — proof: that test — Evidence: 1,000 queries passed, 65 stack bodies asleep, two Linux and two Chromium replays matched Node byte for byte.
- [x] AC-5 [local] 5,000 falling boxes in the Unity IL2CPP player and here, side by side. — proof: `node test/physics-speed.mjs` — Evidence: Compared. Wasm 19.17180/24.09551 ms at load 12.4/12.72/17.53 vs IL2CPP 6.21470/8.04170 ms at load 12.32/12.72/17.94. Top 9.63472 vs 9.58421 m, a 5.05 cm difference.

## Decisions

- Keep the symmetric four-point response and summation order to preserve the stack and pile results. Pack four independent manifolds across lanes and precompute anchor cross products. Serialize overflow in single-lane blocks to reuse the same math. Static bodies and padding share zero inverse mass.
- The two solver designs follow [Solver2D](https://box2d.org/posts/2024/02/solver2d/) and [SIMD Matters](https://box2d.org/posts/2024/08/simd-matters/). The first reduced solve time but made narrow preparation more expensive. The second computes effective mass across lanes and uses the stable 64-byte motion rows directly. The color schedule is built after all contacts have assigned valid motion indices.
- Keep the existing cached separating axis and anchor thresholds. Project the relative shift once per retained patch. Initialize solver data on entry to the awake set, collect gravity slots once and reuse box extents when rotation stays fixed. Transform.setPosition already writes through the translation page.
- Extend only the shared physics fixture and export list under `test/physics/`. The sleep case verifies all 1,000 bodies before and after timing. Five translated copies of the 1,000-box pile share a floor for the 5,000-body case. Both runtimes take 500 steps at 0.02 s. Report the maximum height across all copies.
- `bench/physics/player` builds an isolated Linux release server player with IL2CPP and one job worker. Its reference is recorded in the speed test so ordinary runs need no Editor. This host needs libxml2.so.2 for Unity's linker. Set LD_LIBRARY_PATH to a temporary folder containing symlinks to libxml2.so.2, libicu*.so.75 and libiconv.so.2 from ~/.local/opt/FreeCAD-1.1.4/usr/lib.

## Measurements

Desktop with exclusive flock on `/tmp/threeblood-gpu.lock`. Load is the 1/5/15 minute average. Run 1 follows a full warm-up. Each stage is a median in µs over 500 steps. Cost is the median of solve time divided by (manifolds × substeps × 2) on steps with contacts. It includes warm start, integration, restitution and writeback.

| Change | Prepare | Broad | Narrow | Solve | Finish | ns/pass | Load |
|---|---:|---:|---:|---:|---:|---:|---|
| Original | 294 | 81 | 1604 | 4204 | 127 | 130.43 | 17.09/24.78/25.27 |
| Wide blocks | 299 | 110 | 2893 | 2434 | 132 | 76.09 | 6.64/15.87/21.64 |
| Vector mass and direct rows | 323 | 117 | 1972 | 2245 | 144 | 71.89 | 11.08/12.46/18.02 |
| Awake and fixture changes | 325 | 95 | 1820 | 2271 | 147 | 71.81 | 13.45/12.93/18.11 |
| After origin/main | 323 | 143 | 1992 | 2181 | 150 | 67.67 | 13.89/12.96/17.87 |
| Warm mask in SIMD | 447 | 141 | 1919 | 2210 | 151 | 109.62 | 12.87/12.82/17.59 |
| Same build, isolated repeat | 287 | 70 | 1587 | 1885 | 134 | 58.69 | 10.93/12.33/17.28 |

The original speed test failed at 6.35678/7.51815 ms median/p95 at load 8.59/20.74/23.84. After two solver designs, narrow preparation and solve each still exceed the whole step budget. The timing assertions stay unchanged.

`llvm-objdump -d` on the release Wasm showed only loop branches, no calls, no bounds checks and no memory.copy inside the warm, bias and relax loops. Restitution still checks for a bounce before updating displacement and uses checked contact indices at writeback.

## Execution Phases

#### Phase 1: Solver layout

**Status:** IN PROGRESS
**Implementation:** Wide blocks, contiguous colors, gather and scatter.

- [ ] The solver meets its cost for each manifold — covers AC-2, AC-4. Replay passed, cost remains 58.69 ns.

#### Phase 2: The other stages

**Status:** IN PROGRESS
**Implementation:** Narrow phase reuse, prepare, finish, sleep.

- [ ] The step meets the limit — covers AC-1, AC-3, AC-5. Sleep passed and comparison recorded. Falling remains 4.21033/5.18630 ms at load 12.4/12.72/17.53.
