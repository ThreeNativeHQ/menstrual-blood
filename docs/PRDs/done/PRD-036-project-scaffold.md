# PRD-036 — Each game starts from `engine init`, with its folders and its agent instructions

**Status:** DONE
**Priority:** P1 — AC-1 to AC-8 are open: today a game gets no folders and seven lines for its AI agent, and a folder without them still builds.
**Complexity:** 1 (LOW)
**Owner:** João
**Depends on:** [PRD-029](PRD-029-cli.md)
**Lane:** branch `project-scaffold`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules). [PRD-035](PRD-035-mac-download.md) edits `tools/cli/engine`, `tools/workspace` and `test/cli.mjs` too, so run the two one after the other.

## Context

João, 2026-12-31: the command-line tool must make the full project (folders, `AGENTS.md`, `CLAUDE.md`). The engine works only with such a project. Without it, the build stops and points to `init`. The agent files have the same instructions, in fewer than 60 lines: Unity names first, ThreeBlood as the fallback, pure Blood last, and how to use the tool. Their other content is free, if it helps an agent to make the best game possible.

Read and run on 2026-12-31, commit `a1c085c`:

| Fact | Source |
|---|---|
| `engine new <folder>` writes `package.blood`, `main.blood`, `AGENTS.md` (7 lines), `CLAUDE.md` (`@AGENTS.md`) and `.gitignore`. It makes no folders | `tools/cli/engine:190` |
| `engine new` refuses a folder with files, so it cannot repair a project | `tools/cli/engine:192` |
| `engine build` and `engine run` check only that `package.blood` exists. A project written by hand passes | `tools/cli/engine:37` |
| `tools/web/build` called directly skips that check. Without `package.blood` it stops with a bare `grep` error, exit 2 | run of `tools/workspace` |
| Each app build calls `tools/workspace <work> <app>` | `tools/web/build:10`, `tools/native/library:10`, `tools/native/build` of ThreeBlood |
| The discovery command exists: `engine api <words>`. It prints source paths without the folder of the engine, and it does not name the two guides, so an agent in a game folder cannot open them | `tools/cli/engine:223` |
| The archive has the guides `docs/language.md` and `docs/threeblood.md` | `tools/package:307` |
| The Linux player can save a picture after a number of frames, and `test/cli.mjs run` uses it. Only its `STRESS_*` variables start it | `host/blood/main.blood:41` of ThreeBlood |
| The build reads `.blood` files in subfolders. `src/` does this. No game in the repository does, so a game is unproven | `tools/lower/build`, `src/ai/` |

## Solution

### The project

```
my-game/
  project.json         { "scaffold": 1 }, written only by the tool
  package.blood         name and dependencies
  main.blood            starts the game: RuntimeInitializeOnLoadMethod
  scripts/             one file for each script, for example spinner.blood
  assets/Resources/    models, textures and sounds for Resources.Load
  AGENTS.md            the instructions for AI agents
  CLAUDE.md            @AGENTS.md
  .gitignore           /build/, /downloads/*, !/downloads/CREDITS.md
```

`examples/ring` stays the template. Its `Spinner` moves to `examples/ring/scripts/spinner.blood`, so the example shows the layout.

### The commands

| Command | Result |
|---|---|
| `engine new <folder>` | As today: makes the folder, refuses one with files, and writes the full project |
| `engine init` | Writes the missing files of the project in the current folder. It keeps each file that exists and prints `kept: <file>` for it |

Rules of `init`:

- The name comes from `package.blood`, else from the namespace of `main.blood`, else from the folder. The name rules of `engine new` apply.
- It writes `scripts/spinner.blood` only together with a new `main.blood`. An existing game gets no sample script.
- To get the instructions of a newer engine, delete `AGENTS.md` and run `engine init`.

`new` and `init` share one function.

`engine shot <file.png> [seconds]` is new too, because an agent that sees its game makes a better one. It builds the Linux player and starts its picture mode, which exists: `STRESS_MODE=capture`, with `STRESS_FREEZE=0`, `STRESS_STEP=16.667` and 60 `STRESS_FRAMES` for each second. The default is 2 seconds. Without the step, the clock of that mode stands still.

