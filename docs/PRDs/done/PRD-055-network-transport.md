# PRD-055 — A game plays online with the Unity Transport API

**Status:** DONE
**Priority:** P1 — a game cannot talk to a server at all (AC-1, AC-2), so no online game is possible.
**Release:** [v0.2.0](../../releases/v0.2.0.md)
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** a ThreeBlood release with its PRD-042
**Lane:** Opus 5.6 high: connection states, limits and two transports. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

João, 2027-01-01: UDP first, WebSocket as the fallback. Use the Unity API, or add a new capability that the command line finds.

| Fact | Source |
|---|---|
| The engine has no network code. `engine api websocket` finds nothing | run on 2027-01-01 |
| Unity has this API in its package `com.unity.transport`, not in the engine module. So `api/unity/api.json` does not have it | search of that file |
| ThreeBlood PRD-042 gives raw WebTransport and WebSocket connections | its PRD |
| The Omaha Beach game already plays online over both transports, with the protocol "wire v1" of ThreeNative | `net-protocol.ts`, `net-session.ts` and `net-websocket.ts` of `@threenative/core` |
| `engine api` searches public names and their `///` lines. Its list `Own features` says "None yet." | `api_search` in `tools/cli/engine` |

Read in the public manual of Unity Transport 2.6.0 on 2027-01-01:

- `NetworkDriver.Connect` takes a `NetworkEndpoint`, and optionally a payload. An endpoint cannot hold a domain name.
- The list of event types is `Empty`, `Connect`, `Data` and `Disconnect`. The reason of a disconnect is one byte in the reader of that event.
- `CreatePipeline` takes stages. `NullPipelineStage` and `ReliableSequencedPipelineStage` exist.

## Solution

1. **Unity names**, in `src/net/`:
   - `NetworkDriver`: `Create`, `Connect`, `Disconnect`, `ScheduleUpdate`, `PopEvent`, `PopEventForConnection`, `BeginSend`, `EndSend`, `AbortSend`, `CreatePipeline`, `GetConnectionState`, `GetMaxSupportedPayloadSize`, `Dispose`.
   - `NetworkConnection`, `NetworkConnection.State`, `NetworkEvent.Type`, `NetworkPipeline`, `NetworkSettings`, `NetworkEndpoint` and `Error.DisconnectReason`.
   - `DataStreamWriter` and `DataStreamReader` with the byte, short, int, long, float and bytes members.
   - `ScheduleUpdate()` returns a `JobHandle`, so that `driver.ScheduleUpdate().Complete()` works as Unity developers write it. The engine has no `JobHandle` yet. Add only `Complete`.
2. **New capabilities**, because Unity has no name for them. Each one gets a `///` line with the words that a developer searches, and a line under `Own features`:

   | Name | Why |
   |---|---|
   | `NetworkDriver.Connect(url, payload)` | WebTransport needs an address with a domain name. The payload is the credential of the player |
   | `NetworkSettings.WithApplicationProtocol(name)` | The server checks the name and version of the game protocol |
   | `NetworkSettings.WithServerCertificateHash(hash)` | A local test server with its own certificate |
   | `NetworkDriver.GetTransport(connection)` → `NetworkTransport.WebTransport` or `NetworkTransport.WebSocket` | A game or a test sees which path it got |

3. **Pipelines are channels.** `NetworkPipeline.Null` is channel 1 and unreliable. Each `CreatePipeline` adds the next number: reliable with `ReliableSequencedPipelineStage`, unreliable with `NullPipelineStage`. Create them before `Connect`. Other stages give an error that names the two that work.
4. **Wire v1, in Blood.** Each frame has an 8-byte header in big-endian order: version 1, kind, channel (2 bytes), length (4 bytes). HELLO goes out, WELCOME comes back, and then one BIND and BOUND for each reliable channel. With WebTransport, each reliable channel has its own stream and the others use datagrams. With a WebSocket, each binary message is one frame.
5. **The fallback.** Try WebTransport for 3 seconds. If it fails or is not there, use WebSocket for the rest of the 10 seconds. A local `http` address uses WebSocket at once. A server that refuses the handshake gives `Disconnect` and no fallback. These are the rules of ThreeNative.
6. **A slow line.** When more than 64 KiB wait to go out on a WebSocket, an unreliable channel keeps only its newest message. Reliable data that waits has a limit of 1 MiB, and then `EndSend` returns an error.

