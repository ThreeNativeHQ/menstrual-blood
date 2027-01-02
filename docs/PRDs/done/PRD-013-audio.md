# PRD-013 — Audio sources, clips, listener and filters

**Status:** DONE
**Priority:** P2 — Sound comes after the first playable game.
**Complexity:** 5 (MEDIUM)
**Owner:** João
**Depends on:** PRD-004
**Lane:** Sonnet 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).
**Work list:** [every member, with its Unity parameters](../../api/PRD-013.md)

## Context

ThreeBlood has an audio graph for the browser and Linux.

## Solution

- `AudioSource` with play, delay, schedule, loop, pitch, spatial blend, rolloff modes and curves, Doppler. `AudioClip` from files and from code. `AudioListener`, filters, reverb zones, `AudioSettings`, `Microphone`.
- The Linux host of ThreeBlood sets its panner to HRTF and the inverse distance model (`host/native/src/audio.rs`). Compare both with Unity before you use the panner for `spatialBlend` and rolloff.

**Files this lane owns:** `src/audio/`, `test/audio.mjs`, `test/audio/`, `test/golden/audio/`, `api/unity/checked/013.txt`, `api/unity/checked/013b.txt`, `api/unity/checked/013c.txt`, `api/unity/checked/013d.txt`

**Not in this PRD:** Audio mixers and scriptable processors.

## Acceptance Criteria

- [x] AC-1 [local] Every member in the work list is checked against Unity with the Unity parameters, or has a written reason. — proof: `node tools/api-status.mjs --prd 013` — Evidence: 2026-12-30: the command prints "PRD-013 is complete" and exits 0. 145 of 145 members are checked or have a `skip` reason. The last three: `AudioSettings.audioSpatialExperience` has a skip line with the visionOS documentation and the Linux measurement; `AudioSettings.outputSampleRate` and `AudioSettings.speakerMode` are checked by `test/audio/output.mjs` (settings, refusals, Mono mix rules, the browser GetOutputData period 22.05, and Mono and 5.1 levels against the Linux player on a null sink). The six Microphone members pass `node test/audio/capture.mjs` against the virtual-source fixture and injected records in the player. Both velocity modes pass `node test/audio.mjs` against the pitch fixture.
- [x] AC-2 [local] Rolloff, pan and Doppler factors equal Unity at 100 positions within 1%. — proof: `node test/audio.mjs` — Evidence: 2026-12-30, CachyOS laptop, "rolloff, pan, spread and spatial blend at 100 positions" and "Doppler pitch" pass. The test compares the factors that the engine computes. `test/audio/render.mjs` compares the sound of a panned source, a panned stereo clip and a source with spread.
- [x] AC-3 [local] `isPlaying`, `time` and `timeSamples` follow Unity for a script of 20 calls. — proof: `node test/audio.mjs` — Evidence: 2026-12-30, CachyOS laptop, "isPlaying, time and timeSamples follow Unity through a script of calls" passes.
- [x] AC-4 [local] The rendered output of 5 scenes has the expected level within 1 dB, browser and Linux. — proof: `node test/audio/render.mjs` — Evidence: 2026-12-29, 15 scenes with a level and 2 pitches. Browser (Debian laptop, `laptop.sh --gpu`) and Linux (desktop, `AUDIO_PART=linux`): every level is within 0.01 dB of Unity, pitches 660 Hz and 452.9 Hz equal Unity.

## Open members

None. `AudioSettings.audioSpatialExperience` has a `skip` line (visionOS only; on Linux a write of HeadTracked still reads Bypassed). `AudioSettings.outputSampleRate` changes the mix context rate, and `AudioSettings.speakerMode` changes the speaker mode including the Mono mix rules; both restart audio and call `OnAudioConfigurationChanged(false)`, as Unity does.

## Decisions

