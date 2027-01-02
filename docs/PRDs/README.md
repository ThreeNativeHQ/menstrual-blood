# PRD index

The next version is [v0.2.0](../releases/v0.2.0.md), then [v0.3.0](../releases/v0.3.0.md) and [v0.4.0](../releases/v0.4.0.md). The [v1.0.0 roadmap](../releases/v1.0.0.md) has the order, the gates, the API rules and the lane rules. The [charter](../../CHARTER.md) governs all PRDs.

## Open plans

An open plan is in the folder of its subject. A finished or rejected one moves to `done/`. The `Release` line of a plan names its version, and the file of that version has the order of the work.

| PRD | Folder | Deliverable | Release | Depends on | Lane |
|---|---|---|---|---|---|
| [018](performance/PRD-018-speed.md) | `performance/` | Speed gate against the Unity release player | [v1.0.0](../releases/v1.0.0.md) | 001 | Sonnet 5.6 high |
| [026](performance/PRD-026-twice-as-fast.md) | `performance/` | At least twice as fast as Unity and Godot | [v1.0.0](../releases/v1.0.0.md) | 018 | Sonnet 5.6 high, then Astra 6.3 medium |
| [027](performance/PRD-027-browser-workers.md) | `performance/` | Physics and crowds on several cores in the browser | [v1.0.0](../releases/v1.0.0.md) | 017, 023, 026 | Astra 6.3 medium |
| [028](performance/PRD-028-compiler-threads.md) | `performance/` | Threads for Blood code in the browser | [v1.0.0](../releases/v1.0.0.md) | 027 | Astra 6.3 medium |
| [042](performance/PRD-042-mesh-levels.md) | `performance/` | Imported models draw fewer triangles when they are small on the screen | [v0.2.0](../releases/v0.2.0.md) | 034 | Opus 5.6 high |
| [005](unity-api/PRD-005-math.md) | `unity-api/` | Math: vectors, quaternions, matrices, curves, random | [v1.0.0](../releases/v1.0.0.md) | 001 | Sonnet 5.6 high |
| [031](unity-api/PRD-031-lighting-differences.md) | `unity-api/` | In progress · Seven differences in light and materials that a game shows | [v1.0.0](../releases/v1.0.0.md) | — | DeepSeek V4.1 Flash max |
| [039](unity-api/PRD-039-touch-controls.md) | `unity-api/` | Gestures, text field, joystick and vibration | [v0.4.0](../releases/v0.4.0.md) | 038 | Opus 5.6 high |
| [059](unity-api/PRD-059-ui-package.md) | `unity-api/` | The game UI is a package that any Blood renderer can use | [v0.4.0](../releases/v0.4.0.md) | 037, 038, 039 | Opus 5.6 high |
| [049](assets/PRD-049-addressables.md) | `assets/` | A game loads an asset when it needs it, and frees it after that | [v0.3.0](../releases/v0.3.0.md) | 015, ThreeBlood 040 | Sonnet 5.6 high |
| [050](assets/PRD-050-streamed-audio.md) | `assets/` | A music clip set to Streaming plays without a full decode | [v0.3.0](../releases/v0.3.0.md) | 013, 015, ThreeBlood 041 | Sonnet 5.6 high |
| [051](assets/PRD-051-world-streaming.md) | `assets/` | A large world loads around the player | [v0.3.0](../releases/v0.3.0.md) | 049 | Opus 5.6 high |
| [052](tools/PRD-052-stricter-game-tests.md) | `tools/` | Game tests that catch more, and a stats line with draw calls | [v0.3.0](../releases/v0.3.0.md) | 040, 045 | Sonnet 5.6 high |
| [053](tools/PRD-053-record-and-replay.md) | `tools/` | Record a game session and play it again | [v0.4.0](../releases/v0.4.0.md) | 052 | Opus 5.6 high |
| [054](tools/PRD-054-inspect-a-running-game.md) | `tools/` | Agents read and change a running game | [v0.4.0](../releases/v0.4.0.md) | 015, 040 | Opus 5.6 high |
| [058](tools/PRD-058-fast-ci.md) | `tools/` | In progress · GitHub checks are fast, and `main` takes only green code | [v0.2.0](../releases/v0.2.0.md) | 030 | Opus 5.6 high |

The folders: `performance/` has speed and threads, `unity-api/` has Unity names and their behavior, `assets/` has files and how a game loads them, `tools/` has the `engine` command, tests and the download. 046 (v0.2.0) and 056 are still beside this file. The pull request of 046 moves it to `done/`, and 056 follows after the open pull requests, so that none of them gets a conflict.

## Finished and rejected plans

