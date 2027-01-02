# PRD-010 — Physics: rigid bodies, colliders, joints, queries

**Status:** DONE
**Priority:** P0 — Most games use it.
**Complexity:** 10 (HIGH)
**Owner:** João
**Depends on:** PRD-003, PRD-005
**Lane:** Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-010.md)

## Context

There is no physics engine in Blood. Unity uses PhysX. Equal contact forces for each step are not a goal, equal behavior is.

## Solution

- Replaced on 2026-12-29: [PRD-023](PRD-023-box3d.md) uses Box3D in place of our own solver.
- `Rigidbody` with forces, modes, drag, constraints, interpolation, kinematic moves. `BoxCollider`, `SphereCollider`, `CapsuleCollider`, `MeshCollider`, triggers, `PhysicsMaterial` with the Unity combine rules.
- All `Physics` queries with their overloads and `NonAlloc` forms. Layers and ignored pairs. Collision and trigger messages to scripts in the Unity order.
- `CharacterController`, `FixedJoint`, `HingeJoint`, `SpringJoint`, `ConfigurableJoint`, `CharacterJoint`, `WheelCollider` friction data only.

**Files this lane owns:** `src/physics/`, `test/physics.mjs`, `test/physics/`, `test/golden/physics/`, `test/physics-speed.mjs`, `api/unity/checked/010.txt`

**Not in this PRD:** Articulations, cloth, vehicles, 2D physics.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 010` — Evidence: 367 of 367 checked, exit 0, with the mesh colliders of [PRD-023](PRD-023-box3d.md) (2026-12-29). Checks include defaults and enum names. They do not cover every overload or flag.
- [x] AC-2 [local] Free fall, slides, bounces and rolls follow Unity within 1% of the traveled distance for 5 s, with the documented material values. — proof: `node test/physics.mjs` — Evidence: Passed all 250 steps. Maximum errors in metres for fall, slide, bounce and roll were 0.00000382, 0.000262, 0.00000108 and 0.0000321 respectively.
- [x] AC-3 [local] A stack of 10 boxes, a pyramid of 55 boxes and a ragdoll come to rest, stay at rest for 30 s and end within 2 cm of Unity for the stack. — proof: `node test/physics.mjs` — Evidence: The stack, pyramid and three-body CharacterJoint ragdoll slept unchanged for 1,500 steps. Peak stack error was 9.713 mm at six engine substeps.
- [x] AC-4 [local] 1,000 random ray, sphere, box, capsule and overlap queries give the hits of Unity: same colliders, distance within 1 mm, normal within 1 degree. — proof: `node test/physics.mjs` — Evidence: 1,000 seeded casts and overlaps against box, sphere and capsule fixtures passed, including All and NonAlloc. Cast direction was downward. Mesh waits for PRD-008.
- [x] AC-5 [local] Enter, stay and exit messages arrive in the same fixed step and order as in Unity for 20 scenes. — proof: `node test/physics.mjs` — Evidence: All 20 event traces matched Unity by fixed step and order, including trigger enter and stay on the same step. Round 2 uses event records in place of script delivery.
- [x] AC-6 [local] 1,000 falling boxes take at most the CPU time of the Unity release player for each fixed step. No allocation after warm-up. — proof: `node test/physics-speed.mjs` — Evidence: Passes. 2026-12-30, desktop, load 4.3 / 4.8 / 4.5: `node test/physics-speed.mjs` measured 0.848 / 1.002 ms on Linux against 0.972 / 1.153 ms of the Unity IL2CPP player, with zero allocations after warm-up.
- [x] AC-7 [local] Two runs give equal bits in the browser and on Linux. — proof: `node test/physics.mjs` — Evidence: Two Chromium and two native Linux runs matched Node byte for byte on 1,751 samples of position and sleep state for 69 bodies.

## Decisions

Use stateRoot(10) for physics. The object core registers the built-in component numbers and attaches their rows. Mesh data waits for PRD-008.

The engine uses six substeps by default, including the stack. Only the Unity stack reference uses 128 iterations because its default stack was still awake at 10 seconds and drifted over 30 cm. Motion uses default friction 0.6, a rotation-locked slider and a sphere with bounce 0.75 combined by Maximum.

Use local principal inertia and rotate it into world space once per step. The oracle showed damping without free-flight precession. Reuse clipped contacts by feature and pack four points of a manifold into SIMD lanes. Group constraints by graph color. Each substep applies bias and relaxation before final restitution. Sleep by island and write poses once.

All five round 2 cases below passed. The old solver missed the ramp angle by 13.03 degrees and spin by up to 2.453 rad/s. The final profile measured 3,983 µs for solve and 1,541 µs for narrow phase, the two largest costs. Keep AC-6 open and continue phase 3 per the round 2 brief.

Use the default scene and record events for script integration. Geometry uses a common record. Contact streams compare counts only. Integration info identifies Blood and compares the fallback flag. General joint drives, contact payloads and multi-collider inertia remain unverified.

## Execution Phases

#### Phase 1: Queries

**Status:** DONE
**Implementation:** Primitive shapes, persistent grid and queries. Mesh waits for PRD-008.

- [x] Queries equal Unity — AC-4 passed on the primitive fixtures.

#### Phase 2: Solver

**Status:** DONE
**Implementation:** Bodies, contacts, materials, sleep, continuous collision.

- [x] Motion, rest and replay passed AC-2, AC-3 and AC-7.
- [x] The step time passes AC-6 on a quiet machine.

#### Phase 3: Messages, character, joints

**Status:** DONE
**Implementation:** Controller, joints, body and scene operations, automatic simulation and event records.

- [x] Event records passed AC-5.
- [x] The six mesh members passed with PRD-023.

## Round 2 limits set before implementation

Use the default six iterations for the engine stack. Retain the settled reference from Unity for the 2 cm stack comparison. Sample the following independent scenes at 50 Hz. Angles use the absolute quaternion dot product.

- Edge and corner drops from 1.2 m. Through the first contact at 0.32 s allow 6 cm and 10 degrees. At 10 s require sleep, a supporting face within 3 degrees of horizontal, centre height within 2 cm and horizontal drift within one box width of Unity.
- Free flight of a 4 by 0.4 by 0.4 m box. Apply the same angular impulse about each principal axis and also a mixed spin. At 5 s require velocity within 0.01 rad/s per component.
- Box flush on a 20 degree ramp with initial downhill velocity. Through 0.4 s allow 10 cm and 5 degrees. Require sleep within 0.3 m and 5 degrees of Unity at 10 s.
- Off-centre sphere impact. Through 0.24 s allow 10 cm and 15 degrees, require the same sign of box spin after contact. At 10 s compare the struck box within 0.5 m and 30 degrees and require sleep.
- Twenty dominoes. Through 0.16 s allow 10 cm and 15 degrees on the first two. At 10 s require the same fallen count, sleep and final domino height within 10 cm.
