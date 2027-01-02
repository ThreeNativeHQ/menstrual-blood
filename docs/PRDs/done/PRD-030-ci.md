# PRD-030 — A light CI: our tests, one picture and a few speed checks

**Closed:** 2026-12-31, PR #2, archived to `done/`.

**Status:** DONE — 2026-12-31. Every phase and acceptance box verified.
**Priority:** P1 — Several lanes land on `main` each day, and only a person or an agent that remembers the tests stops a regression.
**Complexity:** 5 (MEDIUM)
**Owner:** João
**Depends on:** None
**Lane:** DeepSeek V4.1 Flash max. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João, 2026-12-30: "create a PRD for our CI, we should lock in some performance smoke tests", "not something heavy, just our test runs, then some smoke tests for things that cannot regress", "pixel checks in a scene covering many major features".

What exists:

- `test/` has one file for each area. They compare with Unity results in `test/golden/`, so they need no Unity. No command runs all of them.
- `tools/speed-gate` and most `test/*-speed.mjs` need a quiet desktop, an NVIDIA card or the Unity player. A free runner has none of these.
- The stress scene covers sun shadows, animated characters and many objects. It has no texture, transparency, particle, physics, sky or small light.
- The repository has no workflow.

Checked on 2026-12-30:

| Fact | Result |
|---|---|
| Do jobs start? | ✅ This repository is public. An `ubuntu-24.04` job passed today in ThreeBlood, which is public too. A `macos-15` job there got no runner. |
| `tools/setup` on the Debian laptop | ✅ 15 s |
| Tools that a build needs | ⚠️ The README lists Clang and `wasm-ld` 23.1.7. The builds also need `llvm-ar`. Without it, each test that builds stops with `llvm-ar: command not found`. |
| Size of LLVM 23.1.7 for Linux | ⚠️ 1.9 GB as `.tar.xz`. `tools/package` already takes only the needed programs from it. |
| Linux pictures without a graphics card | ⚠️ The host stops with `refusing the CPU adapter llvmpipe`. The variable `STRESS_CPU_ADAPTER` of the pinned ThreeBlood host permits it. The equality with Unity is **unverified**. |
| Browser pictures with lavapipe under Xvfb | ❌ Chromium loses the WebGPU device or gives empty pictures in `build`, `lights`, `objects`, `render` and `game browser`. SwiftShader is **unverified**. |
| Tests that passed on 4 laptop cores without a card | ✅ `math` 23 s, `scripts` 28 s, `physics` 69 s, `particles` 13 s, `navigation` 49 s, `animation` 23 s, `gameplay` 34 s |
| Tests that failed there | ⚠️ `build` 385 s with the Rust build, `lights` 111 s, `objects` 170 s, `render` 179 s, `mesh` 98 s, `assets` 209 s (1 of 8 parts), `game browser` 87 s, `game linux` 101 s. `language` failed after 2 s with `unbound_name: UnityEngine` in `std/nav.blood`, which has no relation to the card. |
| Noise of equal builds with `drive.py`, 5 runs of 1 s | ✅ Largest difference: `transforms1` 9%, `updates` 4%, `boxes` 4%, `agents` 1% |

## Solution

**One command, `tools/ci`, for a PC and for GitHub.** The workflow only installs the tools and calls it. A lane runs the same command before it lands, so no work waits for GitHub.

| Part | What it runs | What it stops |
|---|---|---|
| `tools/ci tests` | Each `test/*.mjs`, except a short list with one reason for each file | Wrong values, wrong API, broken builds |
| `tools/ci picture` | One scene with many features, in the browser and on Linux, against the Unity picture | Broken rendering |
| `tools/ci speed` | Exact counts, then the new build against the old build on the same machine | Slower code, more work for each frame |

**Tests.** The command finds the files itself, so a new test runs without a change here. The list of exceptions starts with the files that need Unity, NVIDIA or a quiet PC: `animation-speed`, `game-start`, `math-speed`, `object-speed`, `particles-speed`, `physics-speed`, `render-speed`, `script-speed`, `scripts-speed`, `transform-speed`. `release` repeats the setup, so it stays out too.

**Picture.** A new small scene in `test/smoke/`, with a C# twin that `tools/oracle/run` draws in Unity. One fixed moment, 1280×720:

