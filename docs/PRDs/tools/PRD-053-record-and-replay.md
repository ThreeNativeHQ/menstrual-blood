# PRD-053 — Record a game session and play it again

**Status:** NOT STARTED
**Release:** [v0.4.0](../../releases/v0.4.0.md)
**Priority:** P2 — a bug that a player finds by hand cannot be repeated today (AC-1, AC-3).
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** [PRD-052](PRD-052-stricter-game-tests.md) for the state hash and the long repeat test. Pull request 17 changes `src/input/input.blood` and must be merged first.
**Lane:** Opus 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

Read in the code on 2027-01-01:

| Fact | Source |
|---|---|
| The host calls `Player.frame(time)` one time for each frame. The engine computes the frame time from it | `src/player.blood` |
| Keys, pointer, touch, wheel, gamepad and focus arrive as host records in one list, which `inputFrame` reads | `src/input/input.blood:277` |
| `Random` starts from seed 0 in each run. ThreeBlood gets its own seed from the host: `STRESS_SEED`, or a new one | `src/math/random.blood`, `host/blood/main.blood:75` of ThreeBlood |
| `Time.realtimeSinceStartup` reads the system clock inside a frame on Linux | `src/scripting/time.blood:72` |
| Ten runs of a test with physics and a key ended with equal positions, bit for bit | [PRD-040](../done/PRD-040-engine-test.md), AC-4 |
| `engine test` plays scripted keys again for its pictures. It cannot play what a person did | `tools/cli/test` |

So a session is a small set of inputs: the start values, and for each frame its time and its host records.

## Solution

1. **Record.** `engine run --record <file>` plays the game in its window and writes a file. The head has a format version, the build id, the canvas size, the seed and the saved `PlayerPrefs`. Each frame adds its time, its input records, each change of the canvas size, and the state hash every 60 frames. The file grows during the game, so a crash leaves all frames up to the last write.
2. **Replay.** `engine replay <file>` gives the same time and records to the same functions, and ignores the real input. It exits 1 on an error, an exception or a failed assertion in the log.
3. **Same state.** If the build id is equal, the replay also compares the state hashes and prints the first range of 60 frames that differs. If the build changed, a difference is normal and is not an error.
4. **Clock.** While a game records or replays, `Time.realtimeSinceStartup` gives the recorded time of the frame.
5. **Tests.** `engine test` also plays each `tests/*.replay` file as a test with the rules of step 2. This makes a bug report a regression test.
6. **Go to a frame.** `engine replay <file> --at <frame>` plays to that frame as fast as possible and then stops the game clock, with the picture in the window. To go back, start again with a smaller number: there are no snapshots of the world.
7. **Take control.** `--play` with `--at` gives the real input and clock to the game from that frame on.

Risks:

- Some results come from outside the frame: network, microphone, system date, files and reads from the graphics card. A replay cannot repeat them. Name these limits in the guide. The state hash shows when one of them changed the game.
- Loading can take a different number of frames. Count the recorded frames from the first frame after `assetsPending`.
- The file holds the text that a player types, and `PlayerPrefs`. Say this in the guide and in the command output.
- A game without `--record` must pay nothing in a frame.

## Non-Goals

- Recording in the browser, on a phone, or in a released game.
- Snapshots of the world, and a replay in the reverse direction.
- Network play, rollback, and a file that stays valid for each later engine version. Another format version gives a clear error.

## Acceptance Criteria

- [ ] AC-1 [local]: A recorded session of 3,600 frames of the sample game, with keys, mouse and a gamepad, gives equal state hashes in ten replays. — proof: `node test/replay.mjs` — Evidence: pending.
- [ ] AC-2 [local]: A replay with one removed key record reports the first range that differs and exits 1. — proof: `node test/replay.mjs` — Evidence: pending.
- [ ] AC-3 [local]: A game that stops with a null object leaves a file, and its replay stops with the same message in the same frame. — proof: `node test/replay.mjs` — Evidence: pending.
- [ ] AC-4 [local]: `engine test` plays a file in `tests/`: it fails with the bug and passes after the fix of the game. — proof: `node test/cli.mjs test replay` — Evidence: pending.
- [ ] AC-5 [local]: `--at 1800` shows the picture that the recorded game had at frame 1,800, with at least 99% of the pixels within 8 levels. — proof: `node test/replay.mjs` — Evidence: pending.
- [ ] AC-6 [local]: With `--at 1800 --play`, a new key moves the player after frame 1,800, and the recorded keys after that frame do nothing. — proof: `node test/replay.mjs` — Evidence: pending.
- [ ] AC-7 [local]: Without `--record`, a frame makes no new allocation and no file access, and the case `updates` loses at most 1% in three pairs. — proof: `node test/replay.mjs` and `tools/speed-gate blood updates` under `tools/gpu-lock` — Evidence: pending.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Record | `engine run --record` → `Player.frame` and `inputFrame` → `tools/platform` writes the file | Added | AC-1, AC-3 |
| Replay | `engine replay` → the same two functions, fed from the file | One source of records for each frame: host or file | AC-1, AC-2 |
| Regression test | `engine test` → `tools/cli/test` → the replay | Added beside the Blood tests | AC-4 |

## Decisions

- 2027-01-01 (João): build record and replay after PRD-052.
- 2027-01-01 (engineering): store the host records, not the `Input` values. Then the whole input code runs again in a replay, and a bug in it is repeated too.
- 2027-01-01 (engineering): no world snapshots. A fast replay from the start needs no second copy of each system. Decide this again if going to a frame in a session of 10 minutes takes more than 60 seconds.

## Execution Phases

#### Phase 1: The same session again

**Status:** NOT STARTED
**Files:** src/scripting/replay.blood (new), src/player.blood, src/input/input.blood, src/scripting/time.blood, tools/platform/bridge.c, tools/platform/platform.blood, tools/cli/engine, test/replay.mjs (new), test/replay/ (new)
**Implementation:** Write the failing test. Move the state hash of PRD-052 into the engine. Add the file, then the second source of records. Use state slot 53.

- [ ] A replay gives the state of the recorded game. — proof: `node test/replay.mjs` — covers AC-1, AC-2, AC-3, AC-7.

#### Phase 2: A bug report becomes a test

**Status:** NOT STARTED
**Files:** tools/cli/test, tools/cli/AGENTS.md, test/cli.mjs, docs/guide.md
**Implementation:** Play the files after the Blood tests, each in its own process. Write the limits into the guide.

- [ ] `engine test` plays recorded files. — proof: `node test/cli.mjs test replay` — covers AC-4.

#### Phase 3: Go to a frame and take control

**Status:** NOT STARTED
**Files:** src/scripting/replay.blood, tools/cli/engine, test/replay.mjs, docs/guide.md
**Implementation:** Skip the wait for the display until the chosen frame. At the change to real input, release each key that the recording still holds. Record the time to frame 36,000 here.

- [ ] A developer stops before the bug and plays on. — proof: `node test/replay.mjs` — covers AC-5, AC-6.
