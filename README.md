<div align="center">

<h1><img src="docs/images/banner.svg" width="560" alt="BloodVolt"></h1>

### The Unity API you know, faster than Unity.

BloodVolt is a 3D game engine for developers and AI agents who know Unity and want more speed.<br>
You write scripts in [Blood](https://github.com/anomalyco/blood), and one source runs in the browser and as a native program.

[![Join the Discord](https://img.shields.io/badge/Discord-join-ff0000?logo=discord&logoColor=white&labelColor=000000)](https://discord.gg/WbZjUc32D3)
[![Release](https://img.shields.io/github/v/release/ThreeNativeHQ/bloodvolt?color=ff0000&labelColor=000000)](https://github.com/ThreeNativeHQ/bloodvolt/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/ThreeNativeHQ/bloodvolt/ci.yml?branch=main&label=CI&labelColor=000000)](https://github.com/ThreeNativeHQ/bloodvolt/actions/workflows/ci.yml)
[![Checked against Unity 6000.7](https://img.shields.io/badge/checked_against-Unity_6000.7-ff0000?logo=unity&labelColor=000000)](#status)
[![License: MIT](https://img.shields.io/github/license/ThreeNativeHQ/bloodvolt?color=ff0000&labelColor=000000)](LICENSE)

[Quick start](#quick-start) · [Benchmarks](#benchmarks) · [Platforms](#platforms) · [Guide](docs/guide.md) · [Examples](examples/) · [Discord](https://discord.gg/WbZjUc32D3)

<img src="docs/images/lanterns.jpg" width="840" alt="A tall ship with lit sails on a dark sea that mirrors it, under the Milky Way and hundreds of glowing paper lanterns">

*1,200 lanterns, each with its own script. Written with the Unity API only.*

<table>
<tr>
<td align="center" valign="top" width="33%"><img src="docs/images/icons/scripts.svg" width="72" alt=""><br><b>The API you know</b><br>Names, arguments and callbacks of Unity, from <code>Transform</code> to <code>NavMeshAgent</code></td>
<td align="center" valign="top" width="33%"><img src="docs/images/icons/speed.svg" width="72" alt=""><br><b>Faster than Unity</b><br>1.5 to 8 times in <a href="#benchmarks">8 of 11 benchmarks</a> on Linux</td>
<td align="center" valign="top" width="33%"><img src="docs/images/icons/tested.svg" width="72" alt=""><br><b>Proven, not promised</b><br>A real Unity Editor writes the values and pictures that our tests compare</td>
</tr>
<tr>
<td align="center" valign="top" width="33%"><img src="docs/images/icons/agents.svg" width="72" alt=""><br><b>Made for AI agents</b><br><a href="#for-you-and-your-ai-agent">One command line tool and five MCP servers</a>, no editor necessary</td>
<td align="center" valign="top" width="33%"><img src="docs/images/icons/run.svg" width="72" alt=""><br><b>One source, six targets</b><br>The browser, Linux, Windows, macOS, Android and the iOS simulator</td>
<td align="center" valign="top" width="33%"><img src="docs/images/icons/start.svg" width="72" alt=""><br><b>One line to start</b><br>One command installs it, and a new game runs at once</td>
</tr>
</table>

</div>

## Quick start

You need Linux x86-64 (Debian 12, Ubuntu 22.04 or newer) and a graphics card with Vulkan. The download is about 200 MB. From version 0.2.0 the first download is about 26 MB.

```sh
curl -fsSL https://github.com/ThreeNativeHQ/bloodvolt/releases/latest/download/install.sh | sh
engine new my-game
cd my-game
engine run
```

A window opens with a ring of spinning cubes. For the browser, use `engine run web`, which needs Python 3.

If the shell does not find `engine`, run `export PATH="$HOME/.local/bin:$PATH"`. The installer needs no root.

**Next:** [make your own game](docs/guide.md) or [build from source](CONTRIBUTING.md#build-from-source).

## Your first script

This is a complete script. If you know Unity, you can read it:

```rust
pub struct Spinner { component: Component, speed: f32 = 90.0 }

fn Spinner.Update(mut this: Spinner) {
    transform.Rotate(Vector3.up * this.speed * Time.deltaTime)
}
```

<details>
<summary>The same script in Unity C#</summary>

```csharp
public class Spinner : MonoBehaviour {
    public float speed = 90;

    void Update() {
        transform.Rotate(Vector3.up * speed * Time.deltaTime);
    }
}
```

</details>

[Scripts in Blood](docs/language.md) shows each difference from C#.

## Benchmarks

One scene with 4,000 trees, 6,000 rocks, 120 houses and 120 animated characters, with shadows, at 1280×720:

| Engine | FPS |
|---|---:|
| **BloodVolt, native Linux** | **923** |
| **BloodVolt, in Chromium** | **571** |
| Unity 6000.7 with Mono, native Linux | 478 |
| Godot 4.7.1, native Linux | 381 |

The pictures match too:

| Unity 6000.7 | BloodVolt |
|:---:|:---:|
| <img src="docs/performance/stress-unity-orbit.png" alt="A town with red roofs in a pine forest, drawn by Unity"> | <img src="docs/performance/stress-blood-orbit.png" alt="The same town and forest, drawn by BloodVolt"> |

All eleven cases against Unity. A hollow bar is not a valid result yet, because its runs are too far apart:

![Speed of BloodVolt and of Godot against Unity in eleven cases, on a log scale](docs/performance/benchmarks.svg)

Release builds, Ryzen 9 5900X and GeForce RTX 2080, median of three runs, 2026-12-30.

<details>
<summary><b>All numbers, and the limits of this comparison</b></summary>

<!-- speed:start (generated by `tools/speed-gate --table`, do not edit) -->
| Milliseconds, less is better | Unity | Godot | BloodVolt | Factor | In the browser |
|---|---:|---:|---:|---:|---:|
| 10,000 scripts with `Update` | 0.37 | 0.64 | 0.05 | **8.1×** | 0.13&nbsp;(2.7×) |
| 10,000 moving objects, 8 levels deep | 0.32 | 1.78 | 0.13 | **2.5×** | 0.21&nbsp;(1.5×) |
| 10,000 moving objects | 0.18 | 1.62&nbsp;† | 0.10 | **1.9×**&nbsp;† | 0.17&nbsp;(1.1×)&nbsp;† |
| 120 animated characters | 0.53 | 1.73 | 0.20 | **2.7×** | 0.52&nbsp;(1.0×)&nbsp;† |
| 100,000 particles | 5.28&nbsp;† | 0.08&nbsp;† | 0.08&nbsp;† | **1.0×**&nbsp;† | 0.70&nbsp;(0.1×)&nbsp;† |
| 1,000 falling boxes | 0.93&nbsp;† | 1.96&nbsp;† | 0.59 | **1.6×**&nbsp;† | 1.02&nbsp;(0.9×)&nbsp;† |
| 10,000 moving cubes, drawn | 2.50&nbsp;† | 0.66&nbsp;† | 0.34&nbsp;† | **1.9×**&nbsp;† | 0.78&nbsp;(0.9×)&nbsp;† |
| 300 agents on a navigation mesh | 0.66 | 0.37 | 0.27 | **1.4×** | 0.48&nbsp;(0.8×) |
| Town and forest, whole frame | 2.06 | 2.55 | 1.07 | **1.9×** | 1.67&nbsp;(1.2×) |
| 200 UI elements, one new text a frame | 0.23 | – | 0.09 | **2.6×** | – |
| Sample game, whole frame | 0.56 | – | 0.38 | **1.5×** | – |
<!-- speed:end -->

- **Factor:** BloodVolt against the faster of Unity and Godot. More than 1× is faster.
- **†** Not valid yet: the runs are more than 5% apart, or fewer than three are valid.
- **Shadows:** BloodVolt keeps the shadows of objects that do not move. Godot draws all of them again in each frame. We did not measure how Unity does this, or how much of the gap comes from it.
- **Unity:** IL2CPP for the cases without a picture, Mono for the others, because our Unity Editor has no IL2CPP module for the Linux desktop. In the town and forest, the graphics card limits Unity (2.03 of 2.05 ms), not the scripts. Unity DOTS and Burst are not in the comparison.
- **Godot:** GDScript, on the same 12 threads.
- **Particles:** BloodVolt and Godot run them on the graphics card, and Unity runs them on the processor. A system that a script reads runs on the processor here too.
- **Browser:** Chromium with worker threads against the native builds of Unity and Godot. The agents, the particles, the falling boxes and the drawn cubes are slower there.

</details>

[Settings and times](docs/performance/README.md) · [What made it faster, and what did not](docs/performance/learnings.md)

## For you and your AI agent

You or your agent can make a complete game from the terminal:

| Command | What it does |
|---|---|
| `engine new <folder>` | Makes a game that runs, with an `AGENTS.md` that gives the rules to an agent |
| `engine new <folder> --game` * | Makes a complete small game with enemies, sound, a win and a loss, and two play tests |
| `engine init` * | Writes the missing project files in a game that you have |
| `engine run` | Builds the game and opens it. `engine run web` serves it for the browser |
| `engine api <words>` | Searches the API, so nobody guesses a name |
| `engine check` * | Finds type errors without a build |
| `engine test [name]` * | Plays your game with simulated input and [checks the result](#play-tests) |
| `engine shot <file.png>` * | Saves a picture, so an agent sees its own work |
| `engine build <target>` | Exports the game to one of six [platforms](#platforms) |

`engine new` also connects Claude Code and Codex to five MCP servers. * They find free models and sounds (`assets`), show how real games do a mechanic (`game-references`), read bones and clips (`animation`), check a model (`sculpt`) and look for errors in the browser (`devtools`).

\* In the newest source, not in release 0.1.1. [Build from source](CONTRIBUTING.md#build-from-source) to use it now. The [guide](docs/guide.md#make-your-own-game) has all commands and what they need.

### Play tests

`engine test` plays your real game on Linux, so you or your agent can prove that it works: *

- **Input:** a test presses and releases keys and mouse buttons with `InputTestFixture`.
- **Checks:** a test reads the state of the game with `Assertions.Assert`. A test without an assertion fails.
- **Errors:** a logged error, an exception or a timeout also fails the test, and the command exits with 1.
- **Pictures:** after a failure, the command plays the test again and tries to save a picture of it. `ScreenCapture.CaptureScreenshot` saves one at any moment.
- **Repeatable:** each test runs in its own process, with fixed time steps and a fixed seed.

The tests are Blood files in `tests/`, and normal builds leave them out. The [guide](docs/guide.md#play-a-test) has a complete example.

## Platforms

| `engine build` | Result | Build on | Tested on |
|---|---|---|---|
| `web` | A page with WebGPU and Wasm | Linux | Chromium |
| `linux` | x86-64 program | Linux | A desktop and CI |
| `windows` | x86-64 program | Linux | CI |
| `android` | arm64 `.apk` | Linux | CI, in the emulator |
| `macos` | arm64 program | A Mac, from source | CI |
| `ios` | Simulator app | A Mac, from source | CI, in the simulator |

[CI](.github/workflows/platforms.yml) plays the sample game on the five native systems and compares each picture with Linux. Real phones are not tested yet. The [guide](docs/guide.md#export-a-game) has the steps.

## Built on ThreeBlood

BloodVolt and [ThreeBlood](https://github.com/ThreeNativeHQ/threeblood) are both [ThreeNative](https://github.com/ThreeNativeHQ) projects. ThreeBlood is the foundation that draws, and BloodVolt is the full game engine on top of it.

| | ThreeBlood | BloodVolt |
|---|---|---|
| **What it is** | The 3D renderer | The full game engine |
| **API** | Three.js | Unity |
| **Take it for** | A 3D picture, a viewer, or your own engine | A game |

You install only BloodVolt. When the Unity API cannot draw what you need, for example with your own shader, [call ThreeBlood](docs/threeblood.md) in the same file.

## Status

**v1 is the part of the Unity API that a 3D game uses, about a third of it.** All of it is in Blood and checked against Unity, and each exception is in the [list of differences](docs/api/differences.md). UI Toolkit has its first elements. Physics 2D, tilemaps, terrain, Timeline, video and the scriptable render pipelines come after v1. A visual editor is not a goal.

<details>
<summary><b>The status of each type</b></summary>

<!-- api-status:start (generated by `node tools/api-status.mjs`, do not edit) -->
**100.0% of the v1 API is checked against Unity** (4536 of 4536 members). 0 more exist in Blood without a check.

[![Status of the UnityEngine API in Blood](docs/api/status.svg)](docs/releases/v1.0.0.md)

One box is one type, one cell is one public member, and an enum is one cell. Green cells have a test that compares them with Unity 6000.7. The [roadmap](docs/releases/v1.0.0.md) gives the order, [v0.2.0](docs/releases/v0.2.0.md) is the next version, and [docs/api](docs/api/) lists the work for each PRD. [Differences](docs/api/differences.md) lists each exception with its reason, and [Missing](docs/api/missing.md) lists what Blood does not have yet.
<!-- api-status:end -->

</details>

[Next release: v0.2.0](docs/releases/v0.2.0.md) · [Roadmap to v1](docs/releases/v1.0.0.md) · [Charter](CHARTER.md)

## Documentation

- [Guide](docs/guide.md): make, run, test and export a game
- [Scripts in Blood](docs/language.md): from C# to Blood
- [The UI](docs/ui.md): menus and a HUD
- [ThreeBlood in a game](docs/threeblood.md): use the renderer directly
- Examples: [hello](examples/hello/main.blood), [ring](examples/ring/), [UI](examples/ui/) and the [sample game](examples/game/)

## Contributing

Bug reports and pull requests are welcome, and you do not need Unity for them. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to build and test. Did a call behave differently than in Unity? [Open an issue](https://github.com/ThreeNativeHQ/bloodvolt/issues/new/choose) with the smallest script that shows it. Ask questions on [Discord](https://discord.gg/WbZjUc32D3).

**More from ThreeNative:** [threeblood](https://github.com/ThreeNativeHQ/threeblood) · [threenative-engine](https://github.com/ThreeNativeHQ/threenative-engine) · [gamedev-skills](https://github.com/ThreeNativeHQ/threenative-gamedev-skills) · [asset-mcp](https://github.com/ThreeNativeHQ/threenative-asset-mcp) · [sculpt-mcp](https://github.com/ThreeNativeHQ/threenative-sculpt-mcp) · [reverse-engineer-mcp](https://github.com/ThreeNativeHQ/threenative-reverse-engineer-mcp)

## License

[MIT](LICENSE). This is a clean-room project: it has no Unity code and no connection to Unity Technologies. Unity is a trademark of its owner.
