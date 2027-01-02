# PRD-047 — A new project can start as a complete game

**Status:** DONE
**Priority:** P2 — a new project has one object that turns, so an agent has no example of rules, score, win, loss and restart (AC-1).
**Complexity:** 3 (LOW)
**Owner:** João
**Depends on:** [PRD-036](PRD-036-project-scaffold.md) (`tools/cli/engine`), [PRD-040](PRD-040-engine-test.md) (the form of a play test), both done.
**Lane:** branch `starter-game`, DeepSeek V4.1 Flash max. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

`orc-blood` starts with full games and their tests. We have the game already, but a user does not get it: `examples/game` has a player, enemies, gems, sound, effects, a win, a loss and a restart in 447 lines of Blood and 172 KB of assets.

| Fact | Source |
|---|---|
| `GameManager` writes `win`, `lose` and `restart` to the log | `examples/game/gameManager.blood:186`, `:205`, `:213` |
| The speed rows and `test/game.mjs` use this game. Its behavior must stay | `tools/speed-gate:139`, `test/game.mjs:11` |
| `engine new` copies the smallest game | PRD-036 |
| `project_write` changes the namespace in two files only. The sample game has 9 `.blood` files, and each one needs the new namespace | `tools/cli/engine` of PRD-036 |
| `project_write` makes no `tests/` folder. This PRD adds it, only with the flag | same |
| The download removes each example except `ring`. It must keep `examples/game` without its `unity` folder | `tools/package:308` |

## Solution

`engine new <folder> --game` makes the same project layout as `engine new`, with the scripts and assets of `examples/game`. The command copies that example and does not keep a second copy of it in the repository. The project also gets two play tests in `tests/`: one wins and restarts, one loses.

`engine new` without the flag does not change.

### The border with PRD-036

PRD-036 owns `engine new`, `engine init`, `project_write`, the list of required files, `AGENTS.md` and the layout. This PRD starts after PRD-036 is on `main` and adds only a second source of the sample:

- `project_write` stays the only function that writes a project. With the flag, `main.blood`, `scripts/` and `assets/` come from `examples/game` in place of `examples/ring`.
- The scripts of the sample go into `scripts/`. `examples/game` keeps its own layout.
- `engine init` gets no flag and keeps its behavior.

## Non-Goals

- A game kit or helper functions with our own names. The charter asks for the Unity names.
- More templates, a list to choose from, or questions. The non-goal of PRD-036 stays: this is one flag for one sample.
- New art or new rules for the sample game.

## Acceptance Criteria

- [x] AC-1 [local]: `engine new my-game --game` makes a project that builds for the web and Linux without a change, and its picture shows the player, a gem and an enemy. — proof: `node test/cli.mjs starter` and a look at the picture — Evidence: 2027-01-01, `starter` exit 0 (web build and Linux player). The picture shows the white player with a sword in the middle, three red enemies, cyan gems at the top and five dark score balls.
- [x] AC-2 [local]: `engine test` in that project passes. With the line that counts a gem removed, the test of the win fails. — proof: `node test/cli.mjs starter` — Evidence: 2027-01-01, exit 0. `LoseToWarden` passed at frame 208, `WinAndRestart` at frame 931. Without the line `this.score += 1`, `WinAndRestart` failed at frame 142 with "a gem is gone, and the game did not count it".
- [x] AC-3 [local]: The name of the sample game is in no file of the new project, and `LICENSE.md` of the assets is there. — proof: `node test/cli.mjs starter` — Evidence: 2027-01-01, exit 0. No file has "Gem Run". The command does not copy `threeblood.json`, which has that name, and it removes the name from the comment of `main.blood`.
- [x] AC-5 [local]: `engine new` without the flag writes the same bytes as before this PRD, and `engine init` in a complete game project changes no file. — proof: `node test/cli.mjs scaffold && node test/cli.mjs starter` — Evidence: 2027-01-01, both exit 0. `diff -r` of `engine new my-game` from `origin/main` 1d737bc and from this branch: exit 0.
- [x] AC-4 [local]: The installed download makes and builds the project, and `examples/game` has the same results as before. — proof: `node test/cli.mjs clean && node test/game.mjs` — Evidence: 2027-01-01, both exit 0. `package` and `clean` ran on the Debian laptop. In the clean container, `engine new full --game` built for the web and Linux. `test/game.mjs` passed `twin`, `browser` and `linux`. No file of `examples/game` changed.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Complete game | `engine new --game` → `examples/game` | The example stays the only source | AC-1, AC-4 |

## Execution Phases

#### Phase 1: The flag and its tests

**Status:** DONE
**Files:** tools/cli/engine, tools/package, tools/cli/tests/ (new), test/cli.mjs, docs/guide.md
**Implementation:** Write the part `starter` first, as an own entry in `tools/ci`, and see it fail. Put the two play tests where `tools/package` includes them.

- [x] A new project is a game that a test wins and loses. — proof: `node test/cli.mjs scaffold && node test/cli.mjs starter && node test/cli.mjs clean && node test/game.mjs` — covers AC-1, AC-2, AC-3, AC-4, AC-5.
