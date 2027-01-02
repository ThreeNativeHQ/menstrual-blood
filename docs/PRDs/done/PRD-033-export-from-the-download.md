# PRD-033 — Players of the download export to Windows and Android too

**Status:** DONE — 2026-12-31. Each acceptance box is verified.
**Priority:** P1 — João, 2026-12-31: "hook export capabilities with the engine so people using can export too".
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** [PRD-032](PRD-032-native-exports.md), ThreeBlood 1.5.2
**Lane:** branch `export-download`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

PRD-032 gave the engine five native targets, but only a clone could build Windows, macOS, Android and iOS. The download stopped with "needs a clone of the engine".

## Solution

- `tools/package` puts the ready C libraries, the sound library, the host libraries and the clip packer of Windows and Android in the download. A game build there needs no Rust and no C++ build.
- `engine setup windows` and `engine setup android` get the files that Microsoft and Google do not let us ship. Each shows the license and asks, or takes `--accept-license`.
- `engine build <target>` says before the build what is missing, and which command gets it.
- The C libraries for Android use the Clang of the NDK. With Clang 23 of the desktop the game stopped after frame 100 in the emulator: three of three stack samples were in its ARM translator (`ndk_translation`, `ResolveJumps`). CI has an older Clang, so it did not show this. With the NDK the game ends in 10 s.
- macOS and iOS need the Apple SDK, so they stay with a Mac and a clone.

**Not in this PRD:** a public release of the download, store packages, signing for a release, and a download for macOS.

## Acceptance Criteria

- [x] AC-1 [local] A clean Debian 12 with only a JDK exports the game to Windows and Android from the download. — proof: `node test/cli.mjs export` — Evidence: 2026-12-31, exit 0 on the desktop, in a container without Clang, Rust, Node or GCC.
- [x] AC-2 [local] `engine setup` gets everything on a computer without an Android SDK and without the Windows files, and a refused license installs nothing. — proof: `EXPORT_SETUP=1 node test/cli.mjs export` — Evidence: 2026-12-31, exit 0 with the real downloads of Microsoft and Google, the whole test in 148 s. The files need 640 MB and 2.6 GB on disk.
- [x] AC-3 [CI and local] The sample game exported by the download plays 5 seconds on Windows and in the Android emulator, with the picture of Linux. — proof: `node test/platforms.mjs` — Evidence: 2026-12-31. Windows Server 2025 (GitHub): 100.00% within 8 levels of Linux. Android 15 emulator (desktop): 100.00%, and both keep a `PlayerPrefs` value.
- [x] AC-4 [local] The archive stays under 250 MB, with the license of each new part. — proof: `node test/cli.mjs package` — Evidence: 2026-12-31, 204198436 bytes. DirectXShaderCompiler and the crates of both targets are new in `licenses/`.
- [x] AC-5 [local] The README and the `AGENTS.md` of a new game explain the export. — proof: "Export a game" in `README.md` — Evidence: the section and `tools/cli/AGENTS.md`.
