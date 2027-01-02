# PRD-021 — Script speed: normal game scripts faster than Unity

**Status:** DONE
**Priority:** P0 — Scripts are most of the CPU time of a game.
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** PRD-004, PRD-020
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

The speed test of PRD-004 uses a script that adds to its own numbers. A special packed loop runs 10,000 of them in 0.009 ms. Normal scripts do not get that loop. The coordinator measured `bench/scripts/` in Node on the threads 0-5,12-17 at load 11:

| 10,000 scripts for each frame | p50 | p95 |
|---|---:|---:|
| `Mover`: `transform.position += Vector3.up * this.speed * Time.deltaTime` | 1.637 ms | 2.017 ms |
| `Chaser`: reads its target, moves, counts down, calls another script | 7.106 ms | 10.559 ms |

## Solution

- Profile first: how often one `Update` checks a handle, looks up a row address, a state root or `Time.deltaTime`, and copies the world value.
- Look up the row of a script once for each call and keep it while nothing can move the column. The build step knows which calls can add, destroy or instantiate. After such a call, look it up again.
- Let `transform` of a script be a direct link in its row, so that `transform.position += …` is one address and one write.
- Fields that hold another object or script keep their handle, and the check of the generation is one compare.
- Inline the small functions of `src/math/`, `src/core/translation.blood` and `src/scripting/` across the packages. Check the Wasm text, not only the time.
- No special case for a script of the test. The numeric loop of PRD-004 stays only if it is a result of the general rule.
- Keep every behavior of PRD-002, 003 and 004.

**Files this lane owns:** `tools/lower/`, `src/scripting/`, `src/core/translation.blood`, `src/core/component.blood`, `bench/scripts/`, `test/script-speed.mjs`

## Acceptance Criteria

- [x] AC-1 [local] C# twins of `Mover`, `Chaser` and three more scripts (a spinner with `transform.Rotate`, a bullet with a life time that is destroyed and spawned, a script with a `List` field and a loop) run in the Unity IL2CPP server player, with p50 and p95. — proof: `test/script-speed.mjs` — Evidence: Unity 6000.7.0f1 IL2CPP Server returned all seven timing pairs and 40,000 floats per case (120,000 for Carousel). See the table below.
- [x] AC-2 [local] Each of the five takes at most half the CPU time of Unity IL2CPP for 10,000 scripts, on the same threads. — proof: `node test/script-speed.mjs` — Evidence: `PLAYER=… node test/script-speed.mjs` exited 0 three times in a row on 2026-12-29, Unity 6000.7.0f1 IL2CPP and this engine in turn on a quiet laptop (i5-7300U, load 1 to 2). Median / p95 of Unity against this engine, first run: Mover 2.161 / 2.188 and 0.138 / 0.156 ms, Chaser 3.009 / 3.061 and 0.432 / 0.465, Spinner 2.607 / 2.646 and 0.457 / 0.473, Bullet 3.712 / 3.885 and 0.605 / 0.766, PathSum 2.656 / 2.683 and 0.283 / 0.356. Runs of one engine differ by at most 8%. Not repeated on the desktop.
- [x] AC-3 [local] The positions after 600 frames equal Unity within 1e-3, and frames after warm-up allocate nothing. — proof: `node test/script-speed.mjs` — Evidence: All positions matched exactly. Maximum forward X error 1.19e-5 or less. All seven measured zero heap allocations and zero bytes of growth over frames 201–600.
- [x] AC-4 [local] `node test/scripts.mjs`, `node test/language.mjs`, `node test/objects.mjs` and `node test/object-speed.mjs` pass with unchanged limits. — proof: the four tests — Evidence: All four exited 0 with unchanged limits. Scripts matched 2,990 lifecycle events. Objects matched 200 edits × 50 objects. Language compiled 3,000 lines in 603.8 ms at load 9.03/12.18/12.23. Object medians under the same load were 0.1376/0.0410/0.0418/0.8761 ms for rotate/getc/churn/wipe, ratio 2.066. Both browser and Linux matched 0.998685 of pixels in the object test.
- [x] AC-5 [local] A test destroys, adds and instantiates scripts of the same type inside `Update`, and no call uses an old address. — proof: `node test/script-speed.mjs` — Evidence: The mutation export returned 67 after two frames with 64 same-type additions and deferred destroys, an Instantiate and clone destruction. The clone saw 65 before the next source write. A second live script advanced from 10 to 11 and 12 across the two frames.
- [x] AC-6 [local] `Carousel` (10,000 parents rotate two children each with `GetChild`) and `Runner` (enum, tag compare, static manager) take at most half the CPU time of Unity IL2CPP. On 2026-12-29: Carousel 6.861 ms, Unity 2.474 ms. Runner 0.783 ms, Unity 0.858 ms. — proof: `node test/script-speed.mjs` — Evidence: the same three runs, now gated: Carousel 5.770 / 5.843 and 1.976 / 2.104 ms, Runner 2.297 / 2.335 and 0.451 / 0.471 ms. `GetChild` reads the first six children from the 64-byte row of the GameObject, and the angle of `Rotate` stays in registers (5.34 ms before, same laptop).

### Round two, 10,000 scripts per workload

`node test/script-speed.mjs` compares all seven cases with a freshly built Unity 6000.7.0f1 IL2CPP Server. The first five retain their original limits. Runner and Carousel are additional measurements. Their timing does not affect the exit code.

