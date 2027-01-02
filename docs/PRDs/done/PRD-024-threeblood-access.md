# PRD-024 — ThreeBlood is always available to a game

**Status:** DONE
**Priority:** P0 — A game must never stop at a hole in the Unity API.
**Complexity:** 5 (MEDIUM)
**Owner:** João
**Depends on:** PRD-006, PRD-007
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João on 2026-12-29: ThreeBlood "should be available always, so the AI can cover holes that the Unity API has". [Charter principle 4](../../../CHARTER.md) has the rule.

Today a game can call `three.*` only if its `package.blood` lists `threeblood`. The scene, the camera and the renderer of the player are private, and most Unity objects do not give out the ThreeBlood object behind them. A game can make a ThreeBlood mesh, but it cannot add it to the picture.

## Solution

- The build adds `threeblood` to every game package, so `three.` and `tsl.` work without any setup.
- One small bridge, and nothing else that Unity does not have: `ThreeBlood.scene()`, `ThreeBlood.renderer()`, and `object3D()` on `GameObject`, `Camera`, `Light` and `Renderer`, `geometry()` on `Mesh`, `node()` on `Material`, `texture()` on `Texture`. `Material.fromNode(material)`, `Mesh.fromGeometry(geometry)` and `Texture.fromTexture(texture)` go the other way.
- A callback before and one after the scene is drawn, so that a game can add its own passes and post processing.
- `docs/threeblood.md`: when to use the bridge, the change of handedness (Unity is left-handed, ThreeBlood is right-handed, the Z axis flips), who owns an object, and five short recipes. Write it for an AI that writes game code.
- Every later PRD that puts a ThreeBlood object behind a Unity type adds it to the bridge.

**Files this lane owns:** `src/bridge.blood`, `docs/threeblood.md`, `examples/bridge/`, `test/bridge.mjs`, `test/bridge/`, and the game package step in `tools/workspace`

## Acceptance Criteria

- [x] AC-1 [local] A game without `threeblood` in its `package.blood` calls `three.*` and `tsl.*`, and builds for the browser and Linux. — proof: `node test/bridge.mjs` — Evidence: `test/bridge/app/package.blood` has no `threeblood`. It builds for the browser and Linux, and calls `three.*` and `tsl.*` in Start, Update and a coroutine.
- [x] AC-2 [local] A ThreeBlood mesh that the game adds to the scene is drawn with a Unity camera, in the right place, together with Unity objects. Depth between both is right. — proof: `node test/bridge.mjs`, with a picture — Evidence: [Unity picture](../../../test/golden/bridge/scene0.png). Both hosts match it at 0.9977, and pixel checks find each object. The red Unity cube cuts into the green three box.
- [x] AC-3 [local] A TSL node material on a Unity `Renderer`, and a post processing pass after the scene, work in both hosts. — proof: `node test/bridge.mjs` — Evidence: `Material.fromNode` against [Unity](../../../test/golden/bridge/scene2.png) 0.9983 in both hosts. The bloom and ACES chain: browser against Linux 1.0, with pixel checks for the halo and the tone mapping.
- [x] AC-4 [local] Destroying a Unity object keeps the bridge safe: the handle that a game still holds draws nothing and does not crash. — proof: `node test/bridge.mjs` — Evidence: scene 1 destroys the objects, then writes to the held handles. It matches Unity at 0.9991 in both hosts.
- [x] AC-5 [local] A game that does not use the bridge has the same frame time and at most 1% more Wasm bytes. — proof: `node test/bridge/cost.mjs` — Evidence: together with PRD-011 against `7788e8b`, Wasm bytes +0.13%. The frame part of that run was stopped (the desktop was needed), so it stands from the branch: against `f0574e3`, Wasm bytes +0.10% (`examples/ring` and `test/render/moving`). Instructions of a frame +0.08%. CPU time was not judged there (load 54 to 64): 5.50 ms before, 5.69 ms after. The last judged run, against `17d9d76` at load 23 on 24 cores: 2.81 ms before, 2.13 ms after.

## Decisions

- `gameObject.object3D()` is its own group, apart from the mesh of the Renderer. A change of mesh does not move what the game added to it.
- `ThreeBlood.renderer()` gives a `std.web.Ref<three.WebGPURenderer>`. ThreeBlood changes a renderer only through `edit`.
- `onBeforeRender` and `onAfterRender` hold one function each, per camera. `ThreeBlood.skipScene()` lets a post processing chain draw the scene itself. Without it the scene is drawn twice.
- `Destroy` takes a node out of the scene and does not dispose it, so a held handle stays safe. One node stays in memory for each object that had `object3D()`.
- `Material.fromNode` draws with the one node, also for the instance that `renderer.material` makes.
- `Mesh.fromGeometry` keeps the geometry and mirrors its bounds. It does not read vertices back into Unity data.
- `Texture.fromTexture` gives a texture that is not readable and has no Unity pixels.
- AC-5 frame time: the gate is instructions of a frame (at most 1% more), because they do not change with the load of the machine. CPU time (at most 5% more) is judged only when the load is below the number of cores.
- A lowering bug that the recipes found is fixed in `tools/lower/rewrite.blood`: `Camera.main.ScreenPointToRay(...)` and `Mathf.Deg2Rad.to_f64()` did not compile.

## Execution Phases

#### Phase 1: Access

**Status:** DONE
**Implementation:** The game package step and the bridge functions.

- [x] A ThreeBlood mesh shows in a Unity scene — covers AC-1, AC-2, AC-4.

#### Phase 2: Materials and passes

**Status:** DONE
**Implementation:** Node materials, the two callbacks, the guide with its recipes.

- [x] The recipes build and their pictures are right — covers AC-3, AC-5.
