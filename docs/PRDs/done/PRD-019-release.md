# PRD-019 — Sample game and v1 release

**Closed:** 2026-12-30 at `4b35b97`, archived to `done/`.

**Status:** DONE — 2026-12-30. Every phase and acceptance box verified.
**Priority:** P1 — One real game proves the parts together.
**Complexity:** 6 (MEDIUM)
**Owner:** João
**Depends on:** PRD-006, PRD-007, PRD-010, PRD-011, PRD-012, PRD-015, PRD-018
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

Each PRD tests its own part.

## Solution

- A small third-person game in Blood with this API: a character, physics objects, enemies, particles, sound, a score, win and lose. The source must read like a Unity tutorial.
- The same game in C# in Unity, for a side by side of the code and of the speed.
- The release check: a clean clone, the README steps, browser and Linux builds, and pictures.

**Files this lane owns:** `examples/game/`, `test/game.mjs`, `test/release.mjs`

## Acceptance Criteria

- [x] AC-1 [local] A scripted play-through wins and loses in the browser and on Linux without an error. — `node test/game.mjs browser` on Debian and `node test/game.mjs linux` on the desktop both passed. Each collected five gems, won, restarted with R, stunned a warden and lost. The Unity Editor probe also recorded all nine events. Repeated on 2026-12-30 with the final build (32ac7d7) on the desktop: `node test/game.mjs` passed in all three parts.
- [x] AC-2 [local] Each script of the game has the same structure as its C# twin. `docs/language.md` explains each difference. — proof: `node test/game.mjs` — Evidence: `node test/game.mjs twin` passed for 8 scripts and 33 methods. See [The sample game](../../language.md#the-sample-game).
- [x] AC-3 [local] The game has a p95 frame time below 8.33 ms at 1920×1080 and below the Unity release player. — proof: `tools/speed-gate --round game` — Evidence: Official rounds on the quiet desktop, 2026-12-30, three valid runs each on an invisible screen: frame p50 / p95 0.368 / 0.473 ms here, 0.551 / 0.682 ms in the Unity release player, both at 1920×1080 with 4x MSAA.
- [x] AC-4 [local] A clean clone builds and runs with the README steps. — `node test/release.mjs` passed on the desktop at 459786c. A clean local clone fetched the pinned tools, ran the ring in WebGPU and Linux, captured a Linux frame and ran the game in WebGPU. Repeated on 2026-12-30 at 92acd80 with a new clone from GitHub on the Debian laptop: all steps passed.
- [x] AC-5 [local] The status chart has no gray or amber cell in v1. — proof: `node tools/api-status.mjs --check` — Evidence: 2026-12-30: exit 0. All 4,236 v1 members are checked against Unity. The members that do not apply to a player or to Linux have a written reason in `api/unity/checked/`.

## Decisions

- v1 has no text API (PRD-016 is after v1). The game shows score, win and lose with 3D objects, and its C# twin does the same (coordinator, 2026-12-29).
- Five balls show the score. A trophy signals a win and a red X signals a loss.
- Compare fields and method signatures by name, plus the names, numbers and strings in each method after accounting for language differences.
- The browser and Linux tests steer with keys. The Unity Editor probe disables enemy scripts for the first round and moves the player to each gem to isolate the event order. Blender converts the rig to FBX for the Editor. This run checks outcomes only.

## Execution Phases

#### Phase 1: Game

**Status:** DONE
**Implementation:** The game and its C# twin.

- [x] The play-through and script comparison pass (AC-1, AC-2). Proof: `node test/game.mjs` in three parts.
- [x] The p95 frame time is below Unity (AC-3).

#### Phase 2: Release

**Status:** DONE
**Implementation:** The clean clone check.

- [x] The clean clone passes (AC-4). Proof: `node test/release.mjs`.
- [x] Complete the v1 chart (AC-5).