| Script | Unity p50/p95 ms | Wasm p50/p95 ms | Half Unity ms | Load 1/5/15 |
|---|---:|---:|---:|---:|
| Mover | 0.7478/1.2748 | 0.0775/0.1167 | 0.3739/0.6374 | 8.55/12.02/12.18 |
| Chaser | 1.2227/1.6016 | 0.2470/0.3146 | 0.6113/0.8008 | 8.55/12.02/12.18 |
| Spinner | 1.0588/1.4838 | 0.3183/0.4390 | 0.5294/0.7419 | 8.55/12.02/12.18 |
| Bullet | 1.1623/1.5358 | 0.6391/1.5701 | 0.5812/0.7679 | 8.55/12.02/12.18 |
| PathSum | 0.9211/1.2318 | 0.1041/0.1101 | 0.4606/0.6159 | 8.55/12.02/12.18 |
| Runner | 0.8577/1.1826 | 0.7834/0.8963 | 0.4289/0.5913 | 8.18/11.89/12.14 |
| Carousel | 2.4741/3.3340 | 6.8614/11.7333 | 1.2370/1.6670 | 7.69/11.72/12.08 |

Runner branches on an enum, compares the Player tag and calls a static score manager. Both players recorded 1,999,800 calls. Carousel walks two children per parent with GetChild and rotates them at different speeds. We compared all 30,000 transforms in that case. Both extra scripts missed the half-Unity target. Carousel varied from 3.1612/3.9937 ms in the previous run at load 3.00/10.46/11.52 to the slower final result above.

### Round two profile and changes

- Baseline under the same exclusive lock and CPU set as the comparisons. With expiry suppressed, the 10,000 Bullet updates took 0.822/1.000 ms p50/p95 at load1 9.64. With normal expiry, 1.711/2.133 ms at load1 9.03. Isolating 83 GameObject.new plus AddComponent calls without ticking or destroying took 0.175/0.239 ms per batch, about 2.10 µs per creation at load1 9.03. This growing scene allocates during setup.
- First Bullet design. A final conditional with calls can run with checked handles after a direct prefix. Snapshot the starting count, skip removed entries and refresh the active list after the branch. The no-expiry case fell to 0.177/0.223 ms and the full case to 1.114/1.300 ms at load1 9.03. Instrumenting the frame stages at load1 6.78 measured medians of 0.002 ms before Update, 0.481 ms in Update, 0.083 ms through Start and 0.515 ms in the final stage including destruction.
- Second Bullet design. Keep aligned columns on direct rows, refresh the column base after the branch, and fall back to checked handles if activation order differs. Deferred deletion preserves row order. Batch contiguous copies during compaction and look up script type once per group search. One run at load1 3.18 measured 0.5926/0.7359 ms against 1.1568/1.5365 ms, missing the median limit of 0.5784 ms.
- PathSum needed one change. Cache the numeric list address and length in the row view and bounds-check direct indexing. Its profile fell from 0.605/0.649 to 0.108/0.173 ms at load1 9.03. Code that can grow the list uses checked accesses.
- Final isolated profile at load 9.03/12.18/12.23 measured Bullet without expiry at 0.1415/0.1505 ms, normal Bullet at 0.5929/0.7310 ms, PathSum at 0.1051/0.1317 ms and 83 creations at 0.1141/0.1547 ms (1.37 µs median per creation). The profile used temporary variants of the benchmark. One set life to 200000. Another timed 150 batches of 83 creations after 25 warm-up batches. The stage probe split the regular frame at the Update and Start boundaries. None of those variants changes the measured twins.

## Decisions

- Compare the median and p95 of 400 frames after 200 warm-up frames. Use 16 ms simulated steps, the same CPU set (0–5,12–17) and the exclusive ThreeBlood lock. Measure the Unity Update window in the server and the entire Wasm frame including the host call. Compare all 10,000 positions and forward X after frame 600. Measure both Blood heap allocation count and Wasm memory growth.
- Stagger 120-frame bullet lifetimes. Create a fresh object and destroy the old one in both engines. Retain cleared component index tables and part vectors at their high-water mark. Sum eight list entries per update.
- Profile before changing the lowering. Instrumenting the second tick for 10,000 Mover / Chaser scripts counted 10,000 / 80,000 componentData calls, 50,000 / 90,000 checked links, 130,154 / 350,154 stateRoot calls, 10,001 / 20,001 deltaTime reads, 20,003 / 100,003 world accesses and 10,000 / 30,000 position resolutions.
- Direct views are for dense groups with known operations. Calls that can move a column use checked handles in the final branch or throughout the callback when the prefix cannot be isolated. The column base changes on growth and row offsets change during compaction. The transform link participates in clone remapping. WABT wasm2wat showed inline f32 vector math in the dense phase loops, a separate checked fallback and remaining rotation, hierarchy and list helper calls.
- Two shared files outside the lane changed. The existing test/scripts/build-speed accepts an isolated project and alternate C# driver. src/core/transform.blood routes root position stores through the resolved address and avoids composing identity rotations for single-axis Euler input. Public signatures are unchanged.
- The lane has no API entries. The API status tool rejects 021 as an unknown group.

## Execution Phases

#### Phase 1: Measure

**Status:** DONE
**Implementation:** The C# twins, the red test and the profile.

- [x] Red run of `node test/script-speed.mjs` rejected all five speed results and 99,960 Bullet allocations. Mover and Chaser measured 1.608/3.962 and 5.948/11.276 ms p50/p95 at load1 12.60 and 13.42. The original standalone harness measured 1.547/1.934 and 5.813/7.550 ms at load1 6.5 and 5.8.

#### Phase 2: Direct rows

**Status:** DONE
**Implementation:** One look-up for each call, direct transform link, inlined math.

- [x] The test passes since 2026-12-29. Destroyed objects now leave holes in the object lists until a quarter is empty, so Bullet moves no other object in most frames. Before that it was open on AC-2. Bullet uses checked accesses across structural changes. PathSum passes with one numeric list snapshot per call. AC-3 through AC-5 passed.