- a textured floor, a metal sphere, a transparent cube, a sprite and a line
- a sun with shadows, a point light, a spot light and a sky
- the animated warden of the sample game at a fixed time of its clip
- boxes at rest after a fixed number of physics steps
- particles at given positions, so that no random number changes the picture

A software driver draws it: Mesa lavapipe for Linux, and lavapipe or SwiftShader for Chromium. The limit is the one of the roadmap: 99% of the pixels within 8 levels of Unity. A failed run keeps both pictures and their difference as a download.

**Speed.** A free runner is a shared machine, so a limit in milliseconds gives false alarms. Two kinds of checks do not depend on the machine:

1. **Exact counts** of the smoke scene after warm-up: draw calls, uploaded bytes, new GPU buffers, host calls, Wasm imports and memory growth. `test/reference/gpu.mjs` counts all but the growth already. A higher count fails. A planned change edits the numbers in the same commit.
2. **New against old.** The command builds the merge base and the new commit, then runs `bench/cases/drive.py` for both in turn: `transforms1`, `updates`, `boxes`, `agents`. It needs no graphics card. It fails when the median of the new build is more than 25% slower, twice in a row.

The 25% is a start value. Phase 3 measures equal builds first and changes the limit if the noise needs it. Small losses stay the work of the official rounds in `tools/speed-gate`.

**Workflow.** `.github/workflows/ci.yml`: Ubuntu 24.04, on each pull request and each push to `main`. Thirteen jobs run side by side, one for each part. A new push cancels the old run. It has read access only, no secrets, and actions pinned by commit. It caches the needed LLVM programs, the ThreeBlood tools, the Rust build and the Playwright browser.

**Files this lane owns:** `.github/workflows/ci.yml`, `tools/ci`, `test/smoke/`, `test/smoke.mjs`, `test/golden/smoke/`

It also moves the LLVM download of `tools/package` into a script that both use, and adds `llvm-ar` to the README.

### Risks

1. ⚠️ Software drivers can differ from the graphics card at edges and in shadows. Phase 2 tests this first. If the picture stays under 99%, find the feature that differs and record it. Do not lower the limit for the whole picture.
2. ⚠️ Chromium can refuse WebGPU without a card. Then the browser half runs with SwiftShader (`--use-webgpu-adapter=swiftshader`).
3. ⚠️ GitHub deletes caches that nobody uses for 7 days. The next run then downloads 1.9 GB again.

## Non-Goals

- Official speed numbers, or a comparison with Unity and Godot. `tools/speed-gate` on the quiet desktop does that.
- macOS, Windows, phones and paid or own runners.
- Releases, deploys and packages.
- A rule on GitHub that blocks a merge. João can switch it on later.

## Acceptance Criteria