### The check

One script, `tools/cli/check <folder>`, needs these files: `project.json` with a known `scaffold` number, `package.blood`, `main.blood`, `AGENTS.md` and `CLAUDE.md`. If one is missing, it exits 1:

```
engine: AGENTS.md is missing in /home/me/my-game. Run this in that folder: engine init
```

- `tools/workspace` calls it for each app, so a direct call of `tools/web/build` or `tools/native/build` stops too.
- `engine build` and `engine run` call it first, before they make `build/`.
- It does not check `scripts/` and `assets/`, because Git does not keep empty folders. It does not check the text of `AGENTS.md`, so a user can add rules for the game.
- The apps in `examples/`, `test/` and `bench/` of the engine's own folder are exempt. There is no flag or environment variable that skips the check.
- Tests that build a copy outside the repository run `engine init` in the copy. Known: `test/game.mjs` and `test/input.mjs`. Check `tools/speed-compare`, which builds two commits.

**Limit:** the check stops a mistake, not a person who writes all five files by hand or assembles a Blood workspace without our tools.

### Discovery

`engine api` without words also prints the full paths of the two guides and the folder of the source paths. `engine api <words>` stays as it is.

### The MCP servers of a game

João, 2026-12-31: a new game gets the MCP servers of `threenative-engine` that help here. `init` writes them for Claude Code (`.mcp.json`) and for Codex (`.codex/config.toml`), with pinned versions and no secrets. Each server ran with a real task on 2026-12-31:

