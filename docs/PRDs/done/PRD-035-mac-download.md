# PRD-035 — The download works on a Mac and exports to macOS and iOS

**Status:** DONE
**Priority:** P3 — a Mac user must clone and compile the engine today. João does not want to export now, only to know that it works (AC-1).
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** [PRD-033](PRD-033-export-from-the-download.md), PRD-032 of ThreeBlood and the ThreeBlood release that contains it
**Lane:** branch `mac-download`. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João, 2026-12-31: a PRD for the export gaps that CI can cover. The archive of `tools/package` is for Linux x86-64. `install.sh` refuses each other system, and `engine build macos` or `ios` needs a Mac with a clone, Rust and CMake.

CI already builds and plays the sample game on macOS and in the iOS simulator, from a clone. So this PRD proves only the packaging.

Read in the scripts on 2026-12-31, not yet run: `engine` uses `sha256sum`, `tools/workspace` and `tools/libraries` use GNU `sed -i`, and `tools/lower/build` uses `flock`. CI installs these with Homebrew. A download must work without them.

## Solution

1. A new script, `tools/package-mac <version>`, runs on a Mac and makes `unityengine-<version>-macos-arm64.tar.xz`. It has the Blood compiler for macOS, the sources, and the ready C, host and sound libraries for `macos-arm64` and `ios-sim-arm64`. The compiler and the SDK come from Xcode, so the archive has no toolchain and no Linux files.
2. `install.sh` takes the archive of the system that runs it.
3. The scripts that a game build calls work with the tools of macOS.
4. A CI job on `macos-15` packages, installs and exports. It keeps the archive as an artifact.

## Non-Goals

- Web, Linux, Windows and Android exports from a Mac.
- `engine run` on a Mac, Intel Macs, signing and notarization.
- A public release of the Mac archive. João decides that.

## Acceptance Criteria

- [x] AC-1 [shared]: With only Xcode on the `PATH` (no Rust, CMake, Node or Homebrew), `install.sh`, `engine new`, `engine build macos` and `engine build ios` work from the archive. — proof: job `mac-download` in `platforms.yml` — Evidence: Run 53092707168, job 164407816081. Xcode and the system tools built the new game, the sample and the system test for both targets.
- [x] AC-2 [shared]: The sample game exported by the download gives the picture of Linux on macOS and in the iOS simulator. — proof: `node test/platforms.mjs` in the same job, then the job `compare` — Evidence: Run 53092707168, job 164418821638. Both downloads scored 100.00% within 8 levels of Linux. The scene filled 84%.
- [x] AC-3 [shared]: The sample game links for a real iPhone with the target `ios-arm64` of ThreeBlood. It does not run. — proof: job `apple` in `platforms.yml`, `xcrun vtool -show-build` says `IOS` — Evidence: Run 53109763417, job 164460857963. Both `tools/native/build examples/game out ios-arm64` and `engine build iphone` linked the sample with its GLB models. Both binaries reported `platform IOS`.
- [x] AC-4 [local]: The Linux download still installs, and exports to Windows and Android. — proof: `node test/cli.mjs package && node test/cli.mjs export` — Evidence: At a004e77, both commands passed on Linux. The archive was 204313936 bytes. Debian 12 built the Windows and Android games.
- [x] AC-5 [shared]: The Mac archive has the license of each part and no path of the build computer. — proof: the package test in the job `mac-download` — Evidence: Run 53092707168, job 164407816081. The package test checked the licenses, numeric owners and build paths in the extracted files.

## Review notes

- ThreeBlood 1.7.0 builds the decoder for iPhone. A device run is out of scope.
- ThreeBlood commit `1bb146c` fixes the last review finding. Concurrent builds on macOS shared a decoder cache without a lock. The fix comes with the release after 1.7.0.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Mac download | `install.sh` → `engine build macos` or `ios` → `tools/native/build` | Added beside the clone, which still works | AC-1, AC-2 |
| iPhone build | `tools/native/build <game> <folder> ios-arm64` → `tools/native/target.sh` | The `iphone` command also uses this target | AC-3 |

## Execution Phases

#### Phase 1: A game builds from ready libraries with the tools of macOS

**Status:** DONE
**Files:** tools/threeblood.version, tools/native/target.sh, tools/libraries, tools/workspace, tools/lower/build, tools/cli/engine, .github/workflows/platforms.yml
**Implementation:** Take the new ThreeBlood release. Give macOS and the simulator their own names in `tools/libraries`, because both are `other` today. Remove the GNU tools from the CI job `apple` first, and record what fails. Run 53086615614, job 164388380447, failed in BSD sed with `invalid command code f` before the simulator build finished.

- [x] The job `apple` is green without the Homebrew tools, and it links the game for a real iPhone. — proof: job `apple` in `platforms.yml` — covers AC-3. Run 53092707168 passed on macOS and the simulator without the GNU tools. Run 53109763417 passed both Apple jobs and the device link.

#### Phase 2: The archive installs and exports on a clean `PATH`

**Status:** DONE
**Files:** tools/package-mac, tools/cli/install.sh, tools/cli/engine, test/cli.mjs, .github/workflows/platforms.yml, README.md
**Implementation:** Reuse the license list of `tools/package`. The export step runs with a `PATH` of only system folders.

- [x] The job `mac-download` installs the archive and exports both games. — proof: job `mac-download` in `platforms.yml` — covers AC-1, AC-2, AC-4, AC-5. Run 53092707168 passed all nine jobs. Artifact 18383836070 has the installer and the archive. The SHA-256 matches.
