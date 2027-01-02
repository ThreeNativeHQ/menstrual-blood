# PRD-044 — A web game in one HTML file that opens with a double click

**Status:** DONE
**Priority:** P2 — to show a web build to another person you need a web server with special headers (AC-1).
**Complexity:** 4 (MEDIUM)
**Owner:** João
**Depends on:** PRD-036 for phase 2 only, which changes `tools/cli/engine`
**Lane:** branch `one-html-file`, DeepSeek V4.1 Flash max. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

`orc-blood` publishes a game as one page. A person gets the file by mail or chat and opens it.

| Fact | Source |
|---|---|
| A web build is a folder of 5.4 MB: a page, JavaScript modules, `app.wasm`, `assets.json`, `assets/` | new game of release 0.1.0 |
| The page loads its parts with `fetch('./…')`, `import './…'` and `new URL('./…', import.meta.url)` | `host/web/gpu/*.js` and `host/web/assets/index.js` of ThreeBlood, `tools/web/*.js` |
| Without `crossOriginIsolated` the page already runs the app without its own thread and with one job thread | `tools/web/build:23`, `threads.js:5` |
| `microphone.js` loads as an audio worklet, and `thread.js` and `worker.js` as workers | `audio.js:810`, `threads.js:12`, `main.js:71` |

A page from the disk cannot be `crossOriginIsolated`. So this file uses one processor core, and the folder stays the fast form.

## Solution

`tools/web/single <folder> <file.html>` reads a finished web build and writes one page.

1. Each file of the folder goes into the page: text as text, other files compressed and in base64. The browser decompresses them with `DecompressionStream`.
2. A small script in the page gives the modules and files to the program without a network request. The first design to try: make a blob address for each module in the order of its imports, and answer `fetch` for the relative addresses of the build from the page.
3. The script escapes the content, so that `</script>` in a file of a game does not end the page early.
4. `engine build web --single` writes `build/<name>.html` beside the folder.

The tool uses only Node, without a package. ThreeBlood needs no change. If one address in ThreeBlood cannot be answered from the page, write a minimal example under `## Blocked on` and stop that point.

## Non-Goals

- Threads in the one file.
- Encryption or protection of the game files.
- An upload to a web site.

## Acceptance Criteria

- [x] AC-1 [local]: `examples/game` as one file, opened from a `file://` address in Chrome, makes zero network requests, writes no error, and draws the same picture as the folder at the same frame. — proof: `node test/single.mjs` — Evidence: 2026-12-31, Debian laptop: `AC-1 the one page makes no request, writes no error and draws the picture of the folder at the same frame`. Protocol requests of the one page: only the page itself and its blob addresses. The two screenshots are equal byte for byte: `evidence/single044-folder.png` and `evidence/single044-single.png` (sha256 f70968a4…).
- [x] AC-2 [local]: In that page a key moves the player, a sound plays, and a value of `PlayerPrefs` is there after a reload. — proof: `node test/single.mjs` — Evidence: 2026-12-31, Debian laptop: `AC-2 a key moved the player from z -8 to z -7.833333`, `AC-2 a sound played: 1 source(s) started`, `AC-2 PlayerPrefs kept its value over the reload` (`runs 0` then `runs 1` after `page.reload()`).
- [x] AC-3 [local]: A text asset with `</script>`, `<!--` and characters outside ASCII arrives in the game byte for byte. — proof: `node test/single.mjs` — Evidence: 2026-12-31, Debian laptop: `AC-3 the text asset with </script>, <!-- and letters outside ASCII arrived byte for byte`. A TextAsset of 82 bytes (`weird.txt`: `héllo — 日本語 😀`, `</script><script>…`, `<!--`) was compared with `TextAsset.bytes` inside the game.
- [x] AC-4 [local]: The file of `examples/game` is at most 1.4 times the gzip size of its folder. Record both sizes and the time to the first frame. — proof: `node test/single.mjs` — Evidence: 2026-12-31, Debian laptop: `AC-4 the file is 3248289 bytes, the folder gzip is 2386392 bytes, ratio 1.361, first frame after 423 ms`. The gzip size is the sum of `gzipSync` (default level) of each file of the folder.
- [x] AC-5 [local]: `engine build web --single` in a new game writes the file, and the folder has the same bytes as without the flag. It works from the installed download. — proof: `node test/cli.mjs single && node test/cli.mjs clean` — Evidence: 2027-01-01, commit 521985c. Red first: `engine build web --single` stopped with the usage error. `single`, desktop and Debian laptop: `build/one_page.html is 2564177 bytes, build/web has the same 29 files, a bad build keeps the page`. `clean`, Debian laptop, exit 0: the download in a Debian 12 container without Node stops with one line that names Node.js, and with the Node 18 of Debian it writes the page, which draws from a `file://` address. The Mac download keeps `tools/web/single` but builds no web page (PRD-035), and it was not built here. After the review, the page is packed from the output of its own build, not from the shared `build/web` (2ae16c1). A check in `single` replaces `build/web` while the packer runs: red before the fix (`the page has the files of another build`), green after it. `single`, `errors` and `clean` pass again at 2ae16c1 on the Debian laptop.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| One page | `engine build web --single` → `tools/web/build` → `tools/web/single` | New last step. The folder does not change | AC-1, AC-5 |

## Execution Phases

#### Phase 1: The page opens from the disk

**Status:** DONE
**Files:** tools/web/single (new), test/single.mjs (new)
**Implementation:** Write the test first, with the browser helpers of the existing web tests, and see it fail. This phase touches no file of PRD-036.

- [x] The one file plays as the folder does, without a server. — proof: `node test/single.mjs` — covers AC-1, AC-2, AC-3, AC-4. — Evidence: 2026-12-31, Debian laptop, exit 0: `PASS`. Again with ThreeBlood 1.6.0 on the same day: `PASS`, 3,431,193 bytes, ratio 1.362.

#### Phase 2: The command

**Status:** DONE
**Files:** tools/cli/engine, test/cli.mjs, docs/guide.md, tools/ci, tools/package-common, tools/package-mac, tools/web/package.json (new)
**Implementation:** Start after PRD-036 and PRD-043 are on `main`.

- [x] The flag works in a clone and in the download. — proof: `node test/cli.mjs single && node test/cli.mjs clean` — covers AC-5. — Evidence: as AC-5. The download removes the root `package.json`, so it needs `tools/web/package.json`: without it Node 18 stops with `Cannot use import statement outside a module`.
