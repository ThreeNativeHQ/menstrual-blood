# PRD-051 — A large world loads around the player

**Status:** NOT STARTED
**Release:** [v0.3.0](../../releases/v0.3.0.md)
**Priority:** P2 — a game must hold its whole world in memory, and no sample shows another way (AC-1, AC-3).
**Complexity:** 5 (MEDIUM)
**Owner:** João
**Depends on:** PRD-049
**Lane:** Opus 5.6 high: it decides what the player sees while it moves. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

**Unity has no built-in world streaming for GameObjects.** Its games divide the world into parts and load them by distance, with `Addressables` or additive scenes. So this PRD adds no engine API. It makes one script with the Unity API only, proves it on a large world, and fixes what the engine does too slowly.

Scenes are not the right part here. A scene of this engine is a function in the code (`registerScene` in `src/core/scene.blood`). It runs in one frame and has no file. A cell must be data.

What other engines learned. Behavior only, no code:

| Idea | Source | Here |
|---|---|---|
| Square cells in a ring around the player | `threenative-engine` world cells, Unreal World Partition | Yes |
| A cell leaves one ring later than it enters, so a player on a border causes no repeated loads | `threenative-engine` | Yes |
| The center of the ring leads the player by its speed × 1.5 s, and a teleport resets it | `threenative-engine`. Unreal also uses the speed | Yes |
| The nearest cell first, at most 4 cells at once | Unreal (`wp.Runtime.MaxLoadingStreamingCells`) | Yes |
| The distance to the nearest missing cell ÷ the loading distance says how late the streaming is. Below 0.25 is critical | Unreal (`wp.Runtime.BlockOnSlowStreamingRatio`) | Yes, as a number that the test reads |
| Stop the game until a late cell arrives | Unreal, for cells that ask for it | No. A browser cannot wait. A critical ratio raises `backgroundLoadingPriority` to `High` |
| Models shared by many cells are in memory one time | `threenative-engine` | Yes, from the counts of PRD-049 |
| Simple far copies of whole cells | Unreal HLOD. `threenative-engine` tried far impostors and rejected them: hiding the far trees made its frame slower | No. Measure first |

## Solution

1. **Cell files.** `assets/Addressables/world/<x>_<z>.json` holds a list of address, position, rotation and scale. `JsonUtility` reads it. The ground of a cell is a model in the same list. A short script, `tools/world-cells`, divides one list of placements into cell files.
2. **`WorldStreamer.blood`**, an ordinary `MonoBehaviour` in `examples/world/`, with public fields `target`, `cellSize`, `ring` and `leadSeconds`. It uses `Addressables.LoadAssetAsync` for the cell and its models, `Object.InstantiateAsync` with positions and rotations for the objects, and `Destroy` and `Release` when the cell leaves.
3. Removing a cell also takes time. Spread `Destroy` over frames with the same number of objects that one frame can add.
4. **Near ground first.** The ground model of a cell loads before its other objects, so that the player does not fall.
5. **Engine work follows the measurement.** Profile the flight. Fix the largest cost in the engine, for example objects that enter and leave an instancing group. Do not add a fix without a measured cost.

**The test world:** 1 km × 1 km, 256 cells of 64 m, 50,000 objects from 20 models with textures. The script of the test makes it with a fixed seed, so the repository holds no large files. With `ring` 2, 25 cells are in memory.

## Non-Goals

- The `Terrain` class. The roadmap has it after v1.
- Far copies of cells, a fade for new objects, layers of the world, an editor, a moving origin for worlds above 10 km, and multiplayer.
- A new engine type. If the script proves that one is necessary, João decides about it.

## Acceptance Criteria

- [ ] AC-1 [local]: A flight of 1 km at 60 m/s shows no frame in which the cell of the player or one of its 8 neighbors is missing, in the browser and on Linux. — proof: `node test/world-streaming.mjs` — Evidence: pending.
- [ ] AC-2 [local]: In the same flight at 1280 × 720 on the RTX 2080, the p95 frame time is at most 16.7 ms and the longest frame is at most 33 ms, on both hosts, in three runs. — proof: `tools/gpu-lock node test/world-streaming.mjs` — Evidence: pending.
- [ ] AC-3 [local]: After three laps, the memory and the count of GPU objects are within 5% of the values after lap 1. At most 49 cells are in memory at any time. — proof: `node test/world-streaming.mjs` — Evidence: pending.
- [ ] AC-4 [local]: At five stops, the picture is equal to the picture of the same cells loaded at once: 99.9% of the pixels within 2 levels. — proof: `tools/gpu-lock -s node test/world-streaming.mjs` — Evidence: pending.
- [ ] AC-5 [local]: After a teleport of 700 m, the ground under the player is there before its other objects, and the ring is complete in at most 3 s. — proof: `node test/world-streaming.mjs` — Evidence: pending.

## Blocked on

- The same flight on a real phone — unblocked by João with a device.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| World streaming | `examples/world` → `WorldStreamer.Update` → `Addressables` and `Object.InstantiateAsync` | Added as a sample script, no engine API | AC-1 to AC-5 |

## Execution Phases

#### Phase 1: The world and the script

**Status:** NOT STARTED
**Files:** examples/world/, tools/world-cells, test/world-streaming.mjs, test/world-streaming/
**Implementation:** Make the world with the fixed seed. Write the test with the control that must fail: `leadSeconds` 0 and `ring` 1 at 240 m/s must show missing cells. Then write the script.

- [ ] The player moves through a complete world. — proof: `node test/world-streaming.mjs` — covers AC-1, AC-3, AC-4, AC-5.

#### Phase 2: Smooth frames

**Status:** NOT STARTED
**Files:** the engine files that the profile names, listed here before the change
**Implementation:** Record the frame times and the profile of phase 1 here. Remove the largest cost, measure again in alternating pairs, and stop when AC-2 passes.

- [ ] The flight is smooth on both hosts. — proof: `tools/gpu-lock node test/world-streaming.mjs` — covers AC-2.

#### Phase 3: The guide

**Status:** NOT STARTED
**Files:** docs/guide.md, tools/cli/AGENTS.md
**Implementation:** One section: when a game needs this, how to make the cells, and how to choose `cellSize` and `ring`.

- [ ] A game made with `engine new` runs the script after the steps of the guide. — proof: `node test/world-streaming.mjs`.
