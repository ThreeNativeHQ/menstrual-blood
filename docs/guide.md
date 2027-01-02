# Guide: make, run and export a game

[Install BloodVolt](../README.md#quick-start) first. [Writing Unity scripts in Blood](language.md) explains the language, and `engine api <words>` searches the API.

> [!NOTE]
> This guide describes the newest source. Release 0.1.1 does not have `engine init`, `engine check`, `engine shot`, `engine test`, `engine new --game` and the MCP servers yet, and its new game has no `project.json`, `scripts/` and `assets/Resources/`. To use them now, [build from source](../CONTRIBUTING.md#build-from-source).

## Make your own game

The command `engine` makes, runs and builds a game in its own folder. The [installer](../README.md#quick-start) puts it on your `PATH`. In a [clone](../CONTRIBUTING.md#build-from-source), run this after the setup:

```sh
export PATH="$PWD/tools/cli:$PATH"
engine new ../my-game
cd ../my-game
engine run
```

`engine run` opens a Linux window. `engine new` writes the full project: `project.json`, `package.blood`, `main.blood`, `AGENTS.md`, `CLAUDE.md`, `.gitignore`, and the folders `scripts/` and `assets/Resources/`. Your game starts in `main.blood`. Each script is one file in `scripts/`. Models, textures, sounds and fonts for `Resources.Load` go in `assets/Resources/`.

`AGENTS.md` gives the rules to an AI agent that writes the game: which API to use first, the files of the project and how to check the work. `CLAUDE.md` loads the same file. To get the instructions of a newer engine, delete `AGENTS.md` and run `engine init`. `engine init` writes each missing file of the project and keeps each file that exists. A build stops when one of the project files is missing, and it names the file.

`engine new` also writes `.mcp.json` for Claude Code and `.codex/config.toml` for Codex. They start five MCP servers for the agent: `game-references` finds how real games do a mechanic, `assets` finds free models, textures and sounds, `animation` reads the bones and clips of a model, `sculpt` checks a model that you build from a picture, and `devtools` opens the page of `engine run web`. The servers need Node 20.19 or newer. The engine does not need them to build a game. Files that `assets` downloads go to `downloads/`.

| Command | What it does |
|---|---|
| `engine new <folder>` | Makes a new game with the full project, from the ring example |
| `engine new <folder> --game` | The same project with a complete small game: player, enemies, gems, sound, a win, a loss and a restart. `tests/` has one test that wins and one that loses |
| `engine init` | Writes each missing file of the project in this folder, and keeps each file that exists |
| `engine check` | Finds type errors without a build, in a few seconds, and writes nothing in the game |
| `engine run` | Builds the game and opens it in a Linux window |
| `engine run web` | Builds the game and serves it for a WebGPU browser. This needs Python 3 |
| `engine run --stats` or `engine run web --stats` | Also writes one line each second to the log or the browser console: frames per second, processor time, graphics card time and the limit |
| `engine build web` | Writes the page to `build/web` |
| `engine build web --single` | Also writes `build/<name>.html`, one page that opens with a double click. It uses one processor core, so the folder is the fast form. It needs Node.js |
| `engine build linux` | Writes the player to `build/linux` |
| `engine test [name]` | Linux only. Runs one test or all tests in `tests/` |
| `engine shot <file.png> [seconds]` | Builds the game and saves a picture after 2 seconds, or after the number of seconds you give, without input |
| `engine build windows`, `macos`, `android`, `ios` or `iphone` | Writes the player for [that system](#export-a-game) |
| `engine setup web` or `linux` | Gets the compiler and target files early, for work without internet |
| `engine setup windows` or `android` | Gets the files of Microsoft or Google for that export, and its engine files, one time |
| `engine api <words>` | Searches the API, for example `engine api bloom` |
| `engine api` | Shows the number of names, the folder of the source and the paths of the four guides |

The first web or Linux build downloads the compiler and that target's files by itself, after one line with their name and size. `engine setup web` or `engine setup linux` gets them early for work without internet.

An error of `engine check` or of a build shows the file, line and column in your game. The name `engine` can still change before version 1.0.

Serve `build/web` over HTTPS with the headers `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`. Physics and navigation use several cores only with them.

To remove the engine, delete `~/.local/share/unityengine` and `~/.local/bin/engine`.

## Menus and a HUD

A screen is a `.uxml` file in `assets/Resources` with the elements of UI Toolkit and Tailwind classes. A class that does not exist stops the build and names the file and line. [The UI](ui.md) shows a complete HUD, and [examples/ui](../examples/ui/) has a menu, a HUD and an end screen.

## Automatic resolution

A game can draw with fewer pixels to keep its frame rate, and the UI stays sharp. It is off until you switch it on, as in Unity and Unreal. Add this component to one object of your scene:

```blood
namespace my_game

pub struct AutoResolution {
    component: Component
    auto: UnityEngine.AdaptivePerformance.AdaptiveResolution = UnityEngine.AdaptivePerformance.AdaptiveResolution.new()
}

fn AutoResolution.Start(mut this: AutoResolution) {
    Application.targetFrameRate = 60
    Camera.main.allowDynamicResolution = true
    this.auto.Enabled = PlayerPrefs.GetInt("autoResolution", 0) == 1
}

// The toggle of your settings menu calls this.
fn AutoResolution.Use(mut this: AutoResolution, on: bool) {
    this.auto.Enabled = on
    PlayerPrefs.SetInt("autoResolution", if on { 1 } else { 0 })
}
```

`this.auto.Enabled = false` switches it off while the game runs, and the resolution is full again.

The automatic form needs the time of the graphics card. In a browser without GPU timestamps it does not change the resolution. To set the resolution by hand, call `ScalableBufferManager.ResizeBuffers(0.7, 0.7)`, and `ResizeBuffers(1, 1)` to go back.

With glass, cameras of different sizes in one frame cost one new texture each frame.

## Play a test

Create `tests/input.blood` beside `main.blood`. Use the namespace from `main.blood`. Run `engine test JumpKey` to play this example, or `engine test` to play every test.

```blood
namespace my_game

pub fn JumpKey(b: MonoBehaviour, step: i32) -> YieldInstruction {
    if step == 0 {
        InputTestFixture.PressAndRelease(KeyCode.Space)
        return yieldReturn(null)
    }
    Assertions.Assert.IsTrue(Input.GetKeyDown(KeyCode.Space), "Space was not pressed")
    ScreenCapture.CaptureScreenshot("jump.png")
    finishRoutine()
}
```

Each public function in `tests/**/*.blood` needs a unique name and the signature above. Keep helper functions private. `finishRoutine()` is a value, so inside an `if` block write `return finishRoutine()`. To keep a value from one step to the next, use [a static](language.md). `Press`, `Release` and `PressAndRelease` take effect at the start of the next frame. Normal builds leave out `tests/`.

The command builds once and runs each test in its own process with fixed time steps and a fixed seed. Finish within 30 seconds of game time with at least one assertion. Only assertions made during a test step count, including synchronous helpers and listeners but excluding other coroutines. Even with the game paused, a test times out after 3,600 capture frames, including loading frames. Failed assertions, errors and exceptions fail the test, including errors during startup. The command exits with 1 if any test fails.

Open `build/tests/jump.png` to see the requested frame. Use a distinct PNG filename for each picture. On failure the command replays the test to save `build/tests/<name>.png`. A replay runs game code again, so keep tests deterministic.

## Play online

A game is a client of your game server. The names are those of the Unity Transport package: `NetworkDriver`, `NetworkConnection`, `NetworkPipeline`, `DataStreamWriter` and `DataStreamReader`. The game tries WebTransport (UDP) for 3 seconds and then a WebSocket, in the browser and in the players.

```blood
namespace my_game

pub struct Online {
    component: Component,
    driver: NetworkDriver = NetworkDriver {},
    link: NetworkConnection = NetworkConnection {},
    reliable: NetworkPipeline = NetworkPipeline {}
}

fn Online.Start(mut this: Online) {
    let settings = NetworkSettings.new()
    settings.WithApplicationProtocol("my-game/1")
    this.driver = NetworkDriver.Create(settings)
    this.reliable = this.driver.CreatePipeline(typeof(ReliableSequencedPipelineStage))
    this.link = this.driver.Connect("https://play.example.com/match", "player token")
}

fn Online.Update(mut this: Online) {
    this.driver.ScheduleUpdate().Complete()
    let from = NetworkConnection {}
    let reader = DataStreamReader {}
    let type = this.driver.PopEvent(mut from, mut reader)
    while type != NetworkEvent.Type.Empty {
        if type == NetworkEvent.Type.Connect {
            let writer = DataStreamWriter {}
            if this.driver.BeginSend(this.reliable, this.link, mut writer) == StatusCode.Success {
                writer.WriteInt(7)
                this.driver.EndSend(writer)
            }
        }
        if type == NetworkEvent.Type.Data { Debug.Log("the server sent ${reader.ReadInt()}") }
        if type == NetworkEvent.Type.Disconnect && reader.ReadByte() == DisconnectReason.AuthenticationFailure { Debug.Log("the server refused the token") }
        type = this.driver.PopEvent(mut from, mut reader)
    }
}

fn Online.OnDestroy(this: Online) { this.driver.Dispose() }
```

- `NetworkPipeline.Null` is channel 1. A message of it can get lost, so use it for positions. `CreatePipeline` adds channel 2, 3 and so on, before `Connect`. Messages of `ReliableSequencedPipelineStage` arrive complete and in order.
- On a slow WebSocket, a channel that is not reliable sends only its newest message. `EndSend` returns `StatusCode.NetworkSendQueueFull` when 1 MiB of reliable messages wait.
- `GetTransport` says which path the connection uses. `Connect` also takes a `NetworkEndpoint` with an IP address.
- For a server on your own computer, use `http://localhost:<port>`, which is a WebSocket. To test UDP there, use `https://localhost:<port>` and give the SHA-256 of the certificate to `settings.WithServerCertificateHash`. A browser takes such a certificate only for 14 days or less.
- The server speaks the protocol "wire v1": an 8-byte header (version 1, kind, channel, length, in big-endian order), then HELLO and WELCOME as JSON, and BIND and BOUND for each reliable channel. [The test server](../test/network/server/src/main.rs) is a small example in Rust.
- `Disconnect` closes the connection at once, and it does not wait for your last messages. Over WebTransport, the server can miss even a small message of the same frame. Over a WebSocket, a small one arrives, but of 200 KiB only the first 100 KiB arrived in our test. When the last message matters, wait for an answer of the server and then call `Disconnect`. `Dispose` does the same.
- A hidden browser tab gets no frames, so your game does not read its messages. On a WebSocket, the connection ends when 1 MiB of unread data waits, and the game gets `Disconnect` when the player comes back. Call `Connect` again then. On WebTransport, only the newest 256 datagrams stay, and the reliable messages wait at the server.
- A game does not listen for players, because a browser cannot. `Bind`, `Listen` and `Accept` do not exist.

## App settings

Add an `app` section to `threeblood.json` beside `package.blood`. Keep any `animation` section in the same file.

```json
{ "app": { "name": "Gem Run", "id": "com.example.gemrun", "company": "Example Studio", "version": "2.3.4", "build": 42, "icon": "art/icon.png" } }
```

Use a PNG inside the game folder. Use at least two parts in the id. Start each part with an ASCII letter and use only letters and digits after it. Use one to three numbers separated by dots for the version. Increase the whole number in `build` for each release.

Read the values with `Application.productName`, `Application.identifier`, `Application.companyName` and `Application.version`. A change to the company or product name moves the save folder. Copy old saves before you change either name. Use the path from `Application.persistentDataPath`. The engine escapes characters and names that Windows reserves, such as a colon or `NUL`. Without `app`, the game keeps its package name, empty identifier, `DefaultCompany`, version `1.0` and old save folder.

For a signed Android release, set `ANDROID_KEY` to the full path of your keystore and `ANDROID_KEY_PASSWORD` to its password in the build environment. Run `engine build android`. Back up the key and password in a safe place. You need the same key for updates. Keep both out of the project and version control. Without the key the build makes a debug package.

## Animation settings

The build packs the animation clips of the `.glb` files in `assets/`, and crowds of 100 or more characters draw from them. To change that, put a `threeblood.json` beside the `package.blood` of the app. These are the defaults:

```json
{ "animation": { "compression": true, "crowd": 100, "maxError": 0.0005 } }
```

## Export a game

In a game folder, for example for Windows and Android:

```sh
engine setup windows   # one time: 650 MB on disk, from Microsoft, and it asks for their license
engine build windows   # build/windows/threeblood-host.exe
engine setup android   # one time: 2.6 GB on disk, from Google, and it asks for their license
engine build android   # build/android/threeblood.apk
```

A Windows or Android build stops before it starts when its engine pack is missing, and names the setup command.

Each build gives one program with the engine and the game in it. `tools/native/build <game> <folder> <target>` in the clone does the same.

| `engine build` | Target | Build on | Result | [Tested](../.github/workflows/platforms.yml) on |
|---|---|---|---|---|
| `web` | | Linux | A page with `app.wasm` | Chromium |
| `linux` | `linux-x64` | Linux | `threeblood-host` | A desktop and CI |
| `windows` | `windows-x64` | Linux, after `engine setup windows` | `threeblood-host.exe` and its DLLs | CI, Windows Server 2025 |
| `macos` | `macos-arm64` | Apple silicon with Xcode | `threeblood-host` | CI, macOS 15 |
| `android` | `android-arm64` | Linux with a JDK, after `engine setup android` | `threeblood.apk`, debug or signed release | CI, in the emulator |
| `ios` | `ios-sim-arm64` | Apple silicon with Xcode | `threeblood-host.app` | CI, in the simulator |
| `iphone` | `ios-arm64` | Apple silicon with Xcode | Unsigned `build/iphone/threeblood-host.app` | Link only |

Give the whole folder to your players, because the assets of the game are beside the program. On Windows they also need the [Visual C++ Redistributable](https://aka.ms/vs/17/release/vc_redist.x64.exe) of Microsoft, which most PCs with games have. In the clone, the Windows build also needs `lld`. Sign the iPhone app before you install it. Store packages are untested.

### Test the Mac download

The Mac archive is a CI artifact. On a Mac with Apple silicon, macOS 15 and Xcode, extract the `mac-download` artifact. Open a terminal in the folder with `install.sh` and the archive. Use a path without spaces.

```sh
ENGINE_URL="file://$PWD" sh install.sh
export PATH="$HOME/.local/bin:$PATH"
engine new my-game
cd my-game
engine build macos
engine build ios
```

Start the Mac game with `build/macos/threeblood-host`. The simulator app is in `build/ios/`.

On each system, CI plays 5 seconds of the sample game with a fixed clock, compares the picture with the one of Linux, and reads a `PlayerPrefs` value of the run before.