| Server | Package | Result of the real task | In |
|---|---|---|---|
| `assets` | `threenative-asset-mcp@0.24.2` | Found and downloaded a rigged knight (`.glb`, 3 clips), a crate and a sound, each with its license file | Yes |
| `game-references` | `github:ThreeNativeHQ/threenative-reverse-engineer-mcp#34105abe626a4c0ff715f94b99b064b4087cac47` | New server, [PR 23](https://github.com/ThreeNativeHQ/threenative-reverse-engineer-mcp/pull/23). Before, only the engine server had these cards, and it does not start outside its engine | Yes |
| `animation` | `threenative-animation-mcp@0.1.42` | Read the bones and clips of `warden.glb` and measured its `Run` clip | Yes |
| `sculpt` | `threenative-sculpt-mcp@0.2.4` | Made a build plan from a picture. Its pages are for TypeScript and name three tools that do not exist, so `docs/sculpt.md` translates them for this engine | Yes |
| `devtools` | `chrome-devtools-mcp@1.11.0` | Lists its tools. WebGPU without a window: see AC-11 | Yes |
| `terrain` | `@threenative/terrain@0.1.41` | Stops: it needs `@threenative/core`, the JavaScript engine | No |
| `engine` | `threenative-engine-mcp@0.2.45` | Describes another engine | No |

- Downloads go to `downloads/`, not to `assets/Resources/`, because the player loads each file in `Resources` before the game starts. The agent copies what it uses.
- The servers need Node 20.19 or newer. A build does not, so the check of the project does not ask for the two files.
- `assets` runs with all its 60 tools (João, 2026-12-31: no nerf of this server). The raw tool list is 61,613 tokens, but the clients load a tool only when they need it. Measured cost of a session with the server against one without it: 1,105 tokens in Claude Code and 58 in Codex 0.180. A search with `limit: 5` gives 7,608 letters, and the default of 20 results gives 24,667. `AGENTS.md` says to use the limit.
- `devtools` runs with `--headless --isolated --no-usage-statistics --no-performance-crux --viewport=1280x720` and the Chrome arguments `--chromeArg=--enable-unsafe-webgpu --chromeArg=--use-angle=swiftshader --chromeArg=--enable-features=Vulkan --chromeArg=--use-vulkan=swiftshader --chromeArg=--use-webgpu-adapter=swiftshader`. A windowless browser then draws the page in software, without the graphics card, about 9 s after it loads (coordinator, 2026-12-31). `--use-angle=vulkan` gets the real card but the picture stays one color.

### The text of `AGENTS.md`

`tools/cli/AGENTS.md` becomes this. `@NAME@` is the name of the command. `CLAUDE.md` stays `@AGENTS.md`: Claude Code loads that file, so both have the same instructions and cannot drift apart.

```markdown
# Game project

This game is written in Blood with the Unity scripting API. Write only Blood: no C#, JavaScript, HTML or shader files.

## Which API to use

Take the first one that works:

1. **Unity API.** Use the names, arguments and callbacks of Unity 6000.7 from memory: `GameObject`, `Rigidbody`, `Physics.Raycast`, `Update`, `OnTriggerEnter`. No import is necessary.
2. **ThreeBlood**, the three.js API in Blood: `three.*` and `tsl.*`, in the same file. Use it for what Unity does not have here, for example bloom.
3. **Pure Blood**, when the two have nothing.

Before you go to the next step, or write your own system, run `@NAME@ api <words>`, for example `@NAME@ api raycast`. It shows each public name with its parameters.
Name your own code as a Unity developer does: `PlayerController`, `EnemySpawner`, `TakeDamage`.

`@NAME@ api` prints the paths of two guides. Read `language.md` before your first script: it shows each C# form in Blood. Read `threeblood.md` before you use `three.*`: the Z axis flips.

## A script

    pub struct Mover { component: Component, speed: f32 = 5.0 }

    fn Mover.Update(mut this: Mover) {
        transform.position += Vector3.up * this.speed * Time.deltaTime
    }

Add it with `gameObject.AddComponent<Mover>()`. `RuntimeInitializeOnLoadMethod` in `main.blood` makes the first scene.

## Files

- `scripts/`: one file for each script, with the same `namespace` line as `main.blood`.
- `assets/Resources/`: models (`.glb`), textures, sounds and fonts (`.ttf`) for `Resources.Load`.
- Keep `project.json`, `AGENTS.md` and `CLAUDE.md`. A build stops without them, and `@NAME@ init` writes a missing one again.

## Make a good game

- First make one small loop that is fun: a goal, a danger, a win, a loss and a key to start again. Then add content.
- Answer each action at once: a sound, particles, a short camera shake. `AudioClip.Create` makes sounds without files.
- Move the camera in `LateUpdate` and smooth it. Use `Time.deltaTime` in `Update`, and apply forces in `FixedUpdate`.
- Do not leave gray boxes: choose few colors, a directional light with soft shadows, and a sky or fog.
- Show the score and the keys with `TextMesh` and a font. The buttons and layouts of `UnityEngine.UI` do not exist.
- Put each number that you tune in a field with a default. Get components one time in `Start`, share materials and reuse bullets.

## Check your work

1. `@NAME@ build linux` after each change. An error shows the file, line and column.
2. `@NAME@ shot shot.png 5` plays 5 seconds without input and saves the picture. Open it, and fix what looks wrong before you say that it is done.
3. `@NAME@ run` opens the game in a window, `@NAME@ run web` serves it for a browser, and `@NAME@ build web` writes `build/web`.
```

## Non-Goals

- Templates to choose from, or questions during `init`.
- Unity folder names (`Assets/`, `ProjectSettings/`), scene files and `.meta` files.
- An automatic update of `AGENTS.md` in an existing game.
- Input for `engine shot`, a video, or a picture of the web page.
- A new layout for `examples/game` and the test apps.
- A new name for `engine` or `engine api`.

## Acceptance Criteria

- [x] AC-1 [local]: `engine new my-game` writes each file and folder of the layout, and the game builds for the web and Linux without a change, with `Spinner` in `scripts/`. — proof: `node test/cli.mjs api && node test/cli.mjs run` — Evidence: 2026-12-31, on c67e095: `api` exit 0 at 19:27 (engine new writes project.json, package.blood, main.blood, scripts/spinner.blood, AGENTS.md, CLAUDE.md, .gitignore, scripts/ and assets/Resources/; a symlinked command name, a quoted folder name and `.` work; git ignores build/ and downloads/ files and keeps downloads/CREDITS.md) and `run` exit 0 at 19:31 (a new game builds for the web and Linux without a change and both players draw).
- [x] AC-2 [local]: With each of the five files removed in turn, `engine build web`, `engine run`, `tools/web/build` and `tools/native/build` exit with a code other than 0, name the file and `engine init`, and write no output. — proof: `node test/cli.mjs scaffold` — Evidence: 2026-12-31, `scaffold` exit 0 at 19:21 on c67e095: for each of project.json, package.blood, main.blood, AGENTS.md and CLAUDE.md removed in turn, all four ways exit 1, the output names the file and `engine init`, and no build/, dist or linux output is written.
- [x] AC-3 [local]: `engine init` repairs each case of AC-2, and a project of release 0.1.0. It changes no byte of a file that exists. — proof: `node test/cli.mjs scaffold` — Evidence: 2026-12-31, same run: `init` writes the missing file in each of the five cases, prints `kept: <file>` for every other file and no byte changes; the repaired folder passes `tools/cli/check`; a project of release 0.1.0 gets project.json and the folders, keeps every byte, gets no scripts/spinner.blood and builds for web; an empty folder gets the full project named after the folder.
- [x] AC-4 [local]: `AGENTS.md` of a new game has fewer than 60 lines, names the three APIs in order and `api <words>`, and its script example compiles. `CLAUDE.md` is `@AGENTS.md`. — proof: `node test/cli.mjs scaffold` — Evidence: 2026-12-31, same run: `tools/cli/AGENTS.md` is 55 lines (37 non-empty); the test finds Unity API, ThreeBlood, Pure Blood in that order, `api <words>`, takes the indented example out of the `## A script` section, writes it as `scripts/mover.blood` with the namespace line, and the same web build compiles it; `CLAUDE.md` is `@AGENTS.md`.
- [x] AC-5 [local]: The guide paths that `engine api` prints exist, in a clone and in the installed download. — proof: `node test/cli.mjs api && node test/cli.mjs clean` — Evidence: 2026-12-31, `api` exit 0 at 19:27 on c67e095 prints `Guides` with `language:`, `threeblood:` and `sculpt:` paths that exist; `clean` exit 0 at 18:55 on 5665f02: inside the Debian container `engine api` prints three guide paths and each file exists in the installed download.
- [x] AC-6 [local]: The apps of the repository still build, and the tests that build a copy pass. — proof: `node test/game.mjs && node test/input.mjs && node test/first-use.mjs` — Evidence: 2026-12-31: `test/game.mjs` exit 0 (18:44–18:47, 76b5452: twin structure, browser and Linux play-throughs), `test/input.mjs` exit 0 (18:02–18:03, 115014c: gamepad and mouse events match Unity), `test/first-use.mjs` exit 0 (18:04–18:05, 115014c: browser equals Unity).
- [x] AC-7 [local]: The download makes, checks and builds a project in a clean Debian container. — proof: `node test/cli.mjs clean` — Evidence: 2026-12-31, `clean` exit 0 at 18:55 on 5665f02: debian:12-slim has no compilers; install.sh installs the archive; `engine new "my game"`; `rm AGENTS.md` makes `engine build web` fail naming AGENTS.md and `engine init`; `engine init`; `engine build web` and `engine build linux`; the browser page is cross-origin isolated, error free and draws; the Linux player writes a picture with more than one color; a corrupted archive stops the install and leaves nothing in home.
- [x] AC-8 [local]: `engine shot a.png 1` and `engine shot b.png 3` in a new game write two different pictures with more than one color, and open no window on the desktop. — proof: `node test/cli.mjs run` — Evidence: 2026-12-31, `run` exit 0 at 19:31 on c67e095: in a new game, with DISPLAY and WAYLAND_DISPLAY removed, `engine shot a.png 1` and `engine shot b.png 3` write two different pictures, each with more than one color; `engine shot frame.png` with the default 2 s writes in the folder of the caller; `main.blood` and `picture.jpg` are refused before the build and `main.blood` keeps its bytes; seconds 0, -1, abc, empty, 1e2 and . are refused and write no picture; a failed run keeps the last picture.
- [x] AC-9 [local]: Each server in the `.mcp.json` and in the `.codex/config.toml` of a new game starts with the written command and lists its tools. `init` keeps a file that exists. — proof: `node test/cli.mjs mcp` — Evidence: 2026-12-31, `mcp` exit 0 at 19:26 on c67e095 prints `mcp: the five servers start with the written command and list their tools`: the test reads the written `.mcp.json` and `.codex/config.toml` (same five servers, command, args, env, `startup_timeout_sec = 90`), starts all five together with the written command, each answers `initialize` and `tools/list` with at least one tool, `assets` lists `asset_search`, `sketchfab_search_models` and `asset_import_unity`; `init` keeps an edited `.mcp.json` and `.codex/config.toml` byte for byte and prints `kept:`.
- [x] AC-10 [local]: A rigged model that the `assets` server downloads, copied to `assets/Resources/`, shows in the picture of `engine shot`. — proof: `node test/cli.mjs mcp` — Evidence: 2026-12-31, same run: `mcp: the downloaded dwarf-knight shows in the picture of engine shot`: the `assets` server downloads `dwarf-knight.glb` into `downloads/` with `downloads/CREDITS.md`; copied to `assets/Resources/`, `engine shot` of `Instantiate(Resources.Load<GameObject>("dwarf-knight"))` differs from the empty scene; pictures: `evidence/dwarf-knight.png`, `evidence/no-model.png`. The knight is white: the vertex color fault in the engine is fixed in another PR; `src/` was not changed here.
- [x] AC-12 [local]: The example of `docs/sculpt.md` builds in a new game, and its pictures show the barrel from different sides. `engine api` prints the path of the guide, and the download has it. — proof: `node test/cli.mjs scaffold && node test/cli.mjs clean` — Evidence: 2026-12-31, `scaffold` exit 0 at 19:21 on c67e095: the two ```blood blocks of `docs/sculpt.md` become `scripts/barrel.blood` and `scripts/turntable.blood` with the namespace line and compile in the new game's web build together with the `AGENTS.md` example; `engine shot` at 1 s and 2 s write two different pictures with more than one color (`evidence/barrel-1.png`, `evidence/barrel-2.png`); `tools/workspace` leaves `downloads/`, `build/` and `dist-old/` out of its copy of the app. `clean` exit 0 at 18:55: `engine api` prints the sculpt guide path and the file exists in the installed download.
- [x] AC-11 [local]: The `devtools` server, with the written arguments, opens the page of `engine run web` without a window on the desktop, gets a WebGPU adapter and takes a picture that is not one color. — proof: `node test/cli.mjs mcp` — Evidence: 2026-12-31, same run: the devtools server (chrome-devtools-mcp@1.11.0 with `--headless --isolated --no-usage-statistics --no-performance-crux --viewport=1280x720` and `--chromeArg=--enable-unsafe-webgpu --chromeArg=--use-angle=swiftshader --chromeArg=--enable-features=Vulkan --chromeArg=--use-vulkan=swiftshader --chromeArg=--use-webgpu-adapter=swiftshader`) opens `new_page` on the `engine run web` address without a window; `evaluate_script` reports the page text empty and `adapter:google/swiftshader`; `take_screenshot` writes `evidence/devtools-page.png` (1280x720) with more than one color within 60 s, and the page shows the game (the knight on the ground under the sky).

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Full project | `engine new`, `engine init` → one function in `tools/cli/engine` | Replaces the body of `new_game` | AC-1, AC-3 |
| Check | `engine build`, `engine run` → `tools/cli/check`, and each app build → `tools/workspace` → `tools/cli/check` | Replaces `need_game` | AC-2, AC-6 |
| Picture | `engine shot` → `build_native` → the picture mode of the player | New command on a mode that exists | AC-8 |
| MCP servers | `engine new`, `engine init` → `.mcp.json`, `.codex/config.toml` → the client starts each server with `npx` | New | AC-9, AC-10, AC-11 |
| Guide paths | `engine api` → `api_search` | Added to the output without words | AC-5 |

## Decisions

- 2026-12-31 (João): the layout is `scripts/` and `assets/`, not the Unity folders. The build copies `assets/` into the player, so scripts stay out of it.
- 2026-12-31 (João): a build stops when any scaffold file is missing, also `AGENTS.md` or `CLAUDE.md`. Their text is free.
- 2026-12-31 (coordinator): `engine init` is a second command, because `engine new` refuses a folder with files and the error message needs a command that repairs.
- 2026-12-31 (coordinator): this replaces the rule of PRD-029 that `AGENTS.md` has one line about discovery. The list of names still stays in `engine api`.

- 2026-12-31 (João): the text of the agent files is free, if it helps an agent to make the best games and stays under 60 lines.
- 2026-12-31 (coordinator): `engine shot` joins this PRD, because "look at your game" is the instruction with the most value and has no usable command today.
- 2026-12-31 (João): the scaffold installs the MCP servers of `threenative-engine`, without the engine and the terrain server. This adds a third phase and three criteria, so the PRD is over the limit of 8 boxes.

## Execution Phases

#### Phase 1: `new` and `init` write the full project

**Status:** DONE
**Files:** tools/cli/engine, tools/cli/AGENTS.md, examples/ring/main.blood, examples/ring/scripts/spinner.blood, test/cli.mjs, README.md
**Implementation:** First move `Spinner` and build the ring for both targets. If a script in a subfolder does not build, stop and record the error here, because the layout depends on it. Then write the red test part `scaffold`, the shared function, `engine shot` and the text. The picture mode makes no window (`host/blood/main.blood:263` of ThreeBlood). Change the check "at most 8 lines" in `test/cli.mjs`. Update the command table, the quick start and the link to the `Spinner` source in the README.

- [x] A new game has the layout and builds, and `init` repairs a project. — proof: `node test/cli.mjs api && node test/cli.mjs scaffold && node test/cli.mjs run` — covers AC-1, AC-3, AC-4, AC-5, AC-8. — Evidence: 2026-12-31, on c67e095: `api` exit 0 at 19:27, `scaffold` exit 0 at 19:21, `run` exit 0 at 19:31; `clean` exit 0 at 18:55 on 5665f02.

#### Phase 2: A build without the project stops

**Status:** DONE
**Files:** tools/cli/check, tools/cli/engine, tools/workspace, test/cli.mjs, test/game.mjs, test/input.mjs
**Implementation:** Write the red cases first: today a folder with only `package.blood` and `main.blood` builds. Add the check and its two callers, then find each test and tool that builds a copy outside the repository. `tools/package` copies all of `tools/cli`, so the archive needs no change.

- [x] Each missing file stops each way to build, and the repository still builds its own apps. — proof: `node test/cli.mjs scaffold && node test/game.mjs && node test/input.mjs && node test/first-use.mjs` — covers AC-2, AC-6. — Evidence: 2026-12-31: `scaffold` exit 0 at 19:21 on c67e095; `game` exit 0 at 18:47 on 76b5452; `input` exit 0 at 18:03 and `first-use` exit 0 at 18:05 on 115014c; `workers` exit 0 at 19:02 and `assets` exit 0 at 19:16 (10 pass) on 5665f02, the two copied-app tests fixed in review round 2.
- [x] The download does the same. — proof: `node test/cli.mjs clean` — covers AC-7. — Evidence: 2026-12-31, `clean` exit 0 at 18:55 on 5665f02: in the Debian container a build without AGENTS.md stops and names the file and `engine init`, `engine init` repairs it and both builds pass.

#### Phase 3: A new game has its MCP servers

**Status:** DONE
**Files:** tools/cli/mcp.json, tools/cli/codex.toml, tools/cli/engine, tools/cli/AGENTS.md, tools/workspace, test/cli.mjs, README.md
**Implementation:** Two template files, written by the shared function of `new` and `init`. A section in `AGENTS.md` says when to use each server. `tools/workspace` leaves `downloads/` out of its copy. The part `mcp` of the test needs the network, so it is not in the default list.

- [x] The servers of a new game start, and a downloaded model and the web page show in pictures. — proof: `node test/cli.mjs mcp && node test/cli.mjs scaffold` — covers AC-9, AC-10, AC-11, AC-12. — Evidence: 2026-12-31, on c67e095: `mcp` exit 0 at 19:26 (five servers start with the written command, the downloaded dwarf-knight shows in a shot, devtools opens the web page, gets adapter google/swiftshader and takes a picture with more than one color) and `scaffold` exit 0 at 19:21 (the two `docs/sculpt.md` blocks build and their 1 s and 2 s shots differ).
