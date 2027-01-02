# PRD-029 — One download with a command-line tool

**Closed:** 2026-12-30 at `d884fc3`, PR #1, archived to `done/`.

**Status:** DONE — 2026-12-30. Every phase and acceptance box verified.
**Priority:** P1 — A new user must install exact versions of Clang, wasm-ld, Node and Rust before the first game (AC-1). João, 2026-12-30: "we need to fix the installation problem".
**Complexity:** 6 (MEDIUM)
**Owner:** João
**Depends on:** PRD-027
**Lane:** leanpi with DeepSeek V4.1 Flash max. Claude Opus 5.6 writes the briefs and reviews. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

Today a user clones this repository, installs four toolchains and calls build scripts inside the engine folder.

A library alone is not enough. `tools/lower` rewrites the Unity syntax before the compiler reads it, and `tools/workspace` compiles the engine source with the game. So the engine and its build tool are one unit.

A trace of `examples/hello` on 2026-12-30 shows which tools a build calls:

| Tool | Used for | Changes with the game? |
|---|---|---|
| `blood` | Compiles the game and the engine | Yes |
| `clang-23` | Called by `blood` for each module | Yes |
| `wasm-ld`, `ld.lld` | Final link | Yes |
| `clang`, `clang++`, `llvm-ar` | Box3D, Recast, codecs, meshoptimizer, platform calls | No |
| `node` | `tools/lower/hierarchy.mjs` and `tools/web/hook.mjs` | No |
| `cargo` | The Linux host | No |

So the package ships `blood`, `clang` and `lld`, and it ships the results of all other tools as files. Clang cannot go: `blood` needs it for each release build.

Other measured facts of the same day, on the desktop:

- A game outside the repository already builds for both targets, in a folder with a space in its name. The first web build took 55 s, which includes the build of `tools/lower`. The next one took 30 s, and the Linux build took 24 s.
- `blood` and its `std` are 29 MB compressed. The host is 100 MB, 15 MB after `strip`, and 6 MB compressed.
- The host built on the desktop needs glibc 2.44, so it does not start on an older distribution. `blood` needs 2.27.
- `tools/workspace` copies the whole game folder, with its old build output, into each build.

## Solution

**One archive for Linux x86-64.** It holds the engine source, `blood`, `clang`, `lld`, the prebuilt files and the command. An install script gets it, checks its SHA-256, unpacks it in the home folder and links the command. It needs no root access.

**Four commands:**

| Command | Result |
|---|---|
| `new <folder>` | The project scaffold: `package.blood` and `main.blood` from `examples/ring` with the name of the folder, `AGENTS.md`, `CLAUDE.md`, and a `.gitignore` for `build/`. It builds without a change. It stops if the folder has files |
| `run [web]` | Builds the game and opens a Linux window. With `web`, it serves the page on 127.0.0.1 and prints the address |
| `build web\|linux` | Writes a folder that a player can use, in `build/web` or `build/linux` of the game |
| `api [words]` | Lists the public names that match all words, with the signature, the doc line and the source place. Without words it lists the groups: Unity, ThreeBlood and own features |

- **Command:** a small `sh` script that calls `tools/web/build` and `tools/native/build`. It puts the shipped tools first in `PATH`. Its name comes from its file name, so that the final name is one rename.
- **Discovery:** `AGENTS.md` of a new game has one line, and `CLAUDE.md` points to it: "Before you write your own system, or when a Unity name is missing, run `<command> api <words>`." The list of features stays in the command, so the file does not grow and an engine update needs no change in the game.
- **Search:** `api` is a text search in the engine source of the package, so it always matches the installed version and needs no build. A test search on 2026-12-30 took 18 ms. Of the 11,567 public functions, 2 have a doc comment, so today only names and signatures match. A feature that Unity and three.js do not have needs a `///` line with the words that a user searches for.
- **Prebuilt files:** `tools/package` runs the present build steps once for each target and keeps their output: the C archives, the linked `std`, the class table, `solver.wasm` of PRD-027, the web host after its hook, `tools/lower` and the host. A build uses these files when they exist. In a clone they do not exist, and the build works as today.
- **Old distributions:** `tools/package` builds the host in a container with an old glibc.
- **Web server:** `run web` uses `python3` and sends the COOP and COEP headers that PRD-027 needs for its workers.

