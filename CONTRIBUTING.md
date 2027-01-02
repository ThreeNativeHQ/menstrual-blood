# Contributing to BloodVolt

Bug reports and pull requests are welcome. This project has a [code of conduct](CODE_OF_CONDUCT.md). Ask questions on [Discord](https://discord.gg/WbZjUc32D3). For a large change, open an issue first, so that we can agree on the plan.

## Report a bug

The goal is the behavior of Unity 6000.7. If a call behaves differently and [the list of differences](docs/api/differences.md) does not have it, [open an issue](https://github.com/ThreeNativeHQ/bloodvolt/issues/new) with:

1. The smallest script that shows the problem.
2. What Unity does, and what BloodVolt does.
3. Your system, and the version of BloodVolt.

## Clean room

**Do not read, copy or translate Unity source code for this project.** That includes the UnityCsReference repository, decompiled DLLs and built-in shader source. Use the public documentation, the names in `api/unity/api.json`, and what you measure in an Editor. The [charter](CHARTER.md) has all principles.

## Build from source

You need Linux x86-64, Clang, wasm-ld and llvm-ar 23.1.7, Node 20.19.6, Rust and CMake. The setup script gets the pinned ThreeBlood release and the Blood compiler.

```sh
git clone https://github.com/ThreeNativeHQ/bloodvolt.git
cd bloodvolt
tools/setup
tools/web/build examples/ring
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8000/ in a WebGPU browser.

For a Linux window:

```sh
tools/native/build examples/ring dist-linux
dist-linux/threeblood-host
```

## Run the tests

A real Unity 6000.7 Editor runs C# cases and writes values and pictures to `test/golden/`. The tests run the same cases in Blood and compare the results. You do not need Unity to run them.

```sh
npm ci
npx playwright install chromium --only-shell
node tools/api-status.mjs --check
node test/scripts.mjs
```

`test/` has one test for each area. The [gates](docs/releases/v1.0.0.md#gates) give the limits. To write new results, use `tools/oracle/run <cases> <out>` with an installed Editor.

On GitHub, and here without Unity, `tools/ci` runs the tests in parts:

```sh
tools/ci tests        # each test/*.mjs that needs no Unity, a graphics card or a quiet PC; on CI one part: tests <part>/13
tools/ci picture      # the smoke scene against the Unity picture, and each feature removed in turn
tools/ci speed        # the counts of the smoke scene, and this commit against the merge base of origin/main
```

## Make a change

1. Write a test that fails first. For behavior, compare with a result of Unity in `test/golden/`.
2. Make the smallest change that passes, and keep names, argument order and defaults as in Unity.
3. Run the tests of the area that you changed.
4. Open a pull request that says what changes for a user and which tests you ran. CI runs the rest.

The [roadmap](docs/releases/v1.0.0.md) has the order of the work, and the [PRD index](docs/PRDs/README.md) has the plan of each part.

## Build the download

Each [release](https://github.com/ThreeNativeHQ/bloodvolt/releases) needs `install.sh` and every `unityengine-<version>-*.tar.xz` file of `.package`: the start archive and the packs for the compiler, web, Linux, Windows and Android. Without a pack, the first build of that target fails. To build them in the clone, you need the tools of [Build from source](#build-from-source), `engine setup windows`, `engine setup android`, Docker, rsync and `dpkg-deb`. The build downloads about 2 GB:

```sh
tools/package 0.0.1
ENGINE_URL="file://$PWD/.package" .package/install.sh
```

`ENGINE_URL` is the folder or address with `install.sh` and every `unityengine-<version>-*.tar.xz` file.