- [x] AC-1 [local] `tools/ci tests` runs each test file that is not on the list of exceptions, prints one line with result and time for each, and exits 1 when one fails. — proof: `tools/ci tests` — Evidence: a temporary `test/zzz-temp.mjs` with a failing assert printed `fail zzz-temp 0.0 s` and its log, then `tests: 0 passed, 1 failed, 11 skipped`, exit 1; `tests 4/3`, `tests 0/3` and `bogus` exit 2; run 52905536149 ran all 33 tests with one line each (32 passed, 1 failed).
- [x] AC-2 [local] The smoke scene equals the Unity picture on at least 99% of the pixels within 8 levels, in the browser and on Linux, with a software driver. — proof: `tools/ci picture` — Evidence: run 52942873875 on the runner (software drivers, `STRESS_CPU_ADAPTER=1`): `smoke browser 0.9920171440972222`, `smoke Linux 0.9922591145833334`, `pass picture 174.9 s`; on this PC with the graphics card: browser 0.9920692274305556, Linux 0.9921733940972223. With the new host (ThreeBlood `9acfb8e`), run 52961639056 attempt 2: the same `smoke browser 0.9920171440972222`, `smoke Linux 0.9922591145833334`, `pass picture 162.4 s`, `pass features 133.6 s`; on this PC 0.9920692274305556 and 0.9921733940972223.
- [x] AC-3 [local] The picture check fails when one feature of the scene is missing. The test removes each feature in turn. — proof: `node test/smoke.mjs features` — Evidence: the 12 Unity fractions in `test/golden/smoke/values.json` (0.1179 for Sun to 0.9762 for Particles); `features` requires the engine fraction below 0.99 and within 0.02 of the Unity value. On this PC all 12 pass in the browser and on Linux: Floor 0.3800 (Unity 0.3849), MetalBall 0.9655 (0.9716), GlassBox 0.9533 (0.9609), Board 0.9636 (0.9710), Line 0.9675 (0.9753), Sun 0.1151 (0.1179), PointLamp 0.6560 (0.6527), SpotLamp 0.9409 (0.9482), Sky 0.7138 (0.7184), Warden 0.9466 (0.9514), Boxes 0.9324 (0.9384), Particles 0.9684 (0.9762); an empty picture has fraction 0 and fails the 0.02 check.
- [x] AC-4 [local] The counts of the smoke scene are equal to the recorded ones, and one extra draw call for each frame fails. — proof: `tools/ci speed` — Evidence: `test/golden/smoke/counts.json`: each frame of the whole scene after a warm-up draws 12 times, uploads 608 bytes (buffers and textures), makes 0 GPU buffers and 1 host call; 1 Wasm import, 0 bytes of Wasm memory growth. The graphics card (this PC, RTX 2080) and the runner (software card, run 52949451234, `pass counts 105.4 s`) give the same six numbers; with the new host (ThreeBlood `9acfb8e`) run 52961639056 gives the same six (`pass counts 154.3 s`) and so does this PC. Red: one more cube with its own material printed `draws: expected 12, measured 13`, exit 1; the floor texture applied again every frame printed `uploadBytes: expected 608, measured 1409124`, exit 1.
- [x] AC-5 [shared] Ten comparisons of two equal builds pass on the GitHub runner, and a build with 1.5 times the work in `Update` fails. — proof: workflow `ci`, job `speed`, with temporary commits in the pull request (`workflow_dispatch` needs the workflow on main) — Evidence:

  Ten comparisons of equal builds, run 52953065230 (head `b7d731b`, `BASE_COMMIT` = the commit itself, one build for both sides, `no file of the build differs`): all ten passed. The change of the median of each case:

  | Case | Ten changes, % | Largest | Median |
  |---|---|---:|---:|
  | transforms1 | +0.7 +0.7 +0.2 -0.5 +1.0 -0.2 -0.3 +0.0 -0.0 -1.2 | 1.2% | +0.0% |
  | updates | -4.2 +4.1 +1.6 +0.2 -3.4 +4.7 -2.3 -1.3 +0.8 +0.0 | 4.7% | +0.1% |
  | boxes | -0.8 -2.4 +0.2 +0.8 -2.7 +0.3 -1.1 -2.8 -0.2 -0.0 | 2.8% | -0.5% |
  | agents | -0.5 -0.6 +0.6 -0.2 -1.0 -0.8 +1.0 -0.5 +1.0 +1.8 | 1.8% | -0.3% |

  The largest noise is 4.7% (`updates`), below 12%, so the limit stays 25% and the rounds stay 3. The right build passes against the merge base: run 52949451234 (head `05b668d`, old `193eddd`): transforms1 -0.4%, updates -0.3%, boxes +1.8%, agents -0.8%, `pass compare 227.1 s`. Red: 15000 counters instead of 10000 in the case `updates` (1.5 times the work in `Update`), run 52959938981 (head `f35c96d`): `speed-compare: bench/cases differs between the two commits: the two sides do different work`; transforms1 +1.4% pass, `updates main old 0.065 ms new 0.096 ms +48.2% over the limit, measured again`, boxes -5.5% pass, agents +0.2% pass; then only `updates` a second time: `updates main old 0.065 ms new 0.095 ms +46.8% FAIL (measured again)`, `speed: 3 passed, 1 failed`, `fail compare 310.3 s`.