| PRD | Deliverable | Depends on | Lane |
|---|---|---|---|
| [001](done/PRD-001-foundation.md) | Done · Foundation: dependency, builds, inventory, chart, reference tool | — | coordinator |
| [002](done/PRD-002-language.md) | Done · Language layer: write Blood like C# for Unity | 001 | Astra 6.3 medium |
| [003](done/PRD-003-objects.md) | Done · Objects, components, transforms and scenes | 001 | Astra 6.3 medium |
| [004](done/PRD-004-scripts.md) | Done · Scripts, lifecycle, coroutines and time | 002, 003 | Astra 6.3 medium |
| [006](done/PRD-006-render.md) | Done · Cameras, renderers, materials and drawing | 003, 005 | Astra 6.3 medium |
| [007](done/PRD-007-lights.md) | Done · Lights, shadows, ambient light and reflections | 006 | Astra 6.3 medium |
| [008](done/PRD-008-mesh.md) | Done · Meshes, primitives, lines and trails | 003, 005 | Sonnet 5.6 high |
| [009](done/PRD-009-textures.md) | Done · Textures, render textures and sprites | 006 | Sonnet 5.6 high |
| [010](done/PRD-010-physics.md) | Done · Physics: rigid bodies, colliders, joints, queries | 003, 005 | Astra 6.3 medium |
| [011](done/PRD-011-animation.md) | Done · Animation: clips, Animator, skinned meshes | 004, 008 | Astra 6.3 medium |
| [012](done/PRD-012-input.md) | Done · Input, screen, cursor and application | 004 | Sonnet 5.6 high |
| [013](done/PRD-013-audio.md) | Done · Audio sources, clips, listener and filters | 004 | Sonnet 5.6 high |
| [014](done/PRD-014-particles.md) | Done · Particle system | 006 | Astra 6.3 medium |
| [015](done/PRD-015-assets.md) | Done · Resources, JSON and saved data | 004 | Sonnet 5.6 high |
| [016](done/PRD-016-canvas.md) | Done · Canvas, RectTransform and text | 009 | Sonnet 5.6 high |
| [017](done/PRD-017-navigation.md) | Done · Navigation mesh and agents | 010, 023 | Astra 6.3 medium |
| [019](done/PRD-019-release.md) | Done · Sample game and v1 release | 006, 007, 010, 011, 012, 015, 018 | Sonnet 5.6 high |
| [020](done/PRD-020-object-speed.md) | Done · Object core speed: destroy, rotate, look up | 003 | Astra 6.3 medium |
| [021](done/PRD-021-script-speed.md) | Done · Script speed: normal game scripts faster than Unity | 004, 020 | Astra 6.3 medium |
| [022](done/PRD-022-physics-speed.md) | Replaced by 023 · Physics speed: one step faster than PhysX | 010 | Astra 6.3 medium |
| [023](done/PRD-023-box3d.md) | Done · Physics on Box3D, in place of our own solver | 010 | Astra 6.3 medium |
| [024](done/PRD-024-threeblood-access.md) | Done · ThreeBlood is always available to a game | 006, 007 | Sonnet 5.6 high |
| [025](done/PRD-025-call-forms.md) | Done · Every Unity form of a call | 003, 004, 005 | Sonnet 5.6 high |
| [029](done/PRD-029-cli.md) | Done · One download with a command-line tool | 027 | DeepSeek V4.1 Flash max |
| [030](done/PRD-030-ci.md) | Done · A light CI: our tests, one picture and a few speed checks | — | DeepSeek V4.1 Flash max |
| [032](done/PRD-032-native-exports.md) | Done · One game on Linux, Windows, macOS, Android and the iOS simulator | 029 | Opus 5.6 high |
| [033](done/PRD-033-export-from-the-download.md) | Done · The download exports to Windows and Android too | 032 | Opus 5.6 high |
| [034](done/PRD-034-compressed-models.md) | Done · Resources loads Draco, KTX2 and meshopt models | 015 | DeepSeek V4.1 Flash max |
| [035](done/PRD-035-mac-download.md) | Done · The download works on a Mac and exports to macOS and iOS | 033, ThreeBlood 032 | — |
| [036](done/PRD-036-project-scaffold.md) | Done · Each game starts from `engine init`, with its folders and its agent instructions | 029 | DeepSeek V4.1 Flash max |
| [037](done/PRD-037-game-ui.md) | Done · A HUD from a UXML file with Tailwind classes | 016, 012, 032, 036 | Opus 5.6 high |
| [038](done/PRD-038-ui-input.md) | Done · A menu that works on every system | 037 | Opus 5.6 high |
| [040](done/PRD-040-engine-test.md) | Done · `engine test` plays a game with keys and proves that it works | 036, 043 for integration | Astra 6.3 medium |
| [043](done/PRD-043-engine-check.md) | Done · `engine check` finds type errors without a build | 036 | DeepSeek V4.1 Flash max |
| [044](done/PRD-044-one-html-file.md) | Done · A web game in one HTML file that opens with a double click | 036 for phase 2 | DeepSeek V4.1 Flash max |
| [045](done/PRD-045-frame-timing.md) | Done · Frame times that say what makes the game slow | 036 for phase 2 | DeepSeek V4.1 Flash max |
| [046](done/PRD-046-automatic-resolution.md) | Done · A game keeps its frame rate by drawing fewer pixels | 045 | Opus 5.6 high |
| [047](done/PRD-047-starter-game.md) | Done · A new project can start as a complete game | 036, 040 | DeepSeek V4.1 Flash max |
| [048](done/PRD-048-app-settings.md) | Done · A game sets its name, id, version and icon, and the Application API returns them | 033, ThreeBlood 033 | Astra 6.3 medium |
| [055](done/PRD-055-network-transport.md) | Done · A game plays online with the Unity Transport API, over UDP with a WebSocket fallback | ThreeBlood 042 | Opus 5.6 high |
| [056](PRD-056-blood-physics.md) | Rejected · Physics in native builds runs in Blood | 023 | Sonnet 5.6 high |
| [057](tools/PRD-057-smaller-download.md) | The engine download is small, and each target arrives at its first use | 029, 033, 035 | DeepSeek V4.1 Flash max |
