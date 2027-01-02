# PRD-057 — The engine download is small, and each target arrives at its first use

**Status:** IN PROGRESS — 2027-01-02: Phases 1-3 are done; AC-1 to AC-5 and AC-7 are verified. Phase 4 and AC-6 are Deferred (coordinator, D40, 2027-01-02): it ships nothing and João decides.
**Priority:** P2 — each Linux user downloads the Windows and Android files, also when they build only for Linux or the web (AC-1).
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** PRD-029, PRD-033, PRD-035
**Lane:** DeepSeek V4.1 Flash max. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João, 2027-01-01: "Are we shipping with all mobile platforms by default? shouldnt this be added on demand? so our initial download is faster? check windows/macos junk also."

The spike of 2027-01-01 took the public archive of 0.1.1 apart. It changed no code.

| Part of `unityengine-0.1.1-linux-x64.tar.xz` | Unpacked MB | Compressed MB | Needed by |
|---|---:|---:|---|
| `clang-23` | 246.0 | 62.3 | each build |
| `lld` | 145.0 | 32.5 | each build |
| `.blood/threads-*`, the Blood compiler for threads | 122.6 | 29.3 | web builds |
| Android libraries | 45.3 | **23.5** | `engine build android` only |
| Linux libraries and the sysroot | 97.4 | 18.0 | Linux builds |
| The Blood compiler | 52.8 | 17.5 | each build |
| Windows libraries | 43.0 | **12.7** | `engine build windows` only |
| Web libraries | 9.7 | 1.4 | web builds |
| **The whole archive** | **801.9** | **204.2** | |

Each part was compressed alone with `xz -6`, so the parts do not add up exactly to the archive. The table leaves out the sources, `std` and the licenses.

What the spike found:

- **Windows and Android are 36.1 MB, 18% of the download.** These files are of no use alone. A Windows or Android build already stops until the user runs `engine setup windows` or `engine setup android`, which downloads much more from Microsoft or Google. So the on-demand step exists, and it only has to get our files too.
- **Most of the Android part is junk.** `SDL3.aar` has the SDL library for four processors, test libraries and headers. The build takes only `classes.jar` from it. The `.aar` is 16.7 MB compressed, and `classes.jar` is 0.08 MB. The ARM64 library that the build uses is a separate file beside it.
- **`.blood/threads-*` is not stripped.** `strip` takes it from 29.3 to 23.5 MB, and the stripped program still prints its version. A build with it was not run.
- **The Linux download has no macOS or iOS files.** The Mac has its own archive, which is not public. Its CI artifact is 61.6 MB and has the libraries for macOS, the iOS simulator and the iPhone. The size of each of them was not measured.
- **A finished game has only the files of its own target.** `tools/native/build` selects them by target.
- **ThreeBlood has no such download.** It is a git clone, and `tools/native/setup <target>` gets the libraries of one target.

João, 2027-01-01, after the spike: postpone each part that can be postponed. The public archive of 0.1.1 was split into these parts on 2027-01-01, each packed with `xz -6`. The web part was stripped, and the Android part has the small `SDL3.aar`. A build from the split parts is not proven yet.

| Download | When | Measured MB |
|---|---|---:|
| Start: Blood compiler, `std`, engine source, the C libraries that `engine check` copies | `install.sh` | **25.4** |
| Compiler pack: `clang-23`, `lld` | The first build of any target | 94.9 |
| Web pack: stripped threads compiler, web libraries | The first web build | 24.9 |
| Linux pack: libraries, sysroot | The first Linux build | 17.2 |
| Windows pack | `engine setup windows` | 12.9 |
| Android pack, without the junk | `engine setup android` | 6.8 |

A user who builds only for the web gets about 146 MB in total, not 204 MB. With a split of only Windows and Android, the first download is about 162 MB.

`clang-23` and `lld` are the largest part, about 95 MB. The official LLVM build supports about 20 processor families, and the engine needs three: x86-64, ARM64 and WebAssembly. The saving of an own LLVM build is not measured.

**Why nobody saw it grow:** the limit in `tools/package` and `test/cli.mjs` is 250 MB, and CI packs only the Mac download. The archive was 157 MB before the Windows and Android files, and 204 MB after them.