- [x] AC-6 [shared] A pull request gets a result from all jobs in at most 15 minutes with a filled cache. — proof: workflow `ci` on the pull request of this PRD — Evidence: run 52961639056 attempt 2 (head `a5b59e1`, ThreeBlood and build caches filled; the same run repeated on the pull request): all 15 jobs green; the jobs started 4 s after the run started (run started 12:27:44, jobs 12:27:48-49) and the longest job took 14 min 43 s: `tests (7)` (first-use 164.0 s, navigation 50.4 s, workers 185.3 s; its install took 7.9 min because the apt mirror was slow that once, the other jobs' installs took 1.1 to 1.2 min). The other jobs: tests (2) 11 min 25 s, tests (4) 8 min 34 s, speed 7 min 13 s, tests (5) 6 min 22 s, tests (13) 6 min 18 s, picture 5 min 57 s, tests (6) 5 min 24 s, tests (8) 4 min 59 s, tests (1) 4 min 25 s, tests (12) 3 min 56 s, tests (10) 3 min 5 s, tests (9) 2 min 30 s, tests (11) 2 min 26 s, tests (3) 1 min 38 s.

## Integration Ledger

| Capability | Reachable consumer/trigger | Replaces / disposition | Evidence |
|---|---|---|---|
| One command for all checks | A lane or the workflow → `tools/ci` → `test/*.mjs` | Nothing. The single test commands stay. | AC-1 |
| Checks on GitHub | Pull request or push → `.github/workflows/ci.yml` → `tools/ci` | Nothing | AC-6 |
| LLVM download | `tools/package` and the workflow → one script | The lines in `tools/package` move | AC-6, `node test/cli.mjs` |

## Decisions

- 2026-12-30 (João): Keep it light: our tests and a few smoke tests. The scene is our choice.
- 2026-12-30 (Claude): The rule "ignore CI" is about unpaid runners. Linux runners are free for a public repository, and jobs start. The local command stays the proof for a lane, so a GitHub failure outside our control blocks nobody.
- 2026-12-30 (Claude): A new scene, not the stress scene. The stress scene misses most features, and 10,000 objects are slow on a software driver.
- 2026-12-30 (Claude): No limits in milliseconds. A shared runner changes its speed from run to run.
- 2026-12-31 (DeepSeek lane): The install caches ThreeBlood, `.blood` and `tools/*/.cache`, and builds `test/forms/app` for wasm, web and Linux once before saving, because every job had rebuilt the C libraries and the lower compiler.
- 2026-12-31 (DeepSeek lane): `tools/ci tests <part>/13` deals the sorted tests round-robin; fewer parts put a job past 15 minutes, and one test varies by a third between runs.
- 2026-12-31 (DeepSeek lane): The composite action `.github/actions/install` holds the install that both jobs use.
- 2026-12-31 (DeepSeek lane): Browser picture tests wait for the `mapAsync` promise of a readback before the next frame, because the test drives frames faster than the readback arrives.
- 2026-12-31 (DeepSeek lane): Render scenes 57 and 58 (4x MSAA) differ in the browser with SwiftShader; with `STRESS_CPU_ADAPTER` the test prints a `skip` line for them and keeps the Linux comparison.
- 2026-12-31 (DeepSeek lane): AC-6 says "all jobs": the tests have thirteen parts, one job each.
- 2026-12-31 (DeepSeek lane): The workflow installs `python3-pil` and `tools/ci` runs `node test/speed.mjs round`, because the runner's python3 has no Pillow.
- 2026-12-31 (DeepSeek lane): Under `STRESS_CPU_ADAPTER` the browser play-through of `test/game.mjs` prints a `skip` line; the twin and the Linux play-through still run.
- 2026-12-31 (DeepSeek lane): Xvfb's auto-repeat typed a held key 23 extra times; Xvfb now runs with `-r`, every event ends with a `getmouselocation` round trip instead of a fixed sleep, and the AC-3 check names the first differing event.
- 2026-12-31 (DeepSeek lane): `test/cli.mjs` uses `hidden-display` when it is on PATH, else `xvfb-run -a`; `test/input.mjs` compares `Application.persistentDataPath` with `os.homedir()`.
- 2026-12-31 (DeepSeek lane): The workflow uses Node 20.19.6 through `actions/setup-node` pinned by commit.
- 2026-12-31 (DeepSeek lane): With only lavapipe visible the browser compositor needs `--use-vulkan=swiftshader` together with `--use-angle=swiftshader`; `test/reference/browser.mjs` adds it when `STRESS_CPU_ADAPTER` is set.
- 2026-12-31 (DeepSeek lane): The smoke scene reads its mask from the time at its start, so `SMOKE_WITHOUT=1 tools/oracle/run test/smoke/unity <out>` draws the whole picture and each picture without one feature and writes their fractions into `values.json`. The warden is the glb of `examples/game`; the Unity case uses the FBX of `test/game/fbx.py`, which now keeps meshes on a bone (the sigils).
- 2026-12-31 (DeepSeek lane): `features` requires the engine's fraction below 0.99 and at most 0.02 away from the Unity fraction in `values.json`; an empty picture has fraction 0 and fails the 0.02 check.
- 2026-12-31 (DeepSeek lane): The warden glb arrives over the network and the app builds the scene in the frame that receives it, so the test ticks one frame, waits for the response body, ticks three frames, asserts `window.objects > 0` and waits two animation frames before the screenshot.
- 2026-12-31 (DeepSeek lane): The scene avoids the engine differences listed under "Engine differences found by the scene"; a green picture does not prove those cases.
- 2026-12-31 (DeepSeek lane): The workflow job `picture` uses the shared install action, runs `tools/ci picture` with `SMOKE_PICTURES`, and on failure uploads the pictures and their difference with `actions/upload-artifact` pinned by commit.
- 2026-12-31 (DeepSeek lane): `uploadBytes` counts the bytes of `queue.writeTexture` as well as `queue.writeBuffer`, because the engine uploads its textures with `writeTexture` and the hook counted only buffer writes.
- 2026-12-31 (DeepSeek lane): `tools/speed-compare` is a script of its own that loads `tools/speed-gate` for its build of `bench/cases` and its choice of the time (`script` or `main`), so there is no second build; it shares `.tools`, `.blood` and the C library caches with the old worktree, and builds once when the inputs are equal.
- 2026-12-31 (DeepSeek lane): The limit of 25% and 3 rounds stay: the largest noise of ten equal-build comparisons on the runner was 4.7% (`updates`).
- 2026-12-31 (DeepSeek lane): With ThreeBlood `9acfb8e` the native host is one program and there is no `app.so` beside it: `test/smoke.mjs` starts the host with no argument, `tools/speed-compare` builds the app for `drive.py` with `tools/native/library`, and the install builds the host once so that the cache of `.tools/threeblood` holds wgpu-native, SDL 3, the sound library and the Blood source.
- 2026-12-31 (DeepSeek lane): `test/platforms.mjs` is on the skip list of `tools/ci tests`: it needs arguments and runs in its own workflow, `.github/workflows/platforms.yml`.
- 2026-12-31 (DeepSeek lane): `workflow_dispatch` runs only when the workflow is on main, so the ten equal-build comparisons and the red run came from temporary commits in the pull request.
- 2026-12-31 (Claude): The browser decodes the 16×1 picture of the warden beside the frames, so its 64 bytes sometimes arrived in a measured frame (672, then 608 bytes). The start of the smoke test now draws frames until that picture is uploaded.
- 2026-12-31 (Claude): With ThreeBlood 1.5.3 and PRD-031, `PlayInFixedTime` waits for the next update as in Unity, so the scene calls `Update(0)` like its Unity twin. The picture had found the old call: 95.8% instead of 99%. A frame needs less work now, so `counts.json` went from 12 to 11 draw calls and from 608 to 480 bytes.
- 2026-12-31 (Claude): Only a pull request cancels its old run. The first run on `main` (53058758122) was cancelled by the next push, and then no run compares the speed of that commit.

## Engine differences found by the scene

Measured on this PC (NVIDIA RTX 2080, Unity 6000.7.0f1 with `-force-vulkan`, the engine's Vulkan host and Chromium
with `--use-angle=vulkan`), 1280×720, 8-level per-channel tolerance. "Whole" is the fraction of the 921 600 pixels
that match Unity's picture of the whole scene. The scene avoids each of these differences (it uses a `Custom`
ambient probe, a sphere gloss of 0.3, 64-px tiles with Trilinear, glass `_Mode` 2, `anim.Update(0)` in Unity,
sigils in the FBX and reflection intensity 0 without the sky), so a green picture does not prove these cases.

