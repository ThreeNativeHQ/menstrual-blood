# PRD-025 — Every Unity form of a call

**Status:** DONE
**Priority:** P0 — Common calls such as `transform.Rotate(0, 90, 0)` do not build.
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** PRD-003, PRD-004, PRD-005
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

The status chart checks that each call form in Blood exists in Unity. It does not check that each Unity form exists in Blood. So `Transform.Rotate` counts as checked with one of its three kinds of arguments.

The coordinator compared all checked members on 2026-12-29. 104 members have a missing form and no note about it, 172 forms in total:

| PRD | Members with a missing form | Missing forms |
|---|---:|---:|
| 003 Objects | 38 | 82 |
| 004 Scripts | 33 | 50 |
| 005 Math | 18 | 19 |
| 006 Drawing | 10 | 12 |
| 010 Physics | 5 | 9 |

Examples: `Rotate(x, y, z)`, `Rotate(axis, angle)`, `Translate(x, y, z)`, `LookAt(target, worldUp)`, `SetParent(parent)` with its own parameter name, `AddForce(x, y, z)`, `SetFloat(nameID, value)`, `GetComponentInChildren<T>(includeInactive)`, `Instantiate` with a scene. The comparison uses parameter names, so a few of the 172 can be false alarms.

## Solution

- First extend `tools/api-status.mjs`: a member is checked only when every Unity form exists, or when a `differs` or `skip` line names the missing form and its reason. Members with a hole show as "in Blood, not checked". The percentage goes down, and that is right.
- Then add the missing forms, most used first, with a Unity case for each kind of argument.
- Integer literals work where Unity takes a float: `Rotate(0, 90, 0)`.
- Forms with `System.Type` or `IFormatProvider` can stay out with a written reason.
- Lanes that run now get the same rule for their own members.

**Files this lane owns:** `tools/api-status.mjs`, `api/unity/checked/003.txt`, `004.txt`, `005.txt`, `test/forms.mjs`, `test/forms/`, and the added overloads in `src/core/`, `src/scripting/` and `src/math/`. Physics forms go to PRD-023, drawing forms to PRD-006.

## Acceptance Criteria

- [x] AC-1 [local] `tools/api-status.mjs` finds a missing form. The test removes one overload and the tool reports it. — proof: `node test/forms.mjs` — Evidence: passes: without `Vector3.Scale__Vector3` the tool prints `missing form Vector3.Scale(scale:Vector3)`. The same test fails with the old tool.
- [x] AC-2 [local] No checked member of PRD-003, 004 and 005 has a missing form without a written reason. — proof: `node tools/api-status.mjs --check` — Evidence: `--check` exits 0 and PRD-003, 004 and 005 are complete (179, 158 and 754 members). 80 forms have their own `differs` or `skip` line with a reason: 15, 44 and 21.
- [x] AC-3 [local] The added forms give the same values as Unity. — proof: `node test/forms.mjs` — Evidence: Unity matched 270 values and 41 console lines (Unity 6000.7, `test/golden/forms/values.json`).
- [x] AC-4 [local] Integer literals are accepted for float parameters in calls with several forms. — proof: `node test/forms.mjs` — Evidence: passes with `t.Rotate(0, 90, 0)`, `t.Rotate(1.5, -90, 0)`, `t.TransformPoint(1, 2, 3)` and `Debug.Log(5)`.
- [x] AC-5 [local] `node test/language.mjs`, `node test/objects.mjs` and `node test/script-speed.mjs` keep their results. — proof: the three tests — Evidence: `language` and `objects` pass, and `PLAYER=… node test/script-speed.mjs` exited 0 three times in a row on 2026-12-29, Unity 6000.7.0f1 IL2CPP and this engine in turn on a quiet laptop (i5-7300U, load 1 to 2) ([numbers](PRD-021-script-speed.md)).

## Decisions

- A line `differs Class.member(form): reason` or `skip Class.member(form): reason` excuses one form. The form is written as in `api/unity/api.json`, so that a changed API makes the line an error. A member-wide line does not excuse a form.
- `--check` fails for a hole in PRD-003, 004 or 005. In other PRDs a hole only makes the member "not checked", so that a running lane does not break. A lane that closes its forms adds its PRD to that list.
- The comparison uses names and types. Without types, `Translate(translation, relativeTo: Transform)` looks like the form with `relativeTo: Space`.
- The build step picks the `<T>` form of the component and find calls from the type, or from the type of the `out` argument.
- A `List` field of a script goes to an array parameter as a copy. The copy goes back after the call when the call writes to it.
- Measured: `Instantiate(original, scene)` keeps the local position and rotation of the original.
- A script is not an `Object` in this engine, so `Debug.Log` does not take one.
- An `i32` parameter takes a Unity enum that Blood declares as `i32` constants, such as `TextureFormat`. Its default value, when it has one, names the enum, so `GraphicsFormat` does not pass as `RenderTextureFormat`.
- Physics forms are complete on `main`. Drawing forms stay with PRD-006, mesh forms with PRD-008, and texture forms with PRD-009. The status chart shows their members as not checked.

## Execution Phases

#### Phase 1: See the holes

**Status:** DONE
**Implementation:** The check in the status tool.

- [x] The chart shows the true state — covers AC-1.

#### Phase 2: Fill them

**Status:** DONE
**Implementation:** The missing forms and the literals.

- [ ] The list is empty — covers AC-2, AC-3, AC-4, AC-5.
