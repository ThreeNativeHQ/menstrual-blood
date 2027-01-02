# PRD-040 — `engine test` plays a game with keys and proves that it works

**Status:** DONE
**Priority:** P1 — an AI agent can build a game and take a picture of it, but it cannot press a key and check the result (AC-1, AC-2).
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** [PRD-036](PRD-036-project-scaffold.md), done. [PRD-043](PRD-043-engine-check.md), done in PR 7.
**Lane:** branch `engine-test`, Astra 6.3 medium. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João, 2026-12-31: take what works well from `threenative-engine`. Its playtest tool is the best candidate: a test presses keys, waits a number of ticks and checks state and pictures, and a test without evidence fails.

| Fact | Source |
|---|---|
| The Linux player has a capture mode with a fixed clock: `STRESS_MODE=capture`, `STRESS_STEP`, `STRESS_FRAMES` | `host/blood/main.blood` of ThreeBlood |
| Four runs of `examples/ring`, three of 180 frames and one of 60: the three pictures of 180 frames are byte-identical. A run took about 3.5 s. That scene has no physics | run of 2026-12-31 |
| `engine shot` plays without input and has no checks | PRD-036 |
| The engine changes the state of a key in `inputPress` and `inputRelease`, for real key records too | `src/input/input.blood:91` |
| `Application.Quit(exitCode)` ends the Linux process with that code | `src/input/application.blood:171`, `tools/platform/bridge.c` |
| `Assert.IsFalse`, `AreEqual` and `IsNull` all end in `Assert.IsTrue`. A failed assertion only writes a log line | `src/scripting/services.blood:55` |
| The random numbers of a game start from `STRESS_SEED` if it is set, else from the system. So a repeatable run must set it | `host/blood/main.blood:75` of ThreeBlood |
| A coroutine is a function with a step number that returns a `YieldInstruction`. `finishRoutine()` ends it | `src/scripting/timers.blood:70` |

ThreeBlood needs no change.

## Solution

A test is a coroutine in the `tests/` folder of the game, as `[UnityTest]` of the Unity Test Framework is a coroutine:

```blood
namespace my_game

pub fn PlayerJumps(b: MonoBehaviour, step: i32) -> YieldInstruction {
    let player = GameObject.Find("Player")
    match step {
        0 => { InputTestFixture.PressAndRelease(KeyCode.Space); WaitForSeconds.new(0.2) }
        _ => { Assertions.Assert.IsTrue(player.transform.position.y > 1.5, "the player did not jump"); finishRoutine() }
    }
}
```

1. **`engine test [name]`** builds the Linux player one time with `tests/` and plays each test in its own process, so a test cannot change the next one. Each process uses the capture mode with the fixed clock and a fixed `STRESS_SEED`.
2. **Keys.** `InputTestFixture.Press`, `Release` and `PressAndRelease` have the names of the Input System package of Unity and take a `KeyCode`, which includes the mouse buttons. They act at the start of the next frame, as a real key does.
3. **Result.** A test passes when its coroutine ends, at least one assertion ran, and the log has no error, exception or failed assertion. The command prints one line for each test and exits with 1 if one fails.
4. **Time limit.** A test has 30 seconds of game time. The frame limit of the capture mode ends it, and the command reports that the test did not finish.
5. **Picture of a failure.** The runs are repeatable. So the command plays a failed test again up to the frame of the failure and saves `build/tests/<name>.png`.
6. **Pictures at chosen moments.** `ScreenCapture.CaptureScreenshot("door.png")` in a test saves `build/tests/door.png` in the same way: the command plays the test again up to that frame. Outside `engine test` the call does nothing yet.
7. `engine build` and `engine run` leave `tests/` out of the game.

On Linux, `engine test` runs `engine check` first. The test build checks the files in `tests/` and reports errors at their original paths and lines.

The player learns the name of the test from an environment variable, through a new text kind in `tools/platform`.

## Non-Goals

- A random player that presses every key and looks for errors. It can come next, on top of this PRD.
- Tests in the browser, on a phone, with a gamepad or with touch.
- Comparison with a stored picture, and NUnit names such as `Assert.That`.
- Tests of the engine itself. They stay in `test/`.

## Acceptance Criteria