- [Microphone.Start](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Microphone.Start.html) accepts null and the empty string immediately. Both select the default input. Named devices require enumeration first. `devices` returns the previous list and asks the host for a new one. The first list needs at least one frame. Browser labels can stay empty until permission is granted. Only Start requests access. An unknown name returns a null clip. A later denial clears recording state.
- Capture records enter the clip before Update. Their absolute offsets include both 32-bit words. Looping wraps, a one-shot stops at capacity, and End leaves clip data intact. A second Start replaces that device's capture with a fresh clip. Late replies use the old ID and cannot change it. A playing clip needs a new host buffer when samples change. ThreeBlood has no command for updating a running source in place. Long recordings played live therefore cost a full clip upload each changed frame and can have discontinuities.
- Unity 6000.7 with virtual source `ua013c` rejected 0 and 3601 seconds and 0 Hz. Blood uses assertions for those argument exceptions. Unity returned position 0 and false after End, after a one-second recording and for an unknown device. The oracle calls Start only on the listed virtual source. Use `test/audio/capture/oracle` through the desktop wrapper to regenerate the fixture.
- [Source](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AudioSource-velocityUpdateMode.html) and [listener](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AudioListener-velocityUpdateMode.html) sample independently after fixed physics or during the frame. Auto uses fixed steps for an attached Rigidbody. A two-second fixed interval separates these modes in the Unity pitch fixture.
- [Display sync](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/QualitySettings-vSyncCount.html) sends 0, 1 or 2 directly at startup and on changes. For 3 and 4 use immediate presentation and the monitor rate divided by the count, rounded to integer FPS. Use 60 Hz until the host reports a rate. The web host reports zero. Keep the requested application limit and restore it at count 0. Browser compositor sync still applies. `node test/input.mjs node` passed startup, profile switching, the 30 FPS request, refresh changes and 120, 60, 40 and 30 presented frames per 120 simulated callbacks. `node test/render/calls.mjs` passed the Unity quality profiles.

- `AudioSettings.outputSampleRate` clamps to 8000..96000 and ignores values below 8000; `speakerMode` accepts Mono through Prologic and refuses 7.1.4 with the `ArgumentException` message. Every rate or mode write, even of the same value, and `Reset` stop every source, call `OnAudioConfigurationChanged(false)`, rebuild the host context (ThreeBlood 1.2.2 `audioContextCreate` takes the rate) and invalidate the host buffers. In Mono mode a mono clip sends `sqrt(L*L + R*R)` to both ears and a stereo clip sends `0.7071*(L+R)` of the stereo mix to both ears; other modes on a stereo device sound as Stereo.
- The engine holds all playback state in component columns. Once per frame `audioFrame` makes the host voices match it. The engine uses the `three.gpu.audio*` commands, not the ThreeBlood `Object3D` audio objects.
- The audio clock is the game clock in blocks of 1024 samples at 48 kHz, as Unity reports `dspTime`. `Time.timeScale` does not change it.
- No ThreeBlood panner. The mix law of Unity (rolloff, pan, spread, spatial blend, Doppler) runs in the engine. The host gets the four gains of each voice (`audioSetMatrix`) and one playback rate. The HRTF and inverse distance panner of the hosts differ from Unity.
- A low pass is two host biquads and a high pass is one, with the Q values that the Unity gains give. An effect on the listener runs on each voice, because the host listener holds one node.
- The logarithmic rolloff does not stop at `maxDistance`. Unity 6000.7 mixes it so, though its manual says that it stops.
- A low pass with a custom curve has the cutoff 10 + value x 21990 Hz, where the curve runs over distance / maxDistance. The default cutoff is 5007.7 Hz, as Unity reports it.
- `spatialize` and `spatializePostEffects` have a `skip` line. A spatializer is a native plugin of Unity, and this engine does not load one.
- A low pass with a custom curve: `cutoffFrequency` reads the curve at distance 0, and the filter reads it at the distance of the source. Unity does the same.
- `SetScheduledStartTime` has no effect in the frame of `PlayScheduled`, as measured in Unity.
- `AudioClip` from a file comes with `Resources.Load` of PRD-015.
- `tools/api-status.mjs` reads `Type.r#name`, so that `AudioSource.loop` counts.
- The effects of a voice run in the order of the components, first those of the source and then those of the listener. A distortion on the listener shapes each voice alone.
- Distortion is (1+k)x / (1+k|x|) with k = 2L / (1-L), after volume and pan. The host shapes before them, so the curve holds the gain.
- Echo is a delay with feedback. The effects of a source end with its sound, as measured.
- Chorus: the measured swing at 48 kHz is max(2, 24 × delay in ms × depth²) samples. The 10, 20, 30 and 40 ms sweep at depth 0.5 disproved the earlier constant-delay assumption. The host oscillator starts at a different phase. Isolated `wetMix2` and `wetMix3` clicks in Unity have dry sound only. Exclude both from the graph key to preserve oscillator phase when these values change.
- A spectrum is the magnitude of 2N samples times 1.25 / N, for every window. Measured in Unity.
- `GetOutputData` and `GetSpectrumData` return the last samples that the host sent. The first call of a game returns zeros, one or two frames before the first samples.
- Reuse the host convolver. Cache each response by the twelve parameters that shape it. Apply send and dry gains on the node. Early reflections start at reflectionsDelay. Only the tail gets reverbDelay. Diffusion blends separated clusters with continuous noise and density changes the buildup. Shelf slopes and decay come from Unity burst measurements. Test references with attenuated bands as well as flat ones, since a flat shelf can hide a change in frequency.
- A reverb zone rings on after its source ends. Between `minDistance` and `maxDistance` the decay time follows the weight and the level follows the measured points.