| # | Feature | Unity | Engine | Measured | Minimal example |
|---|---|---|---|---|---|
| 1 | Fixed time of an Animator state | `anim.PlayInFixedTime("Run", 0, 0.45f); anim.speed = 0;` leaves the pose at the start of the clip (Run t = 0): the fixed time is applied at the next Animator update | `Animator.PlayInFixedTime("Run", 0, 0.45)` applies the fixed time in the call (pose at t = 0.45) | warden silhouette against the engine's Run t = 0.45: IoU 0.625 for Unity's pose, 0.87 against the engine's t = 0. With `anim.Update(0)` in Unity the two poses agree (whole 0.9922) | `PlayInFixedTime("Run", 0, 0.45f); speed = 0;` with and without `Update(0)` |
| 2 | Default ambient light from the sky (`AmbientMode.Skybox`, procedural skybox) | Ambient from the sky probe; near floor at (640, 650) `[156, 156, 166]` | `lightSkyProbe` (`src/lights/skybox.blood`) gives a bluer ambient: near floor `[157, 160, 176]` (+3, +4, +10); the floor's near half differs on 51.5% of its pixels (median 9 levels) | whole 0.6134 with the sky ambient; on the CI software drivers (run 52930961490) browser 0.4132 and Linux 0.3896, the floor near 95.8% of pixels > 8 (median 11 levels) | `RenderSettings.ambientMode = AmbientMode.Skybox; RenderSettings.skybox = new Material(Shader.Find("Skybox/Procedural"));` (Unity: `DynamicGI.UpdateEnvironment()`) |
| 3 | Reflections of the sky on Standard materials | Reflection probe baked from the skybox cubemap, mips by roughness | `lightReflection` mixes the analytic sky with the ambient probe (`src/lights/standard.blood:93`, `reflectionProbe.blood`); the probe is only computed when `ambientMode == Skybox && skybox != 0` (`src/lights/draw.blood:182`), so with `Flat`/`Custom` the rough mix uses a zero probe | with `AmbientMode.Flat` (0.3, 0.32, 0.38) the sphere's region differed 37.0% (whole 0.8889, with the glass in `_Mode` 3 as well); with a `Custom` probe and gloss 0.5: 14.7% of the sphere's region (4 753 px, whole 0.9816); gloss 0.3: 7.6% (2 475 px, whole 0.9922) | metal 0.75 sphere with `_Glossiness` 0.5 and `reflectionIntensity` 1 under the procedural sky; `RenderSettings.ambientMode = Flat` vs `Custom` with `AddAmbientLight` |
| 4 | Transparent Standard material, premultiply mode | `_Mode` 3, `_SrcBlend` 1, `_DstBlend` 10, `_ALPHAPREMULTIPLY_ON`, alpha 0.375: the whole surface colour (diffuse, ambient, specular, reflection) is multiplied by alpha | the diffuse and ambient carry alpha but the reflection does not (`renderStandard`), the glass is about 1.6 times too bright: Unity `[161, 184, 210]` against the engine `[173, 216, 255]` at (380, 330) | glass region 99.7% of pixels > 8 levels, whole 0.8889; with `_Mode` 2 (`_ALPHABLEND_ON`, `_SrcBlend` 5, `_DstBlend` 10) the glass region is 0.5% (254 px), whole 0.9922 | Standard material, `m.color = (0.35, 0.72, 0.95, 0.375)`, `_Mode` 3 vs 2 |
| 5 | Mipmapped texture at a grazing angle | Far floor near the horizon with 8-px checker tiles (64 across): plateau `[134, 134, 134]` at row 228 | `[147, 143, 143]` at row 228 (brighter and partly blurred: a different mip level or mip average) | 8-px tiles: 8 089 px > 8 levels in rows 220–285 (0.88% of the picture), whole 0.9855; 64-px tiles (8 across) with Trilinear: 1 898 px in the band, whole 0.9922. Cause not isolated | 512×512 checker texture on a 200×200 quad, `Repeat`, Bilinear/Trilinear; compare rows 224–256 |
| 6 | Mesh under a bone of a rig | `GetComponentsInChildren<Renderer>()` returns the sigil MeshRenderers (children of the arm bones); the FBX of `test/game/fbx.py` dropped them until `parent_type == 'BONE'` meshes were kept | `ImportRig` (`src/animation/import.blood:23`) makes SkinnedMeshRenderers only for skinned meshes; the sigils are drawn from the three scene graph with no Renderer component, so `GetComponentsInChildren<Renderer>()` misses them and a script cannot change their material | the engine's sigils keep the glb texture `[85, 254, 223]`; Unity's FBX sigils render white `[255, 255, 255]` (the FBX material has no texture in Unity): 170 px (0.018%) | warden glb/FBX with the sigils; `foreach (var r in warden.GetComponentsInChildren<Renderer>()) r.sharedMaterial = cloth;` |
| 7 | Reflection with no skybox (`RenderSettings.skybox = null`, reflection intensity 1) | Keeps the reflection: the baked probe or the default skybox stays; the sphere's pixels are the same as with the sky | `lightReflection` needs `skybox.id != 0`, so the reflection drops to zero: Unity `[255, 200, 177]` against the engine `[247, 186, 157]` at (830, 340) | in the picture without the Sky feature with reflection intensity 1: sphere region 49.8% of its pixels > 8, boxes 39.9% (engine against Unity) | `RenderSettings.skybox = null;` with `reflectionIntensity = 1`. The scene sets `reflectionIntensity = 0` when the sky is off, then Unity's fraction of the full picture is 0.7184 and the engine's 0.7138 |