**FTLC cannot replace `clang-23` and `lld` without a large fork.** João proposed [FTLC](https://github.com/rysana-os/ftlc), one program of 33 MB, 6.7 MB compressed. Version 0.6.2 ran on the Debian laptop on 2027-01-01:

| Need | Result | Possible patch |
|---|---|---|
| Read the LLVM IR of Blood | Fails: `unexpected character '@'` | A C output in Blood. Its LLVM output is about 64,000 lines |
| Link `libSDL3.a` | Fails: `FTLC does not link prebuilt objects or libraries` | [Issue 384](https://github.com/rysana-os/ftlc/issues/384) has a patch for native objects: C on x86-64 Linux only, for 0.4.25 and 0.4.26, not audited |
| Use a shared library at run time | **Works** with `-fdlopen`: a call into `libvulkan.so.1` gave version 1.4 | None. wgpu-native and SDL were not tried |
| Web build with threads | No threads in its WebAssembly, [issue 544](https://github.com/rysana-os/ftlc/issues/544) is open | New work in FTLC |
| Android and iOS | No such target in its documentation | New work in FTLC |

A fork can thus help Linux builds first. The web still needs clang, so a user who builds for the web saves nothing. The frame rate of a game that FTLC compiles is unknown.

## Solution

1. `tools/package` makes the start archive and one pack for each other row of the table. A pack has its files at the paths of today, and the licenses of its parts.
2. `tools/package` makes the packs first and writes their SHA-256 into the start archive.
3. One function in `tools/cli/engine` gets a pack of its own version, checks its SHA-256 and unpacks it into the engine folder. It uses `ENGINE_URL`, as `install.sh` does. An interrupted download leaves no half pack, and two builds at once download it one time.
4. The first web or Linux build gets its packs by itself, after one line with the name and the size. `engine setup web` and `engine setup linux` get them early, for work without internet. Windows and Android keep their setup command, because Microsoft and Google ask for a license. `need_system` also looks for these two packs, because an engine update needs them again.
5. `tools/package` strips `.blood/threads-*`, and replaces `SDL3.aar` with one that has only `classes.jar`.
6. One file, `tools/package-budget`, has the largest size of each download. `tools/package` and `tools/package-mac` stop when a file is over its budget, so a release cannot be larger by mistake. They also stop when the start archive has a file of another target. A larger budget is a change of this file that a reviewer sees.

   | Download | Measured MB | Budget MB |
   |---|---:|---:|
   | Start | 25.4 | **30** |
   | Compiler | 94.9 | 100 |
   | Web | 24.9 | 28 |
   | Linux | 17.2 | 20 |
   | Windows | 12.9 | 15 |
   | Android | 6.8 | 10 |
   | Mac, one archive | 61.6 (CI artifact) | 79 |

   These sizes are from 0.1.1. Phase 2 measures the sizes of today. Set each budget to at most 20% over the real size, and keep the start archive at 30 MB or less. On the branch, version 0.0.1-test with ThreeBlood v1.9.0: start 25,939,292 bytes; compiler 94,910,252; web 25,060,660; linux 19,597,368; windows 14,264,556; android 8,356,764. The Android budget rose from 8 MB to 10 MB and the Mac budget rose from 65 MB to 79 MB because the v1.9.0 sound library is larger; the Mac artifact is 66,186,620 bytes in platforms run 53284631652, and each budget above is at most 20% over these.
7. A new job, `linux-download` in `platforms.yml`, runs `tools/package` and the package test, as `mac-download` does for the Mac. It writes the size and the budget of each file to the job summary.
8. Measure a smaller LLVM before a decision about it: three processor families, clang and lld in one program (`LLVM_TOOL_LLVM_DRIVER_BUILD`), and, if possible, no C and C++ front end, because a game build gives clang only LLVM IR. João decides, because the project must then build and host its own compiler.

## Non-Goals

- A split of the Mac archive. It is not public, and its parts are not measured.
- A change in ThreeBlood.
- The size of a finished game.

## Acceptance Criteria

- [x] AC-1 [local]: The start archive is at most 30 MB. In it, `engine new` and `engine check` work without internet. The test fails before the change. — proof: `node test/cli.mjs package` — Evidence: 2027-01-02, start archive 25,939,292 bytes; `node test/cli.mjs package` exit 0 on the Debian laptop, including `engine new` and `engine check` from the start archive with `ENGINE_URL=http://127.0.0.1:1`.
- [x] AC-2 [local]: On a clean Debian 12, the first Linux build and the first web build of a new game get only their own packs. The second builds work without internet. — proof: `node test/cli.mjs clean` — Evidence: 2027-01-02, `node test/cli.mjs clean` exit 0 on the Debian laptop; a clean Debian 12 container builds web with only compiler and web packs and Linux with only compiler and linux packs, then both build offline, with no Windows or Android pack requested.
- [x] AC-3 [local]: After `engine setup windows` and `engine setup android`, the sample game builds for both. Without the pack, each build stops and names the setup command. — proof: `node test/cli.mjs export` — Evidence: 2027-01-02, `node test/cli.mjs export` exit 0 on the Debian laptop; a clean Debian 12 container refuses Windows and Android without packs and names `engine setup`, then both setup commands get their packs and build offline.
- [x] AC-4 [local]: A pack with a wrong SHA-256 and an interrupted download install nothing, and the next setup works. — proof: `node test/cli.mjs export` — Evidence: 2027-01-02, the same export run: a wrong compiler SHA-256 fails with `wrong SHA-256` and leaves no toolchain, web files or pack state except the empty lock files; an interrupted compiler download leaves no toolchain or pack state except the empty lock files; two concurrent setups succeed and each pack is requested once.
- [x] AC-5 [local]: The start archive and each pack have the license of each part that they ship. — proof: `node test/cli.mjs package` — Evidence: 2027-01-02, `node test/cli.mjs package` exit 0 on the Debian laptop; every license file named by the test is present and non-empty in the start archive and in each of the five packs, and `mac-download` passed the Mac license check in platforms run 53243690113.
- [ ] AC-6 [local]: The size of `clang-23` and `lld` with three processor families is measured, and a web, Linux, Windows and Android build passes with them. João's decision is recorded here. — proof: the sizes and the build results in this file — Evidence: Deferred (coordinator, D40, 2027-01-02): it ships nothing and João decides.
- [x] AC-7 [shared]: CI fails when a download is over its budget or when the start archive has a file of another target. — proof: the job `linux-download` passes, and `node test/cli.mjs package-budget` fails a file that is 1 byte over and a start archive with a `.dll` — Evidence: 2027-01-02, `node test/cli.mjs package-budget` exit 0 on the desktop; platforms run 53294908646 passed 10/10 on 9070fc6, including `linux-download` and `mac-download`.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Packs | `engine build` or `engine setup` → release file → engine folder → build | Replaces the copies in the one archive | AC-1, AC-3, AC-4 |
| Size budget | `tools/package-budget` → `tools/package`, `tools/package-mac` → `linux-download`, `mac-download` | Replaces the limit of 250 MB | AC-7 |
| Smaller shared parts | `tools/package` → web pack and Android pack | Replaces the full files | AC-1, AC-2, AC-3 |

## Execution Phases

#### Phase 1: Remove the waste

**Status:** DONE — 2027-01-02
**Files:** tools/package, test/cli.mjs
**Implementation:** Strip the threads compiler and keep only `classes.jar` of `SDL3.aar`. Record the new archive size.

- [x] The archive is smaller, and the web and Android builds pass. — proof: `node test/cli.mjs package`, `clean` and `export` — covers a part of AC-1 and AC-2. Evidence: start archive 25,939,292 bytes (from 204,219,192); package, clean and export exit 0 on the Debian laptop.

#### Phase 2: Each target on demand

**Status:** DONE — 2027-01-02
**Files:** tools/package, tools/package-common, tools/cli/engine, test/cli.mjs, README.md, docs/guide.md
**Implementation:** Write the failing size test first. Then split the archive, and add the function that gets a pack. The package test reads the files of each target from its pack. Update "about 200 MB" in the README.

- [x] The start archive works alone, and each pack arrives at its first use. — proof: `node test/cli.mjs package`, `clean` and `export` — covers AC-1 to AC-5. Evidence: package, clean and export exit 0; AC-1 to AC-5 above.

#### Phase 3: The size budget in CI

**Status:** DONE — 2027-01-02: platforms run 53294908646 passed 10/10 on 9070fc6, including `linux-download` and `mac-download`.
**Files:** tools/package-budget, tools/package, tools/package-mac, test/cli.mjs, .github/workflows/platforms.yml
**Implementation:** Write the two failing cases first. Then replace the limit of 250 MB, and add the job.

- [x] A download over its budget stops the package and CI. — proof: `node test/cli.mjs package-budget` and the job `linux-download` — covers AC-7. Evidence: platforms run 53294908646 passed 10/10 on 9070fc6.

#### Phase 4: Measure a smaller compiler

**Status:** Deferred (coordinator, D40, 2027-01-02) — it ships nothing and João decides.
**Files:** this PRD
**Implementation:** Build LLVM 23.1.7 on the Debian laptop with the targets `X86;AArch64;WebAssembly`, first as two programs and then as one. Check first that no game build gives clang a C file. Compare the sizes with the same `xz -6`. Ship nothing in this phase.

- [ ] The sizes and João's decision are in this file. — covers AC-6. Deferred (coordinator, D40, 2027-01-02): it ships nothing and João decides.
