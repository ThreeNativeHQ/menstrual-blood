# PRD-015 — Resources, JSON and saved data

**Status:** DONE
**Priority:** P1 — A game loads content and saves state.
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** PRD-004
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-015.md)

## Context

ThreeBlood loads glTF, pictures and sound from the `assets` folder of an app.

## Solution

- `Resources.Load`, `LoadAsync`, `LoadAll` for textures, audio, text and models from `assets/Resources`. The build step writes a list, so that `Load` can answer at once.
- A glTF file loads as a prefab `GameObject` with meshes, materials, skins and clips.
- `JsonUtility` for script and plain structs. `PlayerPrefs` in browser storage and in a file on Linux. `TextAsset`.

**Files this lane owns:** `src/assets/`, `test/assets.mjs`, `test/assets/`, `test/golden/assets/`, `api/unity/checked/015.txt`

**Not in this PRD:** Unity `.prefab`, `.unity` and `.asset` files.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 015` — Evidence: 2026-12-29: exit 0, "PRD-015 is complete". The `Resources` values equal Unity 6000.7 on the Debian laptop.
- [x] AC-2 [local] `JsonUtility` writes the same text as Unity for 15 types and reads it back. — proof: `node test/assets.mjs` — Evidence: 2026-12-29, Debian laptop: "JsonUtility writes and reads the text of Unity" passes (15 types, the `FromJson` cases and a `MonoBehaviour`).
- [x] AC-3 [local] A glTF character loads as a prefab, and 100 copies share meshes and materials. — proof: `node test/assets.mjs` — Evidence: 2026-12-29. Debian laptop, Node: 100 clones of a static model (4 renderers each) have 400 renderers, 2 meshes and 2 materials. 100 clones of a rigged model share the meshes and materials of their prefab, and a clone has its own skeleton and clock. Picture, "PlayerPrefs survives a restart on Linux" (native player, 1280×720): the static prefab, a `Resources` texture on a quad, a rig clone turned +90° and the rig prefab turned −90°. Pixel checks hold the red body and arms, the skin head, the texture and the light gray chest of both rigs (base color 0.8).
- [x] AC-4 [local] `PlayerPrefs` survives a restart in the browser and on Linux. — proof: `node test/assets.mjs` — Evidence: 2026-12-29, Debian laptop: "PlayerPrefs survives a restart in the browser" and "on Linux" both pass.

## Decisions

- **JsonUtility code.** Blood has no reflection. The build step (`tools/lower/json.blood`) writes an `impl` of `assetsJsonType` for each struct and each enum without values, only for a game that names `JsonUtility`. It skips `priv` fields and fields of a type that JSON cannot hold, as Unity skips private and unsupported fields.
- **JSON differences from Unity.** An invalid text logs an error and keeps the values (Unity throws `ArgumentException`). An empty text gives the default object (Unity gives `null`). A number with no enum name keeps the enum value (C# stores any number).
- **PlayerPrefs.** The browser saves in `localStorage` on `Save()` and when the page closes. Linux saves a file on `Save()` and at quit. A worker (`?threads=2`) has no `localStorage`, so it does not keep values.
- **Resources files.** `tools/resources` writes the list of `assets/Resources` in each build. The player reads all files before the game starts. A file name takes ASCII letters, digits, `.`, `_` and `-` only, as the ThreeBlood loader does. The build stops on another name.
- **Textures.** A PNG or JPG loads with `LoadImage`: readable, with mipmaps, with no resize to a power of two and no compression.
- **Requests.** The files are in memory, so the asset is there at once. As in Unity, `isDone` is `true` from the next frame.
- **Casts.** `asType<Texture2D>(asset)` is the C# `asset as Texture2D`, the form that the build already has for components.
- **Unload.** `UnloadUnusedAssets` and `UnloadAsset` release nothing, because this engine does not track references. As Unity measures it, the next `Load` after `UnloadAsset` gives the same object.
- **glTF prefabs.** The prefab is an inactive tree, and a clone is active. `x` changes its sign, as in the glTF import of Unity. `Mesh.uv` keeps the glTF direction (v down), because the textures of the model keep their rows. A model with skins or clips loads through `GameObject.ImportRig` of PRD-011, and `Instantiate` imports it again, so each clone has its own skeleton and clock. The clones share the meshes and materials of the prefab.
- **Rig rotation.** `ImportRig` turns its root half a turn around `y`. For a prefab, that turn is a node of the model, so the rotation that a game gives a clone is the rotation of Unity. Open: the `Transform`s of `SkinnedMeshRenderer.bones` do not see that node, so a script reads them half a turn away. `src/animation` has to read the nodes above a skeleton.
- **Audio files.** `Resources.Load<AudioClip>` reads OGG, WAV, AIFF, MP3 and FLAC with `stb_vorbis` and `dr_libs` (`tools/codecs/audio.c`). The build does not import a file again, so the samples are those of the file. Unity 6000.7 recompresses each file with Vorbis: "Resources gives the AudioClips of Unity" holds name, samples, channels, frequency and length equal, and 64 samples within 0.04 (RMS 0.01). As Unity does, an MP3 keeps the header frame and the delay of the encoder, and `length` of a file is not cut to whole milliseconds. One difference: Unity imports an 11025 Hz file as 11000 Hz, and this engine keeps the rate of the file.
- **Lit rigs.** `ImportRig` gives its renderers a `Standard` material, not `Unlit/Color`, so a glTF material takes the lights of the scene.

## Execution Phases

#### Phase 1: Data

**Status:** DONE
**Implementation:** JSON, preferences, text.

- [x] Text equals Unity — covers AC-2, AC-4.

#### Phase 2: Resources and prefabs

**Status:** DONE
**Implementation:** Loading and glTF prefabs.

- [x] The work list is complete — covers AC-1, AC-3.