## Differences of the reverb

The Unity reverb is not public. `test/audio/effects.mjs` compares the level from 100 ms to 500 ms and the decay time.

| Case | Level, engine minus Unity | Decay time, engine / Unity |
| --- | --- | --- |
| Preset Generic | 0.0 dB | 1.26 s / 1.23 s |
| Preset Cave | +0.1 dB | 2.48 s / 2.57 s |
| `decayTime` 0.5 and 3 (filter) | 0.0 and +0.1 dB | 0.43 / 0.42 s and 2.52 / 2.23 s |
| Zone, Cave | 0.0 dB | 2.36 s / 2.41 s |

2026-12-30, browser and Linux. The 15 newly checked reverb members have a 1 dB limit on the change in level. The largest error was 0.61 dB for the late sound of a zone with 100 ms reverb delay. Early energy uses 20–100 ms. Decay uses the existing ratio of 0.625 to 1.6. The test also checks gaps at zero diffusion and the onset of the zone with delayed reverb. The checks cover these measurements. Individual sample phases can differ.

Older cases retain their limits. Change minus Unity change for `room`, `reverbLevel` and `reverb` within 0.2 dB. `decayHFRatio` +2.3 and +2.8 dB. `reverbDelay` -1.7 dB (filter). `reflectionsDelay` -1.8 and -0.9 dB. Zone `decayTime` 0.5: -4.4 dB.

## Host changes that ThreeBlood needs

Capture and display sync require ThreeBlood 1.1.3 or later. Its playback context creation command takes only the ID. The web host constructs the default AudioContext and Linux selects its own output. Neither exposes output reconfiguration or tracking to the player.

1. **Live clip updates.** Add a command to replace a range of PCM in an active voice without restarting playback. For example, replace samples 1024–2047 of a looping 48 kHz mono clip while it plays.
2. **A feedback delay in the web host is late.** Example: `audioDelayCreate(id, context, 0.1, 0.5)` with one click. The Linux host repeats at 4800, 9600, 14400 samples, as Unity does. The web host repeats at 4800, 9728, 14656: each turn of the loop adds 128 samples. The test allows this in the browser.
3. **A hidden window error on Linux.** This is not needed for a sound feature. Run a native app under `xvfb-run` with `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json`. The host panics at `main.rs` in `tick` (`self.gpu.as_mut().unwrap()`), and the real message (the host refuses a CPU adapter) does not show. Needed: `RedrawRequested` does nothing while `gpu` is `None`.

## Execution Phases

#### Phase 1: Sources and clips

**Status:** DONE
**Implementation:** Playback and spatial sound.

- [x] Factors equal Unity — covers AC-2, AC-3.

#### Phase 2: Filters and the rest

**Status:** DONE
**Implementation:** The rest of the work list.

- [x] The effects change the sound as in Unity — proof: `node test/audio/effects.mjs` — Evidence: 2026-12-30, all 53 cases pass in the browser (Debian laptop, `laptop.sh --gpu`) and on Linux (desktop, `desk.sh`).
- [x] The work list is complete — covers AC-1. 145 of 145 members checked or skipped.
