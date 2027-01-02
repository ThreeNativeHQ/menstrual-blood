# PRD-020 — Object core speed: destroy, rotate, look up

**Status:** DONE
**Priority:** P0 — Each other part runs on this store.
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** PRD-003
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

PRD-003 made position changes fast: 10,000 moves take 0.14 ms, Unity takes 0.46 ms. The coordinator then measured the other daily operations in Node (`bench/objects/`, load 9 to 12, 24 threads):

| Operation | Time |
|---|---:|
| Destroy 10,000 objects in one frame | 1,575.8 ms |
| Set and read 10,000 rotations | 1.24 ms |
| Spawn and destroy 200 objects with 10,000 alive | 1.48 ms |
| 10,000 times `transform` and `gameObject` | 0.80 ms |

`destroy` moves all later rows of a column for each object, renumbers their slots, and searches the list of root objects. `world().edit` copies the whole `World` value in and out for each call.

## Solution

- Destroy in one pass: mark the rows, then compact each touched column once at the end of the frame. Iteration stays in creation order. `DestroyImmediate` and later reads in the same frame see the object as gone.
- Remove from a list of children without a search over all root objects.
- Keep rotation, scale and the world matrix as near to the transform row as the position is now. No copy of the store for one read or write.
- `transform`, `gameObject` and `GetComponent` as one load after the check of the handle.
- Keep the public contract of PRD-003: registration, hooks, handles, callback order. Other lanes build on it now.

**Files this lane owns:** `src/core/`, `bench/objects/`, `test/object-speed.mjs`

## Acceptance Criteria

- [x] AC-1 [local] Unity release player numbers for the four operations, measured on this machine with the player of PRD-018. — proof: `test/object-speed.mjs` — Evidence: 6000.7.0f1 Linux Mono release, four measured cases below.
- [x] AC-2 [local] Each of the four operations takes at most half the CPU time of the Unity release player. Destroying twice as many objects takes at most 2.5 times as long. — proof: `node test/object-speed.mjs` — Evidence: All four medians below half. Destroy 10k/20k took 0.9441/1.9691 ms (2.086×) at load 3.57/6.84/7.80.
- [x] AC-3 [local] The results of PRD-003 stay: `node test/objects.mjs` and `node test/transform-speed.mjs` pass with unchanged limits. — proof: both tests — Evidence: 200 edits × 50 objects, 99.86849% pixel match on both hosts. Depth 1 and 8 medians 136.079 and 210.139 µs at load 3.50/6.01/7.39, GPU 4%, zero growth.
- [x] AC-4 [local] 10,000 frames that spawn and destroy 200 objects do not grow the memory. — proof: `node test/object-speed.mjs` — Evidence: 10,000 live after two million replacements, 21,102,592 Wasm bytes before and after.

## Decisions

Use medians in milliseconds, as in PRD-003. Hold the exclusive GPU lock on this 24-thread desktop. The two read cases check identity and a unit quaternion with alternating y = ±0.6 and w = 0.8. Unity reported 10,000 matches and a final rotation sum of −6000.584. The Wasm test checks both signs.

| Case | Unity p50 | Unity p95 | Unity load 1/5/15 | Wasm p50 | Wasm p95 |
|---|---:|---:|---|---:|---:|
| Destroy 10k | 6.3368 | 8.2504 raw | 14.81/10.03/8.82 | 0.9441 | 1.4425 |
| Rotation | 0.3532 | 0.3616 | 6.55/7.89/8.11 | 0.1548 | 0.2691 |
| Churn | 0.3380 | 0.4448 raw | 17.15/10.31/8.90 | 0.0436 | 0.0555 |
| Lookup | 0.1240 | 0.1302 | 5.85/7.69/8.04 | 0.0400 | 0.0497 |

Wasm load 3.57/6.84/7.80. Run speed checks separately from builds. A concurrent build raised rotation to 0.2583 and lookup to 0.0886 at load 6.69/8.06/8.24.

Reproduce with a disposable archive of PRD-018 revision 9981330ad09df430b5c7b3dfbec36309b9dc37e6, linking its .tools to the checkout. Copy [ObjectCases.cs](../../../bench/objects/ObjectCases.cs) to rivals/unity/Assets/Runtime. In Bench.cs route Cases.Build(name) to ObjectCases.Build(name) and call ObjectCases.Prepare() just before work.Restart(). Run `xvfb-run -a rivals/unity/build out` and `out/Speed.x86_64 -batchmode -nographics -case CASE -seconds 2 -out "$PWD/CASE.json"` under the lock. Use script p50 for rotate and getc.

For churn and wipe include deferred destruction through the next Update, excluding preparation. Move work.Stop() and script.Add(work.Elapsed.TotalMilliseconds) to just before var now in Update inside `if (measuring && work.IsRunning)`. Rebuild and run idle, churn and wipe. Subtract idle p50 (0.0092 at load 18.29/10.41/8.92) from script p50 (0.3472 and 6.3460). Timing just the Destroy calls misses the work performed by endFrame on this side.

## Execution Phases

#### Phase 1: Measure

**Status:** DONE
**Implementation:** Unity numbers and the red test.

- [x] Red at load 11.02/8.69/8.35. Rotation 1.964 ms exceeded 0.1766 ms. Original store at load 5.95/7.85/8.10 took 1649.3 ms to destroy, 1.221 ms to rotate, 1.499 ms to churn and 0.635 ms to look up.

#### Phase 2: The store

**Status:** DONE
**Implementation:** Batch destroy, child lists, rotation rows, direct look-ups.

- [x] All three tests passed with the AC-2 through AC-4 results above.