**Clean room:** use only the public manual and measured results. Do not open the source of the package.

## Non-Goals

- `Bind`, `Listen` and `Accept`. A game is a client here, because a browser cannot listen.
- Netcode for GameObjects: no `NetworkVariable`, RPC, prediction or lobby.
- `UnityWebRequest` and logins. They need their own PRD. Without them a game joins a server by its address.
- Voice chat. It needs an Opus codec.
- The network simulator, encryption settings and Relay of the package.

## Acceptance Criteria

- [x] AC-1 [local]: In the browser and on Linux, a game connects over WebTransport and exchanges reliable and unreliable messages with a wire v1 test server. Reliable ones arrive complete and in order. — proof: `node test/network.mjs` — Evidence: Debian laptop, 2027-01-01, commit 1ac2041, exit 0. Over WebTransport and over WebSocket, 600 of 600 reliable messages (1.2 MB) came back in order with equal bytes, in Chromium and in the Linux player. 30 of 32 or 33 unreliable ones were back when the case ended.
- [x] AC-2 [local]: With UDP blocked, the same game connects over WebSocket in less than 5 seconds, without a change in its code, and `GetTransport` says `WebSocket`. — proof: `node test/network.mjs` — Evidence: Debian laptop, 2027-01-01, commit 1ac2041, exit 0. The server takes UDP packets and gives no answer. The WebSocket was ready after 3.07 s in Chromium and 3.13 s on Linux, and `GetTransport` says `WebSocket`. Chromium also fell back to `wss` (3.08 s).
- [x] AC-3 [local]: The bytes of `DataStreamWriter` and the values of `DataStreamReader`, also after the end of the data, are equal to Unity. The order of the events of connect, send, receive and disconnect is equal too. — proof: `node test/network.mjs unity`, with golden files from `tools/oracle/run` — Evidence: Debian laptop, commit 4b49691, exit 0. 65 recorded values are equal: the bytes, the reads after the end, the addresses and the error numbers. The states, the queue and the order of the events are equal too. The differences that the language makes are under Decisions.
- [x] AC-4 [local]: A wrong credential, a wrong protocol name, a server that stops and a broken frame each give one `Disconnect` with a reason, and the game goes on. — proof: `node test/network.mjs` — Evidence: Debian laptop, 2027-01-01, commit 1ac2041, exit 0. On both transports, each case gave one `Disconnect`: wrong credential and wrong protocol name 6 (`AuthenticationFailure`), broken frame 7 (`ProtocolError`), closed or killed server 3 (`ClosedByRemote`), nobody there 2 (`MaxConnectionAttempts`). The next case then ran in the same game. A killed WebTransport server shows after 15 s on Linux, because UDP does not tell it. `node test/network.mjs wire` has each broken frame on bytes.
- [x] AC-5 [local]: When the line stalls for 2 seconds on a WebSocket, the server then gets the newest unreliable message and not the old ones, and no reliable one is lost. — proof: `node test/network.mjs` — Evidence: Debian laptop, 2027-01-01, commit 1ac2041, exit 0. After 2 s without a read, 137 of 181 unreliable messages arrived in Chromium and 132 of 179 on Linux. The newest one was the last one sent, and the others were replaced. All reliable messages (150 and 144, 60 KB each) arrived. The slow case now sends a fixed 210 reliable messages (12 MiB) at any frame rate (commit a74ff22). At 25 frames per second the old case failed on 39c2dc3 in Chromium (`the slow line sent each old message`, sent 76, loose 76, looseGot 76). Debian laptop, 2027-01-02, commit a74ff22, exit 0 at both frame rates, both systems, both transports:
  - 25 frames per second, `SLOW_FPS=25 node test/network.mjs browser linux`, browser: slow sent 210, got 210, loose 76, looseGot 64, looseLast 75; slow udp sent 210, got 210, loose 76, looseGot 76, looseLast 75
  - 25 frames per second, Linux: slow sent 210, got 210, loose 75, looseGot 62, looseLast 74; slow udp sent 210, got 210, loose 75, looseGot 75, looseLast 74
  - 50 frames per second, `SLOW_FPS=50 node test/network.mjs browser linux`, browser: slow sent 210, got 210, loose 151, looseGot 89, looseLast 150; slow udp sent 210, got 210, loose 151, looseGot 151, looseLast 150
  - 50 frames per second, Linux: slow sent 210, got 210, loose 150, looseGot 87, looseLast 149; slow udp sent 210, got 210, loose 150, looseGot 150, looseLast 149
  At full speed (about 60 frames per second) exit 0 too: browser slow 99 of 181, Linux slow 95 of 179, and 210 of 210 reliable everywhere. `slow` is WebSocket and `slow udp` is WebTransport.