**Risks, first in phase 1:**

1. The Linux link reads files of the system C library. A user without development packages does not have them. The package must hold them, or the link must work without them.
2. `clang` and `lld` from the official LLVM 23.1.7 release can be large. That download is 2.0 GB, and we need two programs of it.

**Files this lane owns:** `tools/cli/`, `tools/package`, `test/cli.mjs`. It makes small changes in `tools/workspace`, `tools/lower/build`, `tools/web/build`, `tools/native/build`, `README.md` and `test/release.mjs`.

## Non-Goals

- macOS, Windows and Linux on ARM.
- Hot reload, plugins, a config file, a package manager, an update command and a visual editor.
- An npm package. It would bring Node back.
- Faster game builds.

## Acceptance Criteria

- [x] AC-1 [local] In a clean Debian container without Clang, lld, Node, Rust and C development packages, the install script, `new`, `build web` and `build linux` exit 0. — proof: `node test/cli.mjs clean` — Evidence: exit 0 on `c46c848`, merged with `main`, 2026-12-30, on the Debian laptop. A normal user in `debian:12-slim` with only curl, xz-utils and ca-certificates. A changed byte in the archive stops the installation and leaves no file.
- [x] AC-2 [local] Both builds of AC-1 draw the ring: the page in Chromium and the Linux player on the desktop. — proof: `node test/cli.mjs clean` — Evidence: the same run. The page drew in Chromium and the Linux player drew a picture with more than one color, on the Intel graphics of the laptop. Before the merge it also passed on the desktop.
- [x] AC-3 [local] The sample game built with the package passes its play-through in the browser and on Linux. — proof: `node test/cli.mjs game` — Evidence: `game` exits 0 on `b77de62` (`main` with ThreeBlood 1.2.3), 2026-12-30, on the desktop: the play-through wins, starts again and loses without an error in the browser and on Linux. `node`, `cargo` and `llvm-ar` were blocked during the builds.
- [x] AC-4 [local] `run` opens a window and `run web` serves a page with cross-origin isolation, from a game folder with a space in its name. — proof: `node test/cli.mjs run` — Evidence: exit 0 on `c46c848`, merged with `main`, 2026-12-30, on the Debian laptop: the page is isolated and draws, and the Linux player draws.
- [x] AC-5 [local] An error in a game file shows the file, line and column of the user's source, and the command exits with a code other than 0. — proof: `node test/cli.mjs errors` — Evidence: exit 0 on `c46c848`, merged with `main`, 2026-12-30, on the Debian laptop: the bad build names `main.blood:43:13` and the last good build stays.
- [x] AC-6 [local] The archive is at most 250 MB and holds the license of each shipped part. — proof: `node test/cli.mjs package` — Evidence: exit 0 on `c46c848`, merged with `main`, 2026-12-30: 127,673,032 bytes, owner 0/0, a license text for each part and each crate of the host.
- [x] AC-7 [local] In a new game, `api bloom` prints `BloomNode.new` with its signature, `api` prints the groups, and a search without a result says so. `AGENTS.md` has the one line about `api`, and git ignores `build/`. — proof: `node test/cli.mjs api` — Evidence: exit 0 on `c46c848`, merged with `main`, 2026-12-30.

## After this PRD

These are not part of the criteria. João decides them.

- The final name of the command. The engine is BloodVolt since 2027-01-01, and the command stays `engine` — unblocked by João.
- The public release of the archive, and then the new Quick start in `README.md` — unblocked by João's approval to publish.

## Integration Ledger