- [x] AC-1 [local]: In a new game, a test that presses a key and checks a position passes, and the command exits with 0. With the movement code removed, the same test fails and the command exits with 1. — proof: `node test/cli.mjs test` — Evidence: The move group passed Move at frame 2 with exit 0. Removing the movement produced exit 1 and “player did not move”.
- [x] AC-2 [local]: These tests fail, each with its own message: no assertion, a logged error, a null object, and no end within the time limit. — proof: `node test/cli.mjs test` — Evidence: The cases group distinguished no assertion, failed assertion, logged error, exception, null and timeout. The pictures group rejected a missing result and a duplicate pass.
- [x] AC-3 [local]: A key from a test gives the same `GetKey`, `GetKeyDown`, `GetKeyUp` and `GetAxis` values in each frame as the recorded key script of Unity. — proof: `node test/input.mjs` with `test/golden/input` — Evidence: all 330 fixture frames matched the Unity recording, including same-frame taps and mouse buttons.
- [x] AC-4 [local]: Ten runs of a test with physics and a key give the same position in the last frame, bit for bit. — proof: `node test/cli.mjs test` — Evidence: The cases group matched all nine position words in ten processes at frame 60, with the player at x = 10.
- [x] AC-5 [local]: A failed test leaves a picture of the frame of the failure. An object that the test shows only in that frame is in the picture. Two `CaptureScreenshot` calls in one test give the pictures of their two frames. — proof: `node test/cli.mjs test` — Evidence: The pictures group found no red cube before the failure. Frame 2 showed the cube and matched the failure PNG byte for byte.
- [x] AC-6 [local]: The web and Linux builds of a game have the same bytes with and without `tests/`. — proof: `node test/cli.mjs test` — Evidence: The linux and web groups compared all 8 and 29 output files respectively. Invalid Blood in tests/ changed no bytes.
- [x] AC-7 [local]: The installed download runs `engine test` in a clean Debian container. — proof: `node test/cli.mjs clean` — Evidence: The Debian 12 slim container installed the archive, ran engine test Smoke on software Vulkan and reported a pass at frame 1. Both installed builds drew.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Play tests | `engine test` → `tools/native/build` → the capture mode of the player | New command beside `engine shot`. Both use the same mode | AC-1, AC-2, AC-5 |
| Keys from a test | `InputTestFixture` → `inputPress` and `inputRelease` | Same functions as real keys | AC-3 |
| Instructions for agents | `tools/cli/AGENTS.md`, "Check your work" | One new line | AC-1 |

## Decisions

- 2026-12-31 (engineering): the engine presses the keys, not the ThreeBlood host. It is the same state that a real key changes, and the work stays in one repository. `test/input.mjs` already covers the path from the window to the key record.
- 2026-12-31 (engineering): tests are Blood, not JSON as in `threenative-engine`. The charter says that developers write pure Blood, and a test can then read each field of a script.
- 2026-12-31 (two sessions): pictures at several moments are a part of this command. `engine shot` stays as it is.
- 2026-12-31 (engineering): a failed test plays again for its picture. This needs no picture code in the player, and it works only because runs are repeatable. If AC-4 fails, decide this point again.

- 2026-12-31 (João asked, two sessions agreed): this engine gets its own `engine test`, and the playtest package of `threenative-engine` is not ported. That package needs Node and Playwright, and the charter and the download need neither. It has about 41,000 lines, and most of its checks read data that only its own engine writes. We take its rules: a test without evidence fails, a check that cannot run fails, and a test counts game time and not real time.
- 2026-12-31 (trial): that package, without changes, opened a built web page of this engine, held a key for 60 frames and saved correct pictures. Without an adapter it had no fixed clock and no game state, and it waited 30 s for the adapter in each run. So it stays an option for a later test in the browser.

## Execution Phases

#### Phase 1: The engine plays a test and knows its result

**Status:** DONE
**Files:** src/input/input.blood, src/scripting/services.blood, src/scripting/testing.blood (new), tools/platform/bridge.c, tools/platform/platform.blood, test/input.mjs, test/testing.mjs (new), test/testing/ (new)
**Implementation:** First run the physics scene of AC-4 in the capture mode of today, because the design needs that result. Then the keys, the count of assertions in `Assert.IsTrue`, and the runner that reads the name of the test. The test app lists its tests by hand in this phase.