- [x] AC-6 [local]: A Blood client joins the existing Omaha Beach match server with the token `dev-0` and receives the match state, over each transport. — proof: `MATCH_SERVER=<fps-server> node test/network.mjs match` — Evidence: Debian laptop, commit af1ba59, 2027-01-01, exit 0. Two Blood clients (`dev-0` and `dev-1`) fill the match of two seats. In 3 seconds, the client `dev-0` got 18 or 19 reliable messages, the first one with the match state, and 90 or 91 unreliable ones, over WebTransport and over WebSocket, in Chromium and in the Linux player. This server build has two channels. It takes a page only from an address in `MATCH_ALLOWED_ORIGINS`, and it takes a native client without an `Origin`.
- [x] AC-7 [local]: `engine api` finds the new names with each of the searches `websocket`, `webtransport`, `udp`, `multiplayer` and `server`, and lists them under `Own features`. — proof: `node test/cli.mjs` — Evidence: Debian laptop, commit 05fabd1, exit 0. Each of the five searches finds the four new names.
- [x] AC-8 [local]: A game without a network has the same frame time as before, and a steady connection with 60 messages each second does not grow the memory in 1,000 frames. — proof: `node test/network.mjs speed` — Evidence: desktop, quiet, 2027-01-02, commit d0faad2, three runs of `node test/network.mjs speed` through desk.sh, all exit 0 (load 4.2, 4.7 and 6.3): `Without a network, a frame takes 8.8 ns more`, `9.1 ns more` and `8.8 ns more`. With a steady connection of 60 messages each second the memory is 2,752,512 bytes after 1,000 frames and after 20,000 more (21,000 frames) over WebSocket and over WebTransport, at 19.9 and 19.2, 18.4 and 17.4, 28.3 and 18.4 microseconds for a frame. `tools/speed-compare --rounds 3` runs in the `speed` job of the GitHub checks.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Transport | Game script → `NetworkDriver` → `src/net/` → `three.gpu.netOpen` | New | AC-1 to AC-6 |
| Discovery | `engine api <words>` → `///` lines and `Own features` in `tools/cli/engine` | Replaces "None yet." | AC-7 |

## Decisions

- 2027-01-01 (João): UDP with a WebSocket fallback. Use the Unity API, or a new capability that the command line finds.
- 2027-01-01 (agent): The protocol, the fallback and the API are here, and only the raw connection is in ThreeBlood. Each rule then exists once, in Blood, for both hosts.
- 2027-01-01 (agent): Wire v1 of ThreeNative and not the protocol of Unity. João's servers already speak it, and the protocol of Unity is not in its public manual.

