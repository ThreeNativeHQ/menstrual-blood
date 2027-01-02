# PRD-032 — One game on Linux, Windows, macOS, Android and the iOS simulator

**Closed:** 2026-12-31, merged as `ecf9230`, archived to `done/`.

**Status:** DONE — 2026-12-31. Each acceptance box is verified.
**Priority:** P1 — João, 2026-12-30: "please get this native exports working", and "add all to README.md".
**Complexity:** 8 (HIGH)
**Owner:** João
**Depends on:** ThreeBlood PRD-007 (merged as 3e41b21) and PRD-028 (two threads, merged as 9acfb8e)
**Lane:** branch `native-exports`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

ThreeBlood has a new native host in Blood for five systems. The app and the host are one program, so there is no `app.so` for a host to load. The old Rust host is gone, and with it the way this engine built its Linux player.

## Solution

- `tools/native/build <game> <out> [target]` calls the build of ThreeBlood with `ENGINE=<this folder>`. That build calls `tools/workspace` and `tools/lower/build` here.
- `tools/native/target.sh` gives the C builds (Box3D, Recast, codecs, meshoptimizer, platform) the compiler flags of each target. `tools/native/threads.h` has the threads of Windows, Apple and Linux.
- `tools/platform/bridge.c` and `tools/prefs.c` ask each system for its name, folders, language and settings.
- `tools/native/library` keeps the headless `app.so` for speed runs without a window.
- The download has the ready native libraries, so `engine build linux` needs no Rust and no CMake. The other systems need a clone.

**Not in this PRD:** store packages, signing for a release, real iPhones, `OnApplicationPause`, and speed claims for the new systems.

## Acceptance Criteria

- [x] AC-1 [local] The Linux player is one program, and the tests that build it pass. — proof: `node test/build.mjs`, `game.mjs`, `animation/picture.mjs`, `assets.mjs`, `input.mjs`, `bridge.mjs` — Evidence: 2026-12-30 and 31, all six exit 0 on the desktop. Two corrections of `input.mjs`: the new host reads one notch for each wheel click, and the virtual keyboard does not repeat keys
- [x] AC-2 [local] The processor-limited speed cases are not slower than with ThreeBlood 1.4.0. — proof: lanes ua026o and ua026p, old host against new host — Evidence: the table in [Speed](#speed). The main thread is faster in five of six scenes. The empty scene is equal in a repeat with 15 pairs
- [x] AC-3 [CI] The sample game plays 5 seconds on Windows, macOS, the Android emulator and the iOS simulator, its picture matches Linux, and a `PlayerPrefs` value stays. — proof: `.github/workflows/platforms.yml` — Evidence: [run 52947859173](https://github.com/ThreeNativeHQ/bloodvolt/actions/runs/52947859173) on the branch and [run 52960217588](https://github.com/ThreeNativeHQ/bloodvolt/actions/runs/52960217588) on `main`, 2026-12-31, with two threads. Each of the four pictures is 100.00% within 8 levels of Linux, and each second start reads the value of the first
- [x] AC-4 [local] The download builds a Linux game on a clean Debian 12 without Rust. — proof: `node test/cli.mjs package`, `node test/cli.mjs clean` — Evidence: 2026-12-31, all parts of `test/cli.mjs` exit 0. In a clean container without network the first Linux build of the ring took 23 s
- [x] AC-5 [local] The README lists each target, what its build needs and where it is tested. — proof: "Export a game" in `README.md`

## Speed

2026-12-31, RTX 2080, old host (ThreeBlood 1.4.0, `29e0b46`) against new host with two threads (`1c25c0d`, the same code as `9acfb8e`). Three alternating pairs, load 6 to 13, median of p50 in ms:

| Scene | Main, old | Main, new | Frame, old | Frame, new |
|---|---:|---:|---:|---:|
| game | 0.1752 | 0.1697 | 0.3753 | 0.3638 |
| stress | 0.8702 | 0.8235 | 1.1016 | 1.1012 |
| characters | 0.2070 | 0.1939 | 0.3025 | 0.2952 |
| cubes | 0.3340 | 0.3236 | 0.3355 | 0.3330 |
| particles | 0.0819 | 0.0795 | 0.2150 | 0.2028 |
| empty | 0.0522 | 0.0542 | 0.1331 | 0.1233 |

- The new host wins 3 of 3 pairs on the main thread in game, stress and characters, and 2 of 3 in cubes and particles. One new run of cubes was an outlier (0.5400), with no known cause.
- The empty scene lost 0.002 ms here. In a repeat with 15 pairs it is 0.0535 to 0.0529 ms, so the loss was noise.
- In a repeat of cubes with 10 pairs the main thread is faster (0.3549 to 0.3484), but the frame is 1.1% slower (0.357 to 0.361) and its p95 goes from 0.468 to 0.512. The next official round looks at this p95.
- The graphics card needs 0.7% more time in stress and 1.0% more in characters.
- The first version of the host had one thread. It was 30 to 64% slower on the main thread, so the merge waited for the second one.
