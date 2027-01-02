# PRD-056 — Physics in Linux, Windows, macOS and phone builds runs in Blood

**Status:** REJECTED at Phase 1 (2027-01-01). Box3D stays.
**Priority:** P2 — a Blood port of Box3D used 20% less CPU time than Box3D in a first test on one thread (AC-3).
**Complexity:** 6 (MEDIUM)
**Owner:** João
**Depends on:** PRD-023, done
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../releases/v1.0.0.md#lane-rules).

## Context

Measured or read on 2027-01-01:

| Fact | Source |
|---|---|
| Physics uses Box3D (C) at `804557e`, with two patches: the sleep time and the damping loop | `tools/box3d/build` |
| [bbox3d](https://github.com/Joseluk/bbox3d) (MIT, v0.2.4, `16ed1bc`) is a Blood port of the same Box3D commit | its README |
| Linux, one thread, 1,000 boxes, 500 steps, CPU time: Box3D 368 ms, bbox3d 295 ms. Busy desktop, medians of 5 | first test |
| Browser, same test: Box3D 664 ms, bbox3d 914 ms, and 722 ms with a one-line change | first test |
| The Box3D side of that test did not have our two patches, and no test used several threads | first test |
| The native build runs physics on several cores | `tools/box3d/bridge.c` |
| The browser and the Linux build must give the same result, bit for bit | PRD-023, AC-4 |

## Solution

1. Keep the functions of `tools/box3d/box3d.blood`, so `src/physics/` does not change. Only the native build gets another library behind them. The browser build keeps Box3D.
2. Carry over both patches, and everything that `bridge.c` and `jobs.c` do.
3. Pin the copy with its license and a list of changes.
4. Remove nothing from the C version: the browser still needs it.

**Main risk:** two libraries for one game. Every difference between them is a bug that appears on one platform only. AC-2 protects against it.

## Phase 1 result: REJECTED

**With 8 threads, the normal worker count, the bbox3d step is 29% slower than the Box3D step (p95 22% slower). The gate needs 10% faster.**

The test ran outside the engine on 2027-01-01, on the desktop under the speed lock:

- Scene: the `boxes` speed scene (1,000 cubes, no sleep, 500 steps of 0.02 s, 6 sub-steps) with the world settings of `tools/box3d/bridge.c`. Only the step call is timed.
- Box3D `804557e` with our two patches and the flags of `tools/box3d/build`. bbox3d `16ed1bc` with the same two patches, Blood 0.0.23, `--release --lto thin`.
- Both sides give the same bits: one hash of all positions and rotations after step 500, with 1, 2, 4, 6, 8 and 12 threads.

Medians of seven alternating pairs, ms for each step, load 19 on 24 threads:

| Threads | Box3D p50 | bbox3d p50 | Change | Box3D p95 | bbox3d p95 | Change |
|---|---|---|---|---|---|---|
| 8 | 0.481 | 0.620 | 29% slower | 0.589 | 0.718 | 22% slower |
| 4 | 0.622 | 0.723 | 16% slower | 1.144 | 1.436 | 26% slower |
| 2 | 0.740 | 0.800 | 8% slower | 1.311 | 0.954 | 27% faster |
| 1 | 1.185 | 0.906 | 24% faster | 1.771 | 1.487 | 16% faster |

No small fix was found in the settings that a caller can change. Medians of five rounds with 8 threads, load 14 to 15, in a second run that was slower on both sides:

| Variant | p50 | Against Box3D (0.696 ms) |
|---|---|---|
| bbox3d, default block sizes (64 contacts, 128 bodies) | 0.953 | 37% slower |
| 32 contacts, 64 bodies | 0.873 | 26% slower |
| 16 contacts, 32 bodies | 0.979 | 41% slower |
| 8 contacts, 16 bodies | 1.202 | 73% slower |
| default block sizes, `--lto off` | 1.188 | 71% slower |
| 16 contacts, 32 bodies, `--lto off` | 1.108 | 59% slower |

bbox3d does not scale like Box3D: from 1 to 8 threads, Box3D became 2.5 times faster and bbox3d 1.5 times. The cause was not found, and the library code was not changed.

To try again, bbox3d first needs the thread scaling of Box3D. Our two patches on it are small and give the same bits: both sleep checks in `finalize.blood` use `0.4 + dt`, and `BodyMotion.of` returns scale 1 and add -0.0 for a body without gyroscopic torque.

## Gate: a net gain or no change

Alternate both versions from the same commit, with the machine load beside each number.

No box below was run: Phase 1 stopped the work. No library was added and no engine code changed.

- [ ] AC-1 [local] `test/physics.mjs` and the other physics tests pass without a changed limit or golden value.
- [ ] AC-2 [local] The native result with bbox3d equals the browser result with Box3D, bit for bit, in every scene of the physics tests, on one thread and on several.
- [ ] AC-3 [local] The physics step in the `boxes` speed scene takes at least 10% less median time with the normal number of workers, and p95 is not higher. Seven alternating pairs. Measure one worker too.
- [ ] AC-4 [local] The whole frame of `boxes` is not slower, and no other speed scene is slower than the spread of its own runs.
- [ ] AC-5 [local] Queries, height fields, baked meshes, joints and contacts each have a speed row, and none is more than 5% slower.
- [ ] AC-6 [local] The ARM build runs the physics tests in the Android emulator. Record the size of the Linux program and the Android package.

If a gate fails and has no small fix, record the numbers here, set the status to REJECTED and keep Box3D.

## Phases

1. Patched Box3D against bbox3d with several threads, outside the engine. Stop here if the gain is below 10%.
2. The bridge, then AC-1 and AC-2.
3. The full measurements and ARM.

## Decisions

- 2027-01-01. The browser keeps Box3D, because bbox3d was slower there.
