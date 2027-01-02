# PRD-050 — A music clip set to Streaming plays without a full decode

**Status:** NOT STARTED
**Release:** [v0.3.0](../../releases/v0.3.0.md)
**Priority:** P2 — a clip always reports `DecompressOnLoad` and holds all its samples (AC-1, AC-2).
**Complexity:** 3 (LOW)
**Owner:** João
**Depends on:** PRD-013, PRD-015, and a ThreeBlood release with its PRD-041
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

| Fact | Source |
|---|---|
| A sound of `Resources` is decoded in full at its first load | `assetsClip` in `src/assets/resources.blood` |
| The engine keeps these samples, and the host gets a second copy when the clip plays | `ClipRow.data` in `src/audio/state.blood`, `audioBuffer` in `src/audio/mix.blood` |
| Three minutes of stereo at 48 kHz are 69 MB for each copy, 138 MB together. Calculated, not measured | — |
| `AudioClip.loadType` always gives `DecompressOnLoad` | `src/audio/clip.blood` |
| The build already reads one import setting from a `.meta` file | `streamingMipmaps` in `tools/resources` |

Unity has three load types, and its manual advises `Streaming` for long music. Unreal and `threenative-engine` also keep only a few seconds of a long song in memory.

## Solution

1. `tools/resources` reads `loadType: 2` from the `.meta` file of a sound in `Resources` or `Addressables`. Without a `.meta` file the type stays `DecompressOnLoad`, as in Unity.
2. The player does not preload the data of a streamed clip. `length`, `samples`, `channels` and `frequency` must be right at once, so the build reads them with the decoder in `tools/codecs` and writes them into the list.
3. `audioHost` in `src/audio/mix.blood` plays such a clip with the stream of ThreeBlood. Volume, pitch, spatial sound, effects, pause, `time`, `loop` and `PlayDelayed` use the same path as a buffer.
4. `loadType` gives `Streaming`. `GetData` and `SetData` return `false`. The public manual says that `GetData` does not work with a streamed clip, and this engine already does both for clips from code.
5. Each voice has its own stream. Stop the stream when the voice ends, and when its clip is released.

## Non-Goals

- `CompressedInMemory`. It reads as `DecompressOnLoad` until a game needs it.
- A negative pitch on a streamed clip. It logs one warning and stays silent.
- Clips from code. `AudioClip.Create` with `stream` keeps its behavior.

## Acceptance Criteria

- [ ] AC-1 [local]: A clip with `loadType: 2` reports `Streaming`, and its length, samples, channels and frequency are equal to the values of Unity for the same file. — proof: `node test/audio-streaming.mjs` — Evidence: pending.
- [ ] AC-2 [local]: A 10-minute stereo song adds at most 10 MB to the memory of the Linux program while it plays. The test fails before the change. — proof: `node test/audio-streaming.mjs` — Evidence: pending.
- [ ] AC-3 [local]: Volume, pitch 0.5 and 2, pan, pause, `time`, loop and distance give the same recorded sound as the decompressed clip, in the browser and on Linux. — proof: `node test/audio-streaming.mjs` — Evidence: pending.
- [ ] AC-4 [local]: Two sources can play one clip at different times. A stopped source and a released clip make no later sound. — proof: `node test/audio-streaming.mjs` — Evidence: pending.
- [ ] AC-5 [local]: The existing audio tests pass. — proof: `node test/audio.mjs` — Evidence: pending.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Streamed clip | `AudioSource.Play` → `audioHost` → `three.gpu.audioStreamCreate` | Added beside the buffer path | AC-2 to AC-4 |
| Load type | `.meta` → `tools/resources` → `AudioClip.loadType` | Replaces the fixed value | AC-1 |

## Execution Phases

#### Phase 1: A streamed clip plays

**Status:** NOT STARTED
**Files:** tools/resources, tools/codecs/, src/assets/resources.blood, src/audio/clip.blood, src/audio/mix.blood, src/audio/state.blood, test/audio-streaming.mjs, test/audio-streaming/
**Implementation:** Write the Unity case and the failing test. Generate the songs in the test, so that it adds no asset with a license. Then add the build step and the voice.

- [ ] Long music plays with little memory. — proof: `node test/audio-streaming.mjs` — covers AC-1 to AC-4.

#### Phase 2: Agents know it

**Status:** NOT STARTED
**Files:** tools/cli/AGENTS.md, docs/guide.md
**Implementation:** One line for agents: music longer than 30 seconds gets `loadType: 2`.

- [ ] The rule is in both files, and the existing audio tests pass. — proof: `node test/audio.mjs` — covers AC-5.
