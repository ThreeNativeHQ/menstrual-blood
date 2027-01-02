# PRD-017 — Navigation mesh and agents

**Status:** DONE
**Priority:** P2 — Enemies need paths.
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** PRD-010, PRD-023 (the way to link a C library)
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-017.md)

## Context

The engine has no path search.

## Solution

- Use [Recast and Detour](https://github.com/recastnavigation/recastnavigation) (zlib license), pinned to one commit. Its README names Unity as a user. Do not write our own.
- Recast builds the navigation mesh at run time from colliders and meshes. Detour answers `NavMesh` queries, paths, areas and costs, links. DetourTileCache carves for `NavMeshObstacle`. DetourCrowd moves the agents.
- Link it as PRD-023 links Box3D: one static library for each host and one file with a flat C interface. The coordinator compiled all 26 source files of commit `b4acaf0` for Linux with `-fno-exceptions -fno-rtti`. They need C functions, `operator delete` and `__cxa_pure_virtual`, and no C++ library. The Wasm link is not tested yet.
- `NavMeshAgent` keeps the Unity rules for speed, acceleration, stopping distance and auto braking on top of DetourCrowd.

**Files this lane owns:** `src/ai/`, `test/navigation.mjs`, `test/navigation/`, `test/golden/navigation/`, `api/unity/checked/017.txt`

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 017` — Evidence: 2026-12-30: the command prints "PRD-017 is complete" and exits 0. All 170 members are checked or have a written reason. The last five: `NavMeshBuildSourceShape.values` and `NavMeshBuildDebugFlags.values` are checked in `test/navigation/members.mjs`, including the Terrain build source; `NavMeshBuildSettings.maxJobWorkers` limits the Recast tile workers (one worker at limit 1 and at most four at limit 4 in `test/navigation.mjs --native`, browser workers in `tools/web/solver.js`); `NavMeshBuildSettings.debug` and `NavMeshBuildDebugSettings.flags` have `skip` lines because Unity reads those stages only in the Editor through `DrawBuildDebug` and the measured bake is equal.
- [x] AC-2 [local] Paths on 5 levels have a length within 3% of Unity and the same status. — proof: `node test/navigation.mjs` — Evidence: Passed. Four complete paths and one partial path. Lengths in meters (Wasm / Unity) were 24 / 24, 24.573772 / 24.573772, 25.807812 / 25.807814, 27.624836 / 27.624840 and 10.5 / 10.5. Maximum relative error below 0.00002%.
- [x] AC-3 [local] 20 agents reach their goals within 10% of the Unity time and do not overlap by more than 5 cm. — proof: `node test/navigation.mjs` — Evidence: Five four-way crossings put all 20 agents on intersecting and opposing routes. At 60 Hz, Wasm arrived in 167 frames and Unity in 178 (6.18% faster). Minimum horizontal center spacing over every pair on every frame was 1.001 m and 1.006 m respectively, with 0.5 m radii. Turning avoidance off reduced spacing to 0.357 m and 0.355 m. The parallel regression took 383 frames against 373. The stop position matched at x = −7.133336.
- [x] AC-4 [local] 300 agents take at most the CPU frame time of the Unity release player. — proof: `node test/navigation.mjs` — Evidence: Official rounds on the quiet desktop, 2026-12-30, 300 agents, main thread p50 0.350 ms here and 0.710 ms in the Unity release player. The slowest run here (0.37 ms) is faster than the fastest of Unity (0.66 ms). [the table](../../performance/README.md). `node test/navigation.mjs` passes.

## Decisions

- Pin Recast Navigation at `b4acaf060c35b1358733a6476f511097c87743f8`. The flat bridge links all four libraries, uses the existing Box3D WASI sysroot and ships the zlib license. Use placement new and C allocation. The native linker needed `-fno-threadsafe-statics` for Detour’s local constant. Wasm needed sized delete.
- Keep mesh inputs in Blood. Rebuild the combined active instances on add, update and remove. Obstacle changes use DetourTileCache, with uncompressed layers to avoid a second codec. A tile layer stores dimensions in bytes, so cap the internal tile width at 255 cells. Build a separate Detour mesh and crowd per agent type. The bridge currently supports 512 agents, 512 obstacles, 256 links and 16 different simultaneous crowd filter profiles. Crowd and direct queries share 32-bit area masks and per-link cost overrides.
- Reserve the next two component columns after the existing built-ins. Run navigation before Update. Test the real player loop with 60 Hz steps, with crossing, opposing and parallel routes. Measure the closest pair on every frame. Arrival means every transform is within 25 cm of its target.
- Keep AC-4 open for a quiet desktop. The diagnostic uses 300 agents, 60 warm-up frames and 180 process CPU samples from Wasm and the Linux Mono release player. Run with `node test/navigation.mjs --speed` through the desktop queue.
- Snapshot build inputs and run one queued build per frame. Cancellation before the next frame leaves active data in place. AsyncOperation uses the existing player completion queue.
- Use the supplied polygon corridor in SetPath. A link that appears after an agent reaches a partial endpoint does not restart movement. Unity cleared hasPath at x = −2.5 with either autoRepath setting.
- Generate links only on opted-in sources. Unity and Wasm both reported partial routes in both directions with generation off, complete routes across a gap with jumps enabled and a one-way route down a ledge.
- Allow up to two default voxels plus rounding in the sphere, capsule and modifier wall probes. The sphere wall was at x = −3.396 versus −3.500 in Unity. Capsule and modifier walls matched at −2.500.

## AC-1 remaining work

None. The five members that were open are checked or have a written reason: the two enums and the Terrain build source are in `test/navigation/members.mjs`, `maxJobWorkers` limits the tile workers, and the two debug members have `skip` lines with the Editor-only reason and the measured bake equality.

## Round 2 evidence

- `node test/navigation.mjs` runs the same 60 Hz player loop for the enemy, profile, traffic and obstacle tests. Unity 6000.7.0f1 recorded each case with `tools/oracle/run`. The stationary agent, stacked floors and no-avoidance control distinguish priority, body dimensions and avoidance effects.
- With a broken link restored during travel, both players ended at −2.5 m with autoRepath disabled and 9 m with it enabled. Manual link activation, owner, occupancy, completion and automatic traversal matched. A supplied path retains its Detour polygon corridor.
- Both players selected the 22.971 m alternative when the direct link cost rose. Wide links are parallel point connections spaced at most 1 m apart. The 8 m wide route measured 18.000 m versus 18.001 m. The single-point diagonal was 19.416 m versus 20.049 m. This separate link probe allows 4% and requires a shorter wide route and the correct reverse status. AC-2 retains its 3% limit.
- Search budgets affect completion time. One iteration per frame took 18 frames versus Unity’s 68 across 100 m. At 100 iterations both took one frame. The test requires both low budgets to take more than ten times as many frames and finish within 120, since the polygon counts differ.
- A crossing obstacle velocity changed lateral travel from 0 to 0.321 m versus Unity’s 0 to 0.500 m. At frame 75, x was −1.890 m versus −1.851 m. Capsule carving, delayed recarving and movement thresholds matched.
- Partial updates preserve disjoint geometry outside the update bounds. Triangles straddling the boundary need to be included in the new sources. The height option projects onto the retained walkable triangles. The sampled ramp height changed from 0.639 to 0.554 m versus Unity’s 0.658 to 0.598 m.

## Execution Phases

#### Phase 1: Mesh and queries

**Status:** DONE
**Implementation:** Build, path, sample, raycast.

- [x] Paths equal Unity within AC-2 limits. A runtime box obstacle changed 24 m to 25.536 m (Unity 25.847 m). Removing it restored 24 m. A link completed the split level. Raising its area cost selected the longer 27.633 m route.

#### Phase 2: Agents

**Status:** DONE
**Implementation:** Steering, avoidance, obstacles.

- [x] The work list is complete — 170 of 170 members checked or skipped. AC-3 and AC-4 passed.
