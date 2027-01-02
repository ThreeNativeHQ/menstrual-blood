# Project instructions

This file has all rules. `CLAUDE.md` only loads it with `@AGENTS.md`, so edit this file.

Read [CHARTER.md](CHARTER.md) before planning, editing or reviewing. Its principles are non-negotiable. Then read the [roadmap](docs/releases/v1.0.0.md) for the order, the API rules and the lane rules.

## The name

**The engine is BloodVolt** (João, 2027-01-01). Write `BloodVolt` in text, and `bloodvolt` in an address or a folder.

- Use it in `README.md`, in the docs, and in what people see about the project. The logo and the icons are in `docs/images`: white `#ffffff` and red `#ff0000` on black, flat shapes, one red lightning bolt or drop in each icon.
- Public text follows [docs/positioning.md](docs/positioning.md): the promise, its proof, and what we do not claim.
- Keep `UnityEngine` for the API and its Blood package, and `engine` for the command. Games and scripts depend on both.
- The first working title is in no file. `node test/naming.mjs` checks this rule.

Find the project root from the script's own path with `pwd -P`, so that a rename of the folder breaks nothing.

## Before you write

1. **Search first.** Look in `src/`, `.tools/threeblood/src/` and [docs/api](docs/api/) before you add a file or a long helper. Libraries: lane rule 12 of the roadmap.
2. **Search the symptom before you debug it.** Before speed work, search [learnings.md](docs/performance/learnings.md) and the [results](docs/performance/README.md). Record each probe there, also the rejected ones.
3. **Automatic by default.** If the engine can measure a value, it decides the value. An optimization is on by default and keeps the picture and the behavior of Unity.
4. **Do slow work in the build, one time.** Prefer a build step in `tools/` to work that each game start repeats.

## Where a change goes

| Change | Place |
| --- | --- |
| Unity API and behavior | `src/<area>/` |
| The `engine` command and the files of a new game | `tools/cli/` |
| Build steps and the Unity spelling of game files | `tools/`, `tools/lower/` |
| Behavior and picture tests | `test/<area>.mjs`, with the Unity results in `test/golden/<area>/` |
| Speed measurements | `bench/`, with the results in `docs/performance/` |
| A difference from Unity that must stay | A `differs` line in `api/unity/checked/<lane>.txt`. [differences.md](docs/api/differences.md) is generated from it |
| Renderer, file loading, window, input and audio hosts | The ThreeBlood repository |

Public docs name only commands and features that work on `main`. If the two disagree, correct the text.

## Proof

1. **Behavior and picture first, speed second.** The test must fail without the feature.
2. **A feature that works only in the browser is not finished.** Prove it in the browser and on Linux. Name each platform that you did not run.
3. **No slower merge.** Compare with the current `main` in alternating runs, with no other build or test running. A slower row or a reduced picture needs João's decision.
4. **A new ThreeBlood version is its own change**, because it also brings the Blood compiler. Run the picture tests and the benchmarks before and after it.
5. **Keep tests off the screen.** Run each test that opens a window through `hidden-display <command>`, and run builds with `nice -n 19`.
6. **Run the tests of the area that you changed.** After an API change, also run `node tools/api-status.mjs --check`.
7. **Stay in your own worktree.** `.claude/worktrees/` holds the work of other agents. Leave it out of searches and edits.

## Lessons

- **One graphics card job and one build at a time**, with `tools/gpu-lock` (lane rule 8). Parallel jobs crashed the PC and failed the tests of other projects.
- **Keep work out of `/tmp`.** It is in memory, and a crash empties it. Use a folder on the disk for logs, builds and results.
- **Put no `timeout` on a job that waits for a lock.** It stops before it starts. Run it in the background and wait for its process ID, because `pgrep -f` also finds your own script.
- **One fast run is not a win.** Claim a gain only after at least three alternating pairs agree, and check that the run wrote new rows.
- **Run a new test on the faulty build first.** Several first versions passed there, because nothing was drawn yet or the case was wrong.
- **Read the exit code of the test**, not of the `cut`, `tail` or `date` after it.
- **Blood frees a value at its last use.** Keep a later use of `v` after `v.view_of()`, or the raw address points to freed memory.
- **Try it before you call it impossible.** Documentation alone gave a wrong answer.
- **Delete with a literal path or `"${DIR:?}"`.** A hook refuses `rm` with a bare variable.

## Working rules

1. The goal is the Unity API and performance. Keep names, argument order, argument names, defaults and property syntax as in Unity, so that a person or an AI can write the code from memory. When Unity has no API for a need, add a new capability that `engine api` finds: a public name with a `///` line of the words that a developer searches, and a line under `Own features` in `tools/cli/engine`.
2. Use the `prd-manager` skill before picking work: `node ~/.codex/skills/prd-manager/scripts/prd-board.mjs`. Follow the dependency order. Keep changes inside the active PRD.
3. **Clean room.** Do not read, copy or translate Unity source code: not the UnityCsReference repository, not a decompiled DLL, not package or built-in shader source. Allowed: the public documentation, `api/unity/api.json` (names and parameters) and measured results of `tools/oracle/run`.
4. Red first: a test that compares with Unity and fails, then the code. Record the real result beside each criterion. Leave unverified criteria open and name the blocker.
5. ThreeBlood is a pinned dependency (`tools/threeblood.version`). Do not edit `.tools/threeblood`. A missing feature or a bug there gets a minimal example in the PRD, and the coordinator fixes it in that repository.
6. Preserve other contributors' edits and stage files by path. Merge, deploy or publish only on request.
7. Once all phases and criteria pass, review the `prd-manager` close preview. Mark the PRD done, use `git mv` into `docs/PRDs/done/`, and fix incoming and relative links in the finishing commit. Recheck the board.
8. Put an open PRD in the folder of its subject (`performance/`, `unity-api/`, `assets/` or `tools/`), with a `**Release:**` line, and list it in the [PRD index](docs/PRDs/README.md) and in the file of its version in `docs/releases/`.
9. `docs/releases/<version>.md` has the order of the work and the release gates. Tick a line there in the commit that merges its work. After the release, write the release notes from the ticked lines and move the file to `docs/releases/done/`.