- [x] Ten runs with physics and a key end at the same position, bit for bit. — proof: `node test/testing.mjs repeat` — covers the engine part of AC-4. On ThreeBlood 1.6.0, frame 60 matched in all 10 processes for both rigidbodies and the player (x = 10).
- [x] Keys from a test give the values of Unity. — proof: `node test/input.mjs` — covers AC-3. All 330 frames matched for key state and axes.
- [x] A good test ends with code 0. No assertion, a logged error, a null object and no end each end with another code and their own message. — proof: `node test/testing.mjs` — covers the engine part of AC-1 and AC-2. Move exited 0 at frame 2. Empty, Wrong, Error, Exception and Unknown exited 1 at frame 1 with distinct reasons. Timeout exited 1 at frame 1801. Null exited 101 with NullReferenceException.

**Failures before Start.** The first frame stops startup log capture before it calls Start. A game can also retrieve and clear the startup list. For a named test, the Linux logging bridge records the first error, failed assertion or exception from process startup. TestRunner.start checks that record after subscribing to new messages. On ThreeBlood 1.6.0, `node test/testing.mjs` verified EarlyError, EarlyAssert and EarlyException each exited 1 at frame 1 with a distinct reason before the coroutine ran. On 1.5.3 before the fix, EarlyError passed at frame 2 despite the error.

**Handoff to phase 2**

1. In the temporary test build only, include the game's `tests/**/*.blood` in sorted path order. Collect public functions with the signature `(MonoBehaviour, i32) -> YieldInstruction` from the parsed declarations. Generate the equivalent of `findTest` in `test/testing/app/main.blood` with the function name as the match key and a qualified function reference as the value. Reject duplicate names, an empty list and invalid signatures. Generate a dedicated component whose Start calls `TestRunner.start` once with its MonoBehaviour and that lookup. Keep the component alive through the test.
2. Set `ENGINE_TEST` to one name per process (platform text kind 9, up to 512 bytes). Leave it unset for ordinary captures. Set capture mode, freeze 0, step 16.667 ms, seed 40 and a frame cap of 1802 for this probe. The first frame has time zero. Allow for loading frames in games with assets. If the cap runs out without a result, fail even if the host exits zero.
3. Read stderr. Require exit 0 and one `TEST <name> passed frame <n>` line for success. A runner failure exits 1 with the reason in place of `passed`. Preserve the preceding log for details. A null dereference traps before the runner can finish. On Linux it exits 101 with `NullReferenceException:` on stderr. Check both, since other traps can share that code. Treat any other exit, signal, missing result or unrun check as failure.

#### Phase 2: The command `engine test`

**Status:** DONE
**Files:** tools/cli/engine, tools/cli/test, tools/cli/tests.awk, tools/workspace, test/cli.mjs, tools/ci
**Implementation:** Write the tests of AC-1 and AC-2 and see them fail. Make the list of tests from the functions in `tests/` when the command builds the player. The command uses the game check from PR 7 before building.

- [x] Good tests pass, and each kind of bad test fails with its reason. — proof: `node test/cli.mjs test && node test/input.mjs` — covers AC-1, AC-2, AC-3, AC-4, AC-6.

The CLI test ran in groups to fit the desktop job limit. Blood reserves `tests/` and test filename suffixes for its own unit tests. The generated game package uses numbered copies and registers a temporary script after game initialization.

#### Phase 3: A failure has a picture, and the download has the command

**Status:** DONE
**Files:** tools/cli/engine, tools/cli/AGENTS.md, tools/package, test/cli.mjs, docs/guide.md
**Implementation:** Play a failed test again with the frame limit at the failure, and do not end the process early in that run. `CaptureScreenshot` uses the same way. Add the line to `AGENTS.md` and keep that file under 60 lines.

- [x] A failed test shows its picture, and the command works from the download. — proof: `node test/cli.mjs test && node test/cli.mjs clean` — covers AC-5, AC-7.

The generated entry counts host frames including asset loading. Replays suppress the normal result exit. A null trap cannot draw, so the replay keeps the scene just before the trapping coroutine step. A missing picture is reported.

## Integration with PR 7

- [x] Integrated `check_game` from PR 7 before the test build and merged `origin/main` at 47967e9. `node test/cli.mjs test types` passed. The game error exited 1 at `main.blood:4` before discovery. The test error exited 1 at `tests/play.blood:3`. The move, pictures, cases, hang and discovery groups also passed separately.
