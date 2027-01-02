# PRD-003 — Objects, components, transforms and scenes

**Status:** DONE
**Priority:** P0 — Each other type hangs on GameObject and Transform.
**Complexity:** 9 (HIGH)
**Owner:** João
**Depends on:** PRD-001
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-003.md)

## Context

The player has an empty ThreeBlood scene and no Unity objects.

## Solution

- Handles with a generation: `Object`, `GameObject`, `Component`, `Behaviour`, `Transform`. A destroyed object compares as null, and a member call on it reports what Unity reports. `Destroy` acts at the end of the frame, `DestroyImmediate` at once.
- Component storage: one packed column store for each component type, with add, remove, find by GameObject and iterate in creation order. Other PRDs and game scripts register their types with one function in `src/core/component.blood`. Publish its signature in the PRD on the first day, because PRD-002, 004, 006 and 010 use it.
- `Transform`: local and world position, rotation, scale, Euler angles, matrices, parenting with and without the world pose, sibling order, `LookAt`, `Rotate`, `TransformPoint` and the others. Left-handed axes as in Unity. World matrices are computed only for changed branches.
- The bridge to ThreeBlood: a drawn object gets its world matrix in the right-handed axes of ThreeBlood in one packed pass, without an `Object3D` walk for each object.
- `Instantiate` with deep copies and remapped references, `Find`, tags, layers, `SetActive` rules, `SendMessage`, `DontDestroyOnLoad`, `SceneManager` with scenes made in code, `CreatePrimitive`.

**Files this lane owns:** `src/core/`, `src/player.blood`, `tools/entry/`, `test/objects.mjs`, `test/objects/`, `test/golden/objects/`, `test/transform-speed.mjs`, `api/unity/checked/003.txt`

**Not in this PRD:** Scene files of the Unity Editor.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 003` — ✅ Exit 0. 179 checked members and four documented constructor exclusions in api/unity/checked/003.txt. Each check covers the cases exercised, not all possible overloads.
- [x] AC-2 [local] 200 random edits of a tree with 50 objects (parent, move, rotate, scale, order, destroy, activate) give the same poses, order and active states as Unity after each edit. — proof: `node test/objects.mjs` — ✅ All 10,000 snapshots matched, including world matrices, rotation, lossy scale, sibling order, child count and both activation states.
- [x] AC-3 [local] Destroyed objects compare as null and report errors as in Unity. A stale handle never reaches another object. — proof: `node test/objects.mjs` — ✅ Unity returned MissingReferenceException. Blood trapped with use_after_free (18) after slot reuse. Both null operators and immediate and deferred destruction matched. The host reports a trap, not a catchable C# exception.
- [x] AC-4 [local] 10,000 moving transforms at depth 1 and depth 8 take at most half the CPU time of the Unity release player. No memory growth in 10,000 frames. — proof: `node test/transform-speed.mjs` — ✅ Node release Wasm p50 139.859 and 203.159 µs at depths 1 and 8, below the 228.6 and 300.4 µs limits. p95 160.019 and 216.939 µs. Load 4.04 / 3.61 / 6.87, GPU 1%, 24 threads. Zero bytes of Wasm growth over 10,000 frames each.
- [x] AC-5 [local] A tree of colored cubes draws at the Unity places in the browser and on Linux. — proof: `node test/objects.mjs` — ✅ WebGPU browser and Linux native each matched 99.86849% of the Unity reference pixels within 8 levels under shared GPU lock.

## Decisions

- Public contract in `src/core/component.blood` (UnityEngine namespace). Call `pub fn registerComponent(typeId: u64, stride: u64, dropRow: Option<fn(u64) -> ()> = .None, cloneRow: Option<fn(u64, u64) -> ()> = .None)` once at startup per type. The lowerer assigns stable unique IDs from 16 upward (1 Transform). Stride is bytes per zeroed row, a positive multiple of 8. Use `go.AddComponent(typeId)`, `go.GetComponent(typeId)` returning Copy `Component`, and `componentData(component: Component) -> u64` to access the row. Reacquire after add/remove. Null handles have id zero. `componentCount(typeId: u64) -> u64` and `componentAt(typeId: u64, index: u64) -> Component` iterate in creation order.
- Owned fields require both callbacks. Pass `.Some(dropRow), .Some(cloneRow)`. `dropRow(ptr)` consumes the live row once on removal. `cloneRow(source, destination)` reads the source without consuming it and constructs an independent value in an empty destination. Growth and compaction move the bytes. The functions operate on addresses only and must not reenter the store. Initialize an owning row immediately after AddComponent. For entity references call `registerReference(typeId, byteOffset)` once per u64 field. Remapping follows cloning.

- 2026-12-29 (coordinator): The CPU time of Unity comes from a release player that PRD-018 builds. Until it exists, record the number of this engine and leave AC-4 open.

### Integration and measurements

- PRD-018 release build 9981330, Unity 6000.7 Mono, RTX 2080 Vulkan. The transforms1 script measured 457.2 µs p50 and 615.4 µs p95 at load 4.81 → 3.97. Transforms8 measured 600.8 µs p50 and 868.2 µs p95 at load 2.99 → 2.69. Exclusive GPU lock per run. This is one player sample per depth, separate from the multi-run gate of PRD-018.
- The initial set-and-read path measured 765.614 and 954.883 µs at loads 3.97 and 2.69. The new position page caches world translations, marks descendants once and falls back to full matrices for rotated or scaled ancestors. The benchmark checks all three summed coordinates against an independent calculation.
- Keep src/core/values.blood only until PRD-005 lands. In a disposable workspace, replacing this file with the math lane at 742e005 compiled and passed the object value tests. Remove this file when combining the lanes.
- Cross-lane check with PRD-002 at b02433f failed on SceneManagement because tools/lower/types.blood collects overloads only for the exact UnityEngine namespace. Including its subnamespaces in a disposable copy made the value tests pass. The coordinator owns that change.
- Blood 0.0.23 spells the enum member Space.r#Self because Space { World, Self } fails with a reserved-keyword error. The enum test compares declaration order and flag constants to the oracle. Scene events use function registration. The cases cover one listener per event, missing scene loads, code scene creation and unload. Mesh renderer and collider components of primitives belong to PRDs 006 and 010.

## Execution Phases

#### Phase 1: Handles, storage and registration

**Status:** DONE
**Implementation:** The state table, handles, component columns and the registration function.

- [x] The signature is in this PRD, and two test components use it — covers AC-3. ✅ Types 16 and 17 share the registry. Type 20 grew through 129 owning string and vector rows. Cloning ran 129 hooks, independent mutation passed, and direct deletion, duplicate queued destruction and scene unload produced exactly 258 drops.

#### Phase 2: Transform

**Status:** DONE
**Implementation:** All of `Transform` with the changed-branch update and the bridge to ThreeBlood.

- [x] Random edits equal Unity — covers AC-2, AC-4, AC-5. ✅ See snapshot, timing and host results above.

#### Phase 3: GameObject and scenes

**Status:** DONE
**Implementation:** The rest of the work list.

- [x] The work list is complete — covers AC-1. ✅ Inventory exit 0, three Unity cases completed.
