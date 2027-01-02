# PRD-034 — Resources loads compressed models

**Status:** DONE
**Priority:** P2 — a `.glb` file that needs Draco or KTX2 does not load at all (AC-1).
**Complexity:** 1 (LOW)
**Owner:** João
**Depends on:** PRD-015
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

`Resources.Load<GameObject>` reads a `.glb` file in `assetsPrefab` (`src/assets/prefab.blood`). It calls `three.GLTFLoader.parseAsync(three.GLTFLoader.new(), …)` and registers no decoder. ThreeBlood has decoders for Draco, KTX2 and meshopt, but as in Three.js the loader uses them only after `setDRACOLoader`, `setKTX2Loader` and `setMeshoptDecoder`.

From the code of the ThreeBlood loader, a model that requires one of them fails, and the game logs "is not a glTF model that the loader reads". This was read in the code and not run. The first test of this PRD confirms it.

Unity loads compressed models with packages such as glTFast. Files from the usual tools (gltfpack, glTF-Transform) use these three extensions.

## Solution

Register the three ThreeBlood decoders in `assetsPrefab`, with the renderer of the player for `detectSupport`. No new library: texture and mesh decoding stay in ThreeBlood (roadmap, lane rule 12).

ThreeBlood PRD-029 and PRD-030 make the same decoders faster and keep textures compressed on the graphics card. This engine gets that with the next ThreeBlood version. This PRD does not wait for them.

Risk: the decoders can add to the size of each game. AC-3 measures it.

## Non-Goals

- `ImageConversion.EncodeToEXR`. The EXR writer of [blood-3d-formats](https://github.com/needle-tools/blood-3d-formats) could provide it, but no game or test needs it now.
- Compressing models when a game is built.

## Acceptance Criteria

- [x] AC-1 [local]: `Resources.Load<GameObject>` gives a prefab with the right number of vertices for one Draco, one meshopt and one KTX2 model. The test fails before the change. — proof: `node test/assets.mjs` — Evidence: 2026-12-31, Debian laptop, Node. Before the change the three models give no prefab, and the text of the loader is `THREE.GLTFLoader: No DRACOLoader instance provided.`, `THREE.GLTFLoader: setMeshoptDecoder must be called before loading compressed files` and `THREE.GLTFLoader: setKTX2Loader must be called before loading KTX2 textures`. With the decoders the prefabs have 9, 17 and 4 vertices (the cube of Draco, 17 positions and the meshopt uv stream, the KTX2 quad).
- [x] AC-2 [local]: The KTX2 model shows its texture in the browser and on Linux. — proof: `node test/assets.mjs` with a picture of each — Evidence: 2026-12-31, Debian laptop with the Intel graphics card. The centre of the quad is `[255,30,30]` in both `compressed-browser.png` and `compressed-linux.png`, and the sky at the corner is `[112,129,137]`. The test keeps both pictures when `ASSETS_SHOTS` is set; copies are with the lane evidence.
- [x] AC-3 [local]: The sample game grows by at most 5% in the browser build, with the sizes before and after in this PRD. — proof: `tools/web/build examples/game` — Evidence: 2026-12-31, Debian laptop. Before: 6,968,337 bytes raw and 2,365,861 bytes gzip (each file of `dist`, `gzip -9 -n`). After: 6,969,400 raw (+1,063, +0.015%) and 2,366,375 gzip (+514, +0.022%). `app.wasm` 6,678,383 → 6,679,446. The limit is 5%.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Compressed models | `Resources.Load<GameObject>` → `assetsPrefab` → `three.GLTFLoader` | Adds the three decoders to the existing call | AC-1, AC-2 |

## Execution Phases

Coordinator check before the merge, 2026-12-31, on top of `fe7feda`: `node test/assets.mjs`, `node test/objects.mjs` and `tools/ci picture` exit 0 on the Debian laptop with its Intel card, and `node test/naming.mjs` exits 0 on the desktop. `tools/ci tests` has no single green run on the laptop: each test passes in one of the two setups (Intel card, software driver). Not run on the NVIDIA card.

#### Phase 1: Register the decoders

**Status:** DONE
**Files:** src/assets/prefab.blood, test/assets.mjs, test/assets/
**Implementation:** Add three small models with a free license to the test and see it fail. Register the decoders. Compare the pictures of both hosts.

- [x] A compressed model loads and draws on both hosts. — proof: `node test/assets.mjs` — covers AC-1, AC-2, AC-3. The three models are built in `test/assets.mjs` from the fixtures of ThreeBlood (`.drc`, `.ktx2` and `meshopt.json`), so the test adds no asset with a license. `assetsPrefab` sets `DRACOLoader`, `KTX2Loader` with `detectSupport` of the player renderer, and `MeshoptDecoder`.