## Execution Phases

#### Phase 1: One command and the workflow

**Status:** DONE
**Files:** `tools/ci`, `.github/workflows/ci.yml`, the shared LLVM script, `tools/package`, `README.md`
**Implementation:** Write `tools/ci tests` and the list of exceptions with reasons. Run it on 4 cores with no graphics card. Then write the workflow with this one job. Record the time of each test, and split the job only if it takes more than 15 minutes.

- [x] The tests run with one command here and on GitHub — proof: `tools/ci tests` and workflow `ci`, job `tests` — covers AC-1.

#### Phase 2: The picture

**Status:** DONE
**Files:** `test/smoke/`, `test/smoke.mjs`, `test/golden/smoke/`, `tools/ci`, `.github/actions/install/action.yml`, `.github/workflows/ci.yml`
**Implementation:** The scene and its twins, `test/smoke/unity/Smoke.cs` and `test/smoke/app/main.blood`: 12 features, one bit each in the start time. `SMOKE_WITHOUT=1 tools/oracle/run test/smoke/unity <out>` draws the whole picture and each picture without one feature and writes the fractions into `values.json`. `test/smoke.mjs picture` compares the browser and Linux pictures with Unity at 99% within 8 levels; `features` removes each feature in turn and requires the fraction to be below 0.99 and within 0.02 of the Unity fraction. The workflow job `picture` runs `tools/ci picture` with the shared install action and uploads the pictures and their difference on failure.