| Capability | Reachable consumer | Replaces | Evidence |
|---|---|---|---|
| Install | Install script → archive | `tools/setup` for users. Contributors keep it | AC-1 |
| `api` | Command → engine source in the package | Reading the source by hand | AC-7 |
| `new`, `run`, `build` | Command → `tools/web/build`, `tools/native/build` | Direct calls of the scripts | AC-1, AC-4 |
| Prebuilt files | `tools/lower/build`, `tools/web/build`, `tools/native/build` | The C, Node and Rust steps, only in the package | AC-1, AC-3 |

## Decisions

- 2026-12-30 (João): The engine and a thin command-line tool ship as one download.
- 2026-12-30 (João): This PRD also fixes the installation.
- 2026-12-30 (João): The command finds features. `AGENTS.md` and `CLAUDE.md` hold a one-line reference only, because a list there grows without end.
- 2026-12-30 (Claude): `run` opens the Linux window by default, because it needs no server and no browser with WebGPU.
- 2026-12-30 (Claude): The limit of 250 MB was an estimate. The archive is 157 MB, and 29 MB of that is the threaded compiler for browser builds.
- 2026-12-30 (Claude): A developer needs glibc 2.34 (Debian 12, Ubuntu 22.04 or newer), because the official Clang needs it. A finished game needs glibc 2.30 and the ALSA library.
- 2026-12-30 (Claude): The package has a small Debian 11 sysroot. A Clang config file for Linux points to it, so the link needs no C development packages.
- 2026-12-30 (Claude): `api` prints signatures without the function body, and `new` refuses names that are Blood keywords or belong to the engine.
- 2026-12-30 (Claude): One Linux play-through failed with "a ball stuns an enemy" while the desktop was short of memory. A control with three runs each of a clone build and a package build passed six of six, so the load is the likely cause.
- 2026-12-30 (Claude): PRD-028 changed the browser build, so all tests ran once more on `06fc204` (`main` with ThreeBlood 1.3.0), on the desktop. `api`, `package`, `clean`, `game`, `errors`, `run` and `node test/build.mjs` exit 0. The later merge `d884fc3` changes one math function only and has no new run.
- 2026-12-30 (Claude): The package ships the finished threaded compiler. A user needs no `patch`, and the first browser build does not make a compiler.
- 2026-12-30 (Claude): The build scripts changed, so the clone path ran again: `node test/release.mjs` exits 0 on `c46c848` on the Debian laptop.

## Execution Phases

#### Phase 1: A build without Node, Rust and system Clang

**Status:** DONE
**Implementation:** Test the two risks first. Then write `tools/package` and let the build scripts use the prebuilt files. Leave the build output of the game out of the workspace copy.

- [x] The ring builds for both targets in the clean container with the unpacked archive. — proof: `node test/cli.mjs clean` — covers AC-1, AC-2, AC-6.

#### Phase 2: The command

**Status:** DONE
**Implementation:** `new`, `run`, `build` and `api`, with a placeholder file name.

- [x] The four commands work in a folder outside the engine. — proof: `node test/cli.mjs run`, `node test/cli.mjs errors`, `node test/cli.mjs api` — covers AC-4, AC-5, AC-7. — Evidence: `run`, `errors` and `api` exit 0 on `c46c848`, merged with `main`, 2026-12-30, on the Debian laptop.

#### Phase 3: Install and prove a real game

**Status:** DONE
**Implementation:** The install script takes the archive from a local address in the test. After João approves the name and the release, change the Quick start and `test/release.mjs`.

- [x] The install script and the sample game pass. — proof: `node test/cli.mjs clean`, `node test/cli.mjs game` — covers AC-1, AC-3. — Evidence: `game` exits 0 on `b77de62` (`main` with ThreeBlood 1.2.3), 2026-12-30, on the desktop: the play-through wins, starts again and loses without an error in the browser and on Linux. `clean` exits 0 on `c46c848` (ThreeBlood 1.2.2) on the Debian laptop.
