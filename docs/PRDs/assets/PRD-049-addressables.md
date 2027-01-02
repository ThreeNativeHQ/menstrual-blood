# PRD-049 — A game loads an asset when it needs it, and frees it after that

**Status:** NOT STARTED
**Release:** [v0.3.0](../../releases/v0.3.0.md)
**Priority:** P1 — each file must arrive before the game starts and then stays in memory (AC-1, AC-3). World streaming (PRD-051) needs this first.
**Complexity:** 6 (MEDIUM)
**Owner:** João
**Depends on:** PRD-015, and ThreeBlood PRD-040 for smooth frames on native targets
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

Read in the code on 2027-01-01:

| Fact | Source |
|---|---|
| The player reads each file of `assets/Resources` before the first frame of the game | `assetsPreload` in `src/assets/resources.blood`, `Player.frame` in `src/player.blood` |
| `Resources.LoadAsync` decodes the asset inside the call, and is done one frame later | `src/assets/resources.blood` |
| `Resources.UnloadAsset` keeps the data of the asset. `UnloadUnusedAssets` frees nothing | the same file, `docs/api/differences.md` |
| `Object.InstantiateAsync` makes all waiting clones in one frame | `src/core/instantiate.blood:151` |
| `Application.backgroundLoadingPriority` is not there. `QualitySettings.asyncUploadTimeSlice` is a stored value without an effect | `src/input/`, `src/render/quality.blood` |

`Resources.Load` must return the asset at once. A browser cannot do that for a file that it does not have yet. So `Resources` keeps its preload, and streamed files need the other API of Unity: **Addressables**. Its public manual says that `WaitForCompletion` does not work on the web, which is the same limit.

How others limit the work of a frame:

| Engine | Limit |
|---|---|
| Unity, public manual | `backgroundLoadingPriority` gives the milliseconds of the main thread: 2 for `Low`, 4 for `BelowNormal`, 10 for `Normal`, 50 for `High`. The default is `BelowNormal` |
| Unreal 5.8 | One limit in milliseconds for loading (`s.AsyncLoadingTimeLimit`), one for adding objects to the world, one for removing them |
| `threenative-engine` | One budget of 2 ms for each frame, shared by all work that a loaded cell causes. Before it, frames with new cells took 50 to 200 ms at p95, against about 10 ms without loading |

The lesson of all three: loading is not the problem. The work on the main thread after a file arrives is the problem, and it needs one shared limit.

## Solution

1. **Files.** `assets/Addressables/` holds the streamed files. `tools/resources` writes their list, and the player does not preload them. The address is the path below that folder without the extension, in the same form as `Resources`.
2. **API**, with the names of the public Unity manual: `Addressables.LoadAssetAsync<T>(key)`, `Release(handle)`, `InstantiateAsync`, `ReleaseInstance`, and `AsyncOperationHandle` with `IsDone`, `Status`, `Result`, `PercentComplete`, `Completed` and `WaitForCompletion`. A coroutine can wait for a handle.
3. **One asset, many users.** Each address has one entry with a count. A second load of the same address gives the same asset and starts no second request. At count 0 the engine frees the file data, the CPU pixels, the samples, the meshes and the buffers of the graphics card. A load that is released before it ends leaves nothing behind.
4. **Pictures** go through the picture loader of ThreeBlood, which decodes outside the frame. `Texture2D.LoadImage` is synchronous and is not used here.
5. **One limit for each frame.** A queue makes the loaded assets and the clones of `InstantiateAsync`, in the order of `priority`, until the milliseconds of `backgroundLoadingPriority` are used. It always finishes one piece, so a load cannot stop. `InstantiateAsync` can stop between two clones.
6. `Resources` does not change.

Risks:

- One large model is one piece of work, because its decoder runs in one call. Measure the largest model of the sample game. If it takes longer than 10 ms, record it here and plan the split in ThreeBlood.
- A shared material or mesh can still be in use when its model is released. Unity has the same rule: the game must release after its last use. The engine must not crash then.
- The export to one HTML file must hold the new folder too.

## Non-Goals

- Asset bundles, remote catalogs, labels, content updates, and `AssetReference` in an inspector. The roadmap has asset bundles after v1.
- `Addressables.LoadSceneAsync`. A scene of this engine is code, so it has no file to load.
- A change of `Resources`, and streaming of texture levels from the disk.

## Acceptance Criteria

- [ ] AC-1 [local]: A game with 100 MB in `assets/Addressables` starts without a request for one of these files, in the browser and on Linux. — proof: `node test/addressables.mjs` — Evidence: pending.
- [ ] AC-2 [local]: A texture, a model, a sound and a text load by address and are equal to the same file from `Resources`. Two loads of one address make one request. A wrong address gives `Failed` and one error. — proof: `node test/addressables.mjs` — Evidence: pending.
- [ ] AC-3 [local]: After 50 rounds of load, show and release of a 20 MB set, the memory of the program and the count of GPU objects are within 5% of their values after round 2, on both hosts. A release during a load is part of the rounds. — proof: `node test/addressables.mjs` — Evidence: pending.
- [ ] AC-4 [local]: With 2,000 clones and 30 models that wait, no frame uses more than the limit plus one piece of work, and all of them arrive. `High` finishes in fewer frames than `Low`. — proof: `node test/addressables.mjs` — Evidence: pending.
- [ ] AC-5 [local]: The export to one HTML file and the Linux export both load an addressable model. — proof: `node test/addressables.mjs` — Evidence: pending.

## Decisions

- 2027-01-01 (João): use the Unity API, take ideas from Unreal and `threenative-engine` without a copy, and make sure that it works.
- 2027-01-01 (coordinator): Addressables is a Unity package, so `api/unity/api.json` does not have it and the status chart does not count it. Its source is closed to us by the clean-room rule. Use the public manual only. The tests compare with the same file from `Resources`, which Unity has checked already.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Load and release | `Addressables.LoadAssetAsync` → `src/assets/addressables.blood` → `three.FileLoader` and the picture loader → the makers of `resources.blood` | Added. The makers are shared with `Resources` | AC-1 to AC-3 |
| Limit for each frame | `Player.frame` → the queue → assets and clones | Replaces the loop that makes all clones in one frame | AC-4 |

## Execution Phases

#### Phase 1: Load and release by address

**Status:** NOT STARTED
**Files:** src/assets/addressables.blood, src/assets/resources.blood, src/state.blood, tools/resources, test/addressables.mjs, test/addressables/
**Implementation:** Write the failing test. Split the makers of `resources.blood` so that both APIs use them. Add the entries with their counts.

- [ ] A file loads on demand and is freed. — proof: `node test/addressables.mjs` — covers AC-1, AC-2, AC-3.

#### Phase 2: One limit for each frame

**Status:** NOT STARTED
**Files:** src/assets/addressables.blood, src/core/instantiate.blood, src/input/application.blood, src/player.blood
**Implementation:** Add the queue and `backgroundLoadingPriority`. Move the clones into the queue. Record the longest single piece of work here.

- [ ] Many loads do not stop the game. — proof: `node test/addressables.mjs` — covers AC-4.

#### Phase 3: Exports and the guide

**Status:** NOT STARTED
**Files:** tools/web/, tools/cli/AGENTS.md, docs/guide.md
**Implementation:** Include the folder in each export. Tell agents when to use `Resources` and when to use `Addressables`.

- [ ] An exported game streams its files. — proof: `node test/addressables.mjs` — covers AC-5.