- [x] The smoke scene equals Unity without a graphics card, and each missing feature fails — proof: `tools/ci picture`, `node test/smoke.mjs features` — covers AC-2, AC-3.

#### Phase 3: The speed checks

**Status:** DONE
**Files:** `tools/ci`, `tools/speed-compare`, `test/smoke.mjs`, `test/golden/smoke/counts.json`, `test/reference/gpu.mjs`, `.github/workflows/ci.yml`, `README.md`
**Implementation:** `node test/smoke.mjs counts` runs the whole scene in the browser after five warm-up frames and counts for each of 10 measured frames the draw calls, the uploaded bytes (buffers and textures: `test/reference/gpu.mjs` counts `writeTexture` too), the new GPU buffers and the host calls, and the Wasm imports and the growth of the Wasm memory over them; all 10 frames have the same counts. `test/golden/smoke/counts.json` holds the six numbers: a higher number fails with name, expected and measured; a lower one prints that the file can be lowered. `tools/speed-compare` builds the merge base with `origin/main` (or `BASE_COMMIT`) in a temporary git worktree, shares `.tools` and the caches when both pin the same ThreeBlood version, builds once when no file that the build reads differs, and prints when `bench/cases` differs (the two sides do different work); it runs `bench/cases/drive.py` for transforms1, updates, boxes and agents with old and new in turn, old first in odd rounds, 3 rounds, the median of each side on the time that `tools/speed-gate` uses for the case; a case more than 25% slower is measured a second time on its own (new samples, new median) and fails when that median is over the limit again. The workflow job `speed` runs `tools/ci speed` (counts first, then the comparison) with `fetch-depth: 0`, the shared install, and `BASE_COMMIT` through `env`: on a push to main `github.event.before`, else empty (the merge base).

- [x] More work for each frame and slower code fail, and equal builds pass — proof: `tools/ci speed` and workflow `ci`, job `speed` — covers AC-4, AC-5, AC-6.
