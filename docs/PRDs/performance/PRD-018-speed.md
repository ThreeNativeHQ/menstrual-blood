# PRD-018 — Speed gate against the Unity release player

**Status:** PARTIAL
**Release:** [v1.0.0](../../releases/v1.0.0.md)
**Blocker:** `transforms1` misses its limit by 7%, and three Unity cases have runs more than 5% apart.
**Priority:** P0 — Performance is half of the goal.
**Complexity:** 6 (MEDIUM)
**Owner:** João
**Depends on:** PRD-001
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

ThreeBlood has a stress scene and a gate tool (`tools/stress-gate.py`) with a quiet-machine rule. Unity has no arm yet, and other PRDs need Unity CPU times for their limits.

## Solution

- `rivals/unity/`: a Unity project made by script, and one command that builds a Linux IL2CPP release player (Mono when IL2CPP is not installed, and then say so) and runs one named case. It writes frame time, CPU main thread, render thread and GPU time, p50 and p95, as JSON.
- Micro cases for the other PRDs: 10,000 moving transforms at depth 1 and 8, 10,000 `Update` calls, 10,000 moving cubes, 1,000 falling boxes, 120 animated characters, 100,000 particles, 300 agents.
- The stress scene in Unity: 4,000 trees, 6,000 rocks, 120 houses, 600 props, 120 walking humanoids, one sun with four shadow cascades. Use the public assets of `.tools/threeblood/examples/stress/assets` with GPU instancing, the best settings a Unity developer would use.
- Then the same scene in Blood on this API, when PRD-007 and PRD-011 are merged.

**Files this lane owns:** `rivals/unity/`, `examples/stress/`, `tools/speed-gate`, `docs/performance/`, `test/speed.mjs`

## Acceptance Criteria

- [ ] AC-1 [local] One command builds the release player and runs each micro case. Three runs differ by at most 5% on a quiet machine. — proof: `tools/speed-gate unity --all` — Evidence: The command builds the player and runs each case. 2026-12-30: `tools/speed-gate check` accepts seven of the ten cases. Three runs are more than 5% apart in `boxes` (12.5%), `cubes` (23.5%) and `particles` (14.8%), at a load of 2.5 to 7. João ended the repeats on 2026-12-30.
- [x] AC-2 [local] `docs/performance/README.md` has a table with the Unity numbers of each case, the settings, the machine and the load. — proof: `tools/speed-gate --table` — Evidence: 2026-12-30. [The table](../../performance/README.md) has each case with the settings, the machine and the load. It marks the three cases of AC-1 that are not valid.
- [x] AC-3 [local] The Unity stress scene matches the ThreeBlood stress picture in content: same objects, camera path and shadow setup. — proof: `tools/speed-gate unity stress --picture` — Evidence: 2026-12-29, built 4,000 trees, 6,000 rocks, 120 houses, 600 props and 120 walkers with the random state 1380539740 of the source scene. At t = 10 s the orbit picture has 99.0% of its pixels within 32 levels of ThreeBlood (87.4% within 8), the close picture 99.2% (82.2% within 8). [Side by side](../../performance/stress-compare.png): the light models differ, the objects, places, poses and shadows do not.
- [x] AC-4 [local] The Blood stress scene has more frames per second than the Unity release player at 1280×720, three valid runs each. — proof: `tools/speed-gate --round` — Evidence: Official rounds on the quiet desktop, 2026-12-30, three valid runs each: frame p50 / p95 1.471 / 1.739 ms here, 2.081 / 2.399 ms in Unity, 2.602 / 3.155 ms in Godot. 1.4 times the frames per second of Unity. The 2× goal is PRD-026 AC-5.
- [ ] AC-5 [local] 10,000 moving transforms take at most half the time of the Unity IL2CPP player at depth 1 and 8. On 2026-12-29 this engine took 0.136 and 0.210 ms in Wasm, Unity IL2CPP 0.174 and 0.320 ms, Unity Mono 0.347 and 0.490 ms. PRD-003 and PRD-020 passed against Mono only. — proof: `tools/speed-gate --round transforms` — Evidence: 2026-12-30, valid runs: depth 8 0.127 ms, Unity IL2CPP 0.320 ms (2.5×, passes). Depth 1 0.096 ms, Unity IL2CPP 0.179 ms (1.87×, misses the limit of 0.089 ms by 7%). [The table](../../performance/README.md). Reason: writing the 10,000 root rows is the rest of the cost. A permuted layout of these rows was slower in every pair.

## Decisions

- 2026-12-29 (coordinator): This PRD has no API members, so it has no work list.
- 2026-12-29: The desktop release player is Mono. The Editor on this machine has no Linux IL2CPP module for it (`Variations/linux64_player_nondevelopment_il2cpp` is absent), and this lane does not change the shared Editor.
- 2026-12-29: The headless server player has IL2CPP, so each case without a picture also runs there. That column is the number for a gate that says IL2CPP (PRD-004). The build step links `libncurses.so.6` in `dist-speed/` and passes the system `ld.lld` when the distribution has no `libxml2.so.2`.
- 2026-12-29: The measure tool is `tools/speed-gate`. A run counts when the load was under 8 before it and the GPU under 15% used. Each case runs three times.
- 2026-12-29: The walking mannequin goes into Unity as FBX (`rivals/unity/fbx.py`, Blender at build time). Unity cannot drop the bone Transforms of a mesh that the glTF importer made, and a crowd that keeps them is not the best Unity can do.
- 2026-12-29: Each player runs on the threads of one L3 cache group (`taskset`). Without it, the headless `boxes` p50 moved between 1.06 and 1.41 ms from run to run; with it, 0.93 to 0.98 ms. It also makes the Unity number faster, so the gates of the other PRDs get stricter.
- 2026-12-29 (coordinator): The lane finishes without a quiet PC. Valid sets come later from the same command.
- 2026-12-29: A micro case is defined in `rivals/unity/Assets/Runtime/Cases.cs`. A Blood test that compares with a number builds the same scene and does the same work.

## Execution Phases

#### Phase 1: Unity player and micro cases

**Status:** PARTIAL
**Implementation:** Build command, measuring script and the micro cases.

- [ ] The table has all micro cases — covers AC-1, AC-2.

#### Phase 2: Stress scene in Unity

**Status:** DONE
**Implementation:** Scene, camera path and picture.

- [x] The picture has the same content — covers AC-3.

#### Phase 3: The round

**Status:** PARTIAL
**Implementation:** The same scene in Blood, three runs each. Blocked until PRD-007 and PRD-011 are merged.

- [ ] The gate passes — covers AC-4, AC-5.