- 2027-01-01 (agent): `ScheduleUpdate` reads the data of the host, makes the events and sends the queues. Between two updates, `networkFrame` of the player only keeps the records of the frame. So events come at the same call as in Unity, and the events that a game leaves are gone at the next update.
- 2027-01-01 (agent): the whole connect has 10 seconds. No answer gives `MaxConnectionAttempts`, an open connection without the end of the handshake gives `Timeout`, a server that closes in the handshake gives `AuthenticationFailure`, and a frame that is wrong gives `ProtocolError`. Later, the end by the server gives `ClosedByRemote`. The log has the text of the host or the server.
- 2027-01-01 (agent): a WebSocket takes no certificate hash in either host. So with `WithServerCertificateHash`, an `https` address of `localhost` or `127.0.0.1` falls back to `ws` and not to `wss`. Each other address falls back to `wss` only.
- 2027-01-01 (agent): a broken datagram is a lost datagram. A broken frame on a stream or on a WebSocket ends the connection, because those lose no bytes.
- 2027-01-01 (agent): a game that does not call `ScheduleUpdate` keeps the newest 256 datagrams. More than 2 MiB of other data ends the connection with `ProtocolError`.
- 2027-01-01 (agent): differences to Unity. A `DataStreamWriter` has one owner in Blood, so a copy is a move. `CreatePipeline` takes at most three stages, because Blood has no variable argument lists. A default `NetworkEndpoint` gives port 0, and the Editor throws. `Connect` needs `WithApplicationProtocol`, because wire v1 has no connection without a protocol name.
- 2027-01-01 (agent): `typeof(ReliableSequencedPipelineStage)` needs one line in `tools/lower`: a constant of the engine works with its bare name.
- 2027-01-01 (agent): `Disconnect` is no slow close. Measured in Chromium and on Linux (Debian laptop, commit c866a51, `node test/network.mjs browser linux`, exit 0), with the messages and `Disconnect` in one frame. WebTransport: the server got 0 of 1 small message, and 0 of 4 messages of 51,200 bytes. WebSocket: 1 of 1, and 2 of 4. The comment and the guide say so.
- 2027-01-01 (agent): `PopEventForConnection` goes on where it stopped. 40,000 small messages took 464 ms and take 1.4 ms now (Debian laptop). `node test/network.mjs wire` has the test, also with two connections that mix.
- 2027-01-02 (agent): the slow case of the network test sends a fixed 210 messages of 60,000 bytes (12 MiB) instead of one each frame, because one each frame fills the kernel buffers only from about 50 frames per second: at 26 frames per second (GitHub CI) 3 MB stayed in the buffers and nothing was replaced. The test app reads `SLOW_FPS` to hold the slow case at a frame rate. The rules of the engine did not change.

## Execution Phases

#### Phase 1: A game exchanges messages

**Status:** DONE
**Files:** src/net/driver.blood, src/net/wire.blood, src/net/stream.blood, src/net/settings.blood, test/network.mjs, test/network/
**Implementation:** Write the Unity cases for the two stream types and the events. Write the test server and the failing test. Then the WebSocket path, the WebTransport path and the fallback.

- [x] A game talks to a server over both transports. — proof: `node test/network.mjs` — covers AC-1 to AC-5, AC-8.

#### Phase 2: A real server, and agents find it

**Status:** DONE
**Files:** tools/cli/engine, tools/cli/AGENTS.md, docs/guide.md, test/cli.mjs, test/network.mjs
**Implementation:** Join the Omaha Beach server. Add the `///` lines, the `Own features` list, and a short example for agents in the two guides.

- [x] A Blood client joins the match server, and `engine api` finds the network. — proof: `node test/network.mjs match` and `node test/cli.mjs` — covers AC-6, AC-7.
