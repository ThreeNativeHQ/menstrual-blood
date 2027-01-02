# PRD-004 — Scripts, lifecycle, coroutines and time

**Status:** DONE
**Priority:** P0 — A game is its scripts.
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** PRD-002, PRD-003
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-004.md)

## Context

Objects exist, but no user code runs on them.

## Solution

- The frame of Unity in its documented order: `Awake`, `OnEnable`, `Start`, `FixedUpdate` with the physics step, input, `Update`, coroutines, `LateUpdate`, drawing, `WaitForEndOfFrame`, `OnDisable`, `OnDestroy`. Fixed steps catch up as in Unity.
- Call a script method through its type column: one direct loop for each script type, not one table lookup for each object. A type without `Update` costs nothing.
- Coroutines with `WaitForSeconds`, `WaitForFixedUpdate`, `WaitUntil`, `WaitWhile`, nested coroutines and `StopCoroutine`, in the spelling that PRD-002 fixed. `Invoke` and `InvokeRepeating`.
- `Time` with `timeScale`, `fixedDeltaTime`, `maximumDeltaTime`, `captureDeltaTime`. `UnityEvent`, `ScriptableObject`, `Debug`, `Assert`, `ObjectPool`.
- `tools/lower/` writes the glue for each script type. Change it only for that. PRD-002 is done, so this PRD owns `tools/lower/scripts.blood` now. Lists in script fields have `push`, `len`, index and iteration. Add what games use daily: insert, remove, remove at, contains, index of, clear, sort and count, with the C# names if Blood allows them.
- Run the six tutorial scripts of `test/language/tutorial/` on the real engine instead of the stand-ins.

**Files this lane owns:** `src/scripting/`, `test/scripts.mjs`, `test/scripts/`, `test/golden/scripts/`, `test/scripts-speed.mjs`, `api/unity/checked/004.txt`

**Not in this PRD:** Threads, jobs and Awaitable.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 004` — Exit 0 after integrating 635f810. 158 checked members and 27 individual exclusions in [004.txt](../../../api/unity/checked/004.txt). A check covers the cases exercised, not every overload.
- [x] AC-2 [local] The event log of a scene with 12 scripts (add, disable, destroy, instantiate and parent inside callbacks) equals the Unity log line by line for 120 frames. — proof: `node test/scripts.mjs` — 2,990 ordered entries match the Editor. Twelve initial instances, two additions including a clone, reparenting, component and GameObject activation changes, both destruction paths and 120 frames.
- [x] AC-3 [local] Coroutines and `Invoke` resume in the same frame and order as in Unity, also with `timeScale` 0, 0.5 and 2. — proof: `node test/scripts.mjs` — 5, 13 and 19 ordered entries respectively. The release player also resumed WaitForEndOfFrame in frame zero and YieldInstruction in frame one.
- [x] AC-4 [local] 10,000 scripts with `Update` take at most half the CPU time of the Unity release player (IL2CPP). Frames after warm-up allocate nothing. — proof: `node test/scripts-speed.mjs` — Post-merge, load 10.99/8.20/7.29 under exclusive flock. Unity Linux Server non-development IL2CPP p50/p95 445.30/570.80 µs, Wasm 8.60/11.34 µs. Limit 222.65 µs. Both sums 102,000,000. No allocator calls over 600 instrumented frames after 200 warm-ups. No memory growth in 10,000 timed frames.

## Decisions

1. The CPU case increments an integer field on 10,000 scripts. The first dispatch loop took 909.34 µs against 428.8 µs at load 8.19/8.63/8.43. A direct loop now uses row addresses only for methods restricted to their own numeric fields and a fully active, ordered column. Structural changes and arbitrary calls use the handle path. The speed result applies to the tested case.
2. Blood stores a noncapturing callback, not an IEnumerator. A coroutine is a step function such as `fn Step(b:MonoBehaviour,i:i32) -> YieldInstruction { if i==0 { return yieldReturn(null) }; finishRoutine() }`. Start it with `StartCoroutine(Step)`. A stored closure over a local fails with `unsupported closure`. Store persistent values in script fields. The release check covers the end-of-frame wait because the batch Editor cannot advance that yield.
3. A function name at two sites can produce different Blood function values. `e.AddListener(add)` followed by `e.RemoveListener(add)` originally delivered two calls instead of one. Both sites now use the same generated function value. Persistent listener data can be bound by target and method name. Serialized asset loading belongs to PRD-015.
4. The tutorial game file runs unchanged against real components, clone, transforms, time, statics and script storage. The temporary workspace supplies only missing math, input and character movement operations for PRDs 005, 010 and 012. Twelve tutorial outputs matched. Physics simulation and sampling real input are outside this lane.
5. Scope of the checks includes zero-argument events, a single integer format argument, top-level loop stages, async scene unload, list-backed collection pooling and public clock observations. The oracle tests monotonic wall clocks and positive smoothing, not an exact smoothing curve. Scene transitions still need public core notifications for script teardown and level-time reset. No claim of parity for untested overloads or host features.

## Execution Phases

#### Phase 1: The frame

**Status:** DONE
**Implementation:** Player loop, `MonoBehaviour` and `Time`.

- [x] The event log equals Unity — covers AC-2, AC-4. Browser and Linux background smoke test passed too.

#### Phase 2: Coroutines and the rest

**Status:** DONE
**Implementation:** Coroutines, events, `ScriptableObject`, `Debug`, pools.

- [x] The work list is complete — covers AC-1, AC-3. Timer and API checks passed with the cases and exclusions above.

## The clock inside a frame

`Time.realtimeSinceStartup` moves inside a frame on Linux (`node test/realtime.mjs`, 2026-12-29). In a browser it moves once a frame.

**Open in ThreeBlood:** the web host refuses every Wasm import (`host/web/gpu/app.js`: `if (WebAssembly.Module.imports(module).length) throw Error('Unexpected Wasm import')`), so a module cannot read `performance.now()`. Minimal example:

```blood
pub extern service Clock { fn micros() -> i64 = "host_micros"; }
```

The host must give `host_micros` as `() => BigInt(Math.round(performance.now() * 1000))`, or write that value where the module reads it without an import.
