# PRD-002 — Language layer: write Blood like C# for Unity

**Status:** DONE
**Priority:** P0 — Every game file and every other test program uses this spelling.
**Complexity:** 9 (HIGH)
**Owner:** João
**Depends on:** PRD-001
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

Blood 0.0.23 has no operator overloads, no function overloads, no inheritance, no `dyn`, no nested types and no property setters. The Unity API uses all of them on every line. ThreeBlood has a build step (`tools/lower/`, copied here) that rewrites property syntax in app files and keeps the error lines right.

## Solution

- Start with small compiler probes in `bench/language/`. Write in its README what Blood can express and what the build step must do.
- Extend `tools/lower/` for game files: bare names of `UnityEngine`, operators on Unity structs (`a + b`, `v * 2`, `q * v`, `==`, `-v`, `+=`), overload choice by argument count and types, nested types (`ParticleSystem.MainModule`), enum flags (`A | B`), numeric literals in `f32` slots, and chained property writes (`transform.position += v`, `transform.position.x` as in C#: reading works, writing a field of a struct property is an error in C#).
- Inherited members: `rigidbody.transform`, `camera.gameObject.name`, `boxCollider.enabled`. A handle of a derived type is accepted where the base type is expected.
- Generic calls: `GetComponent<T>()`, `AddComponent<T>()`, `Instantiate(prefab)` return the type `T`.
- The spelling of a script: a struct with public fields and the methods `Awake`, `Start`, `Update` and so on, without a registration call by the author. The build step writes what PRD-004 needs to call it.
- The spelling of `out`, `ref`, `null`, `as`, `is`, `yield return` and lambdas. Choose the form nearest to C# that Blood parses.
- Errors of the build step name the line and the column of the game file and the Unity member.

**Files this lane owns:** `tools/lower/`, `tools/workspace`, `bench/language/`, `test/language.mjs`, `test/language/`, `docs/language.md`

**Not in this PRD:** Full C# support. Only what a Unity game script needs.

## Acceptance Criteria

- [x] AC-1 [local] A test game file with each spelling of the API rules table builds and gives the values that the same C# file gives in Unity. — proof: `node test/language.mjs` — Evidence: 26 Wasm results matched the Editor across the original game and tutorial twins, including the first Update with the measured frame delta.
- [x] AC-2 [local] `docs/language.md` has one table with C# and Blood side by side for every construct above, each with a test. — proof: `node test/language.mjs` — Evidence: 35 spelling rows tie the game and diagnostic cases to the compiler probes.
- [x] AC-3 [local] Ten wrong game files give an error with the right line, column and member name. — proof: `node test/language.mjs` — Evidence: 10 separate invalid files reported the expected source line, column and member. Two tutorial edits also produced the original source excerpt after a multiline rewrite, including a compiler type error.
- [x] AC-4 [local] The build step adds at most 1 s to a build of a game with 3,000 lines, and the rewritten code makes no allocation and no copy that hand-written calls do not make. — proof: `node test/language.mjs` — Evidence: After merging bb75d96, 3,000 lines took 552.3 ms at load 4.61 / 3.91 / 6.78 and 549.8 ms with FORCE_COLOR=1 at load 6.06 / 4.25 / 6.86 under the exclusive lock. Update passed the zero allocation and buffer copy budget. The direct call sequence matched and memory stayed flat over 10,000 calls.
- [x] AC-5 [local] The API rules table in docs/releases/v1.0.0.md has the final spelling of scripts, `out` and `null`. — proof: `grep -c 'PRD-002 fixes' docs/releases/v1.0.0.md` — Evidence: Zero placeholders. The table gives the script, initialized mut parameter and null spellings.

## Decisions

- Round 2 adopted PRD-003's published `registerComponent(typeId, stride, dropRow, cloneRow)` contract. Release consumes the owned fields exactly once. Clone builds independent values in an empty destination. Register direct object and script offsets through `registerReference`. The earlier request for separate hooks is superseded.
- Keep lists in the column. Views carry a component handle and resolve the current row for each operation. The tutorial checks indexed writes through a second handle, reads, push, length and iteration. Iterating GameObject handles passed a zero allocation and buffer copy budget. Cloning and destroying the two owning script types for 10,000 cycles did not grow Wasm memory.
- Use `FooStatics` for shared field defaults in slot 2, namespace constants for fixed values and `= null` for empty object and script references. The [tutorial game](../../../test/language/tutorial/game/scripts.blood) and [Editor twins](../../../test/language/tutorial/unity/Tutorial.cs) exercise the player, chasing enemy with Health, coin, spawner, score manager and follow camera. The driver supplies input and calls the trigger directly. Collision detection and scheduling are outside this test.
- Both color modes passed after merging main. All seven coordinator probes built under FORCE_COLOR=1. The diagnostic regression caught an excerpt from line 59 instead of 61 after lowering a multiline call. The compiler report now uses the mapped source line for both the location and excerpt.

- The [language table](../../language.md) records the choices. The [probes](../../../bench/language/README.md) use reachable functions. Blood rejected a plain `v + v` on a Copy struct with invalid_operator and `v.position().x = 2.0` with invalid_place.
- Use the checked-in public inventory for base classes. Keep the PRD-003 contract of Transform 1, component IDs from 16 and eight-byte stride units. Generate a Copy script handle, typed field accesses and direct callback entries. PRD-004 drives scheduling and resumes coroutines.
- The language test uses stand-ins for parallel engine work. Clock input comes from the actual Editor update. The test covers syntax and dispatch, without claiming engine physics or lifecycle parity.
- Keep compiled lowerers in the checkout's ignored .blood folder. Shared .tools remains read-only.

## Execution Phases

#### Phase 1: Probes and decisions

**Status:** DONE
**Implementation:** Probe the compiler, fix the spelling of each construct, write `docs/language.md`.

- [x] Each construct has a decision with a probe — covers AC-2. One positive and 19 negative compiler cases passed.

#### Phase 2: Names, operators, overloads, inheritance

**Status:** DONE
**Implementation:** The rewrite step with its tests. Use small stand-in structs and handles in `test/language/`, because PRD-003 and PRD-005 run at the same time.

- [x] Values equal the C# file — covers AC-1, AC-3. All 26 comparisons and 12 diagnostics passed.

#### Phase 3: Scripts and generic calls

**Status:** DONE
**Implementation:** The script spelling and the generated glue. Agree on the glue with PRD-003: `src/core/component.blood` there has the registration function.

- [x] A script file builds — covers AC-1, AC-4, AC-5. Mover registered, ran Awake, Start and Update and returned speed 8 through a second handle.
