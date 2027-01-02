# PRD-052 — Game tests that catch more, and a stats line with draw calls

**Status:** NOT STARTED
**Release:** [v0.3.0](../../releases/v0.3.0.md)
**Priority:** P2 — a test that proves nothing still passes (AC-2), and a wrong picture passes too (AC-3).
**Complexity:** 3 (LOW)
**Owner:** João
**Depends on:** [PRD-040](../done/PRD-040-engine-test.md) and [PRD-045](../done/PRD-045-frame-timing.md), both done. Start after the seven open pull requests of 2027-01-01 are merged.
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

Read in the code on 2027-01-01:

| Fact | Source |
|---|---|
| `engine run --stats` prints frames per second, processor time, graphics card time and the limit. It prints no draw calls and no triangles | `frameTimingLine` in `src/render/frameTiming.blood` |
| ThreeBlood counts both for each frame in `renderer.info.render`. `flush` sets them to 0 | `.tools/threeblood/src/render/renderer.blood:840` |
| A test fails without an assertion. `Assert.IsTrue(true)` counts as one, so that test passes | `countTestAssertion` in `src/scripting/testing.blood` |
| `ScreenCapture.CaptureScreenshot` in a test saves a picture. Nothing compares it | `tools/cli/test` |
| The engine's own tests compare pictures: at least 99% of the pixels within 8 levels | `test/smoke.mjs` |
| The repeat tests run at most 500 frames | `test/testing.mjs`, `test/physics.mjs`, `test/workers.mjs` |

## Solution

1. **Stats.** The line gets `draws N, triangles N` of the last frame, read before `flush`. A game can already read the same numbers with `ThreeBlood.renderer()`, so there is no new API.
2. **Assertions that always pass.** Before the build, `engine test` reads the files in `tests/`. It stops at an `Assert` call with a constant condition, or with the same text on both sides of a comparison, and prints the file and line. `Assert.IsTrue(false)` stays legal: it marks a place that the test must not reach.
3. **Pictures.** If `tests/pictures/<name>.png` exists, `engine test` compares the screenshot with that name to it, with the limit of the engine's own tests. A difference fails the test and leaves the new picture in `build/tests/`. `engine test --accept [name]` copies the new pictures to `tests/pictures/`. Without a stored picture nothing changes.
4. **Long repeat test.** One scene with physics, agents, particles, scripts and `Random` runs 10,000 frames two times with one seed. It writes a hash of the state at each frame and reports the first frame that differs.

Risks:

- Two graphics cards can draw small differences. The limit allows them. The guide must say that stored pictures come from one machine.
- The download has no Node, and `engine test` must not need Python. Decode the PNG files with code that the engine or ThreeBlood already has.
- The source check reads text, so it finds only the plain cases. It must not reject a correct test.

## Non-Goals

- A pixel comparison in the browser or on a phone.
- A panel on the screen, and Unity's `ProfilerRecorder`.
- Proof that an assertion is useful. The check finds only assertions that cannot fail.

## Acceptance Criteria

- [ ] AC-1 [local]: With 10 and then 20 separate cubes of different materials, the draw count in the stats line grows by 10 and the triangle count by 120, in the Linux player and in Chrome. — proof: `node test/cli.mjs stats` — Evidence: pending.
- [ ] AC-2 [local]: `Assert.IsTrue(true)` and `Assert.AreEqual(x, x)` stop `engine test` with exit 1 and the file and line. The tests of the starter game and `Assert.IsTrue(false)` are accepted by the check. — proof: `node test/cli.mjs test trivial` — Evidence: pending.
- [ ] AC-3 [local]: A screenshot equal to its stored picture passes. After one object changes its color, the same test exits 1, names the picture and prints the share of equal pixels. — proof: `node test/cli.mjs test compare` — Evidence: pending.
- [ ] AC-4 [local]: `engine test --accept` stores the new picture and the next run passes. A run without `--accept` writes nothing in `tests/`. — proof: `node test/cli.mjs test compare` — Evidence: pending.
- [ ] AC-5 [local]: Two runs of 10,000 frames have equal hashes at each frame. A run with one changed value at frame 5,000 is reported at frame 5,000. — proof: `node test/testing.mjs long` — Evidence: pending.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Draw counts | `engine run --stats` → `frameTimingLine` → `renderer.info` | Extends the line | AC-1 |
| Source check | `engine test` → `tools/cli/tests.awk`, before the build | Extends the reader of test names | AC-2 |
| Picture check | `engine test` → the screenshot replay in `tools/cli/test` | Added after the picture is saved | AC-3, AC-4 |

## Decisions

- 2027-01-01 (João): do this batch first. Scene editor features are not useful for us.
- 2027-01-01 (engineering): an assertion that cannot fail is an error, not a warning, because an agent reads the exit code.

## Execution Phases

#### Phase 1: The stats line and the source check

**Status:** NOT STARTED
**Files:** src/render/frameTiming.blood, tools/cli/test, tools/cli/tests.awk, test/cli.mjs, docs/guide.md
**Implementation:** Write both tests and see them fail. Read the counts before `flush` sets them to 0. Keep the format of the other stats values.

- [ ] The line shows the counts, and an empty assertion stops the command. — proof: `node test/cli.mjs stats` and `node test/cli.mjs test trivial` — covers AC-1, AC-2.

#### Phase 2: Stored pictures

**Status:** NOT STARTED
**Files:** tools/cli/engine, tools/cli/test, tools/cli/AGENTS.md, tools/package, test/cli.mjs, docs/guide.md
**Implementation:** First choose the PNG decoder and record it under Decisions. Keep `AGENTS.md` short: one line for the folder and `--accept`. Add the new test parts to `tools/ci`.

- [ ] A changed picture fails its test. — proof: `node test/cli.mjs test compare` — covers AC-3, AC-4.

#### Phase 3: The long repeat test

**Status:** NOT STARTED
**Files:** test/testing.mjs, test/testing/
**Implementation:** Write the state hash as a small function that [PRD-053](PRD-053-record-and-replay.md) can move into the engine. If two runs differ, record the first frame and its cause here, and fix the cause in the same phase.

- [ ] Long runs are repeatable. — proof: `node test/testing.mjs long` — covers AC-5.
