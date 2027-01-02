# Game project

This game is written in Blood with the Unity scripting API. Write only Blood: no C#, JavaScript, HTML or shader files.

## Which API to use

Take the first one that works:

1. **Unity API.** Use the names, arguments and callbacks of Unity 6000.7 from memory: `GameObject`, `Rigidbody`, `Physics.Raycast`, `Update`, `OnTriggerEnter`. No import is necessary.
2. **ThreeBlood**, the three.js API in Blood: `three.*` and `tsl.*`, in the same file. Use it for what Unity does not have here, for example bloom.
3. **Pure Blood**, when the two have nothing.

Before you go to the next step, or write your own system, run `@NAME@ api <words>`, for example `@NAME@ api raycast`. It shows each public name with its parameters.
Name your own code as a Unity developer does: `PlayerController`, `EnemySpawner`, `TakeDamage`.

`@NAME@ api` prints the paths of four guides. Read `language.md` before your first script: it shows each C# form in Blood. Read `threeblood.md` before you use `three.*`: the Z axis flips.

## A script

    pub struct Mover { component: Component, speed: f32 = 5.0 }

    fn Mover.Update(mut this: Mover) {
        transform.position += Vector3.up * this.speed * Time.deltaTime
    }

Add it with `gameObject.AddComponent<Mover>()`. `RuntimeInitializeOnLoadMethod` in `main.blood` makes the first scene.

## Play online

A game is a client of your server, with the names of Unity Transport. It tries UDP (WebTransport) first and then a WebSocket:

    // Start
    let settings = NetworkSettings.new()
    settings.WithApplicationProtocol("my-game/1")
    this.driver = NetworkDriver.Create(settings)
    this.reliable = this.driver.CreatePipeline(typeof(ReliableSequencedPipelineStage))
    this.link = this.driver.Connect("https://play.example.com/match", "player token")

    // Update
    this.driver.ScheduleUpdate().Complete()
    let from = NetworkConnection {}
    let reader = DataStreamReader {}
    let type = this.driver.PopEvent(mut from, mut reader)
    while type != NetworkEvent.Type.Empty {
        if type == NetworkEvent.Type.Data { Debug.Log("got ${reader.ReadInt()}") }
        type = this.driver.PopEvent(mut from, mut reader)
    }

Send after `NetworkEvent.Type.Connect`: `BeginSend(this.reliable, this.link, mut writer)`, `writer.WriteInt(1)`, `EndSend(writer)`. `NetworkPipeline.Null` is for positions: a message of it can get lost. Call `this.driver.Dispose()` in `OnDestroy`. Check each number that comes from the server before you use it as an index.

## Files

- `scripts/`: one file for each script, with the same `namespace` line as `main.blood`.
- `assets/Resources/`: models (`.glb`), textures, sounds and fonts (`.ttf`) for `Resources.Load`.
- Set the name, id, company, version, build number and icon in `app` in `threeblood.json`. Keep signing keys outside the project.
- Keep `project.json`, `AGENTS.md` and `CLAUDE.md`. A build stops without them, and `@NAME@ init` writes a missing one again.

## Make a good game

- First make one small loop that is fun: a goal, a danger, a win, a loss and a key to start again. Then add content.
- Answer each action at once: a sound, particles, a short camera shake. `AudioClip.Create` makes sounds without files.
- Move the camera in `LateUpdate` and smooth it. Use `Time.deltaTime` in `Update`, and apply forces in `FixedUpdate`.
- Do not leave gray boxes: choose few colors, a directional light with soft shadows, and a sky or fog.
- Make the HUD and the screens with UI Toolkit: a `.uxml` file with Tailwind classes. Read the guide `ui.md` first.
- Put each number that you tune in a field with a default. Get components one time in `Start`, share materials and reuse bullets.

## Tools for you (MCP servers, they need Node 20.19 or newer)

- `game-references`: before you design a mechanic, search how real games do it, with their numbers.
- `assets`: finds free models, textures and sounds. Search with `limit: 5`. Files arrive in `downloads/`. Copy only what you use to `assets/Resources/`, prefer `.glb`, and keep `downloads/CREDITS.md`.
- `animation`: lists the bones and clip names of a `.glb` before you write `Animator` code.
- `sculpt`: checks a model that you build from a picture. Read the guide `sculpt.md` first.
- `devtools`: opens the page of `@NAME@ run web`, reads its console and takes a picture.

## Check your work

1. `@NAME@ check` after each change. It takes about 3 seconds, and an error shows the file, line and column.
2. `@NAME@ build linux` before you look at the game.
3. `@NAME@ shot shot.png 5` plays 5 seconds without input and saves the picture. Open it, and fix what looks wrong before you say that it is done.
4. `@NAME@ run` opens the game in a window, `@NAME@ run web` serves it for a browser, and `@NAME@ build web` writes `build/web`.
5. On Linux, put Blood tests in `tests/` and run `@NAME@ test [name]`. Assert in the test step or a synchronous helper or listener, outside other coroutines. Check failure pictures in `build/tests/`.
6. On a Mac, use `@NAME@ build ios` for the simulator or `@NAME@ build iphone` for an unsigned device app.
