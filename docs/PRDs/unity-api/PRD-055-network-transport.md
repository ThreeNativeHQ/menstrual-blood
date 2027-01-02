# PRD-055 — A game plays online with the Unity Transport API

**Status:** NOT STARTED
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

- [ ] AC-1 [local]: In the browser and on Linux, a game connects over WebTransport and exchanges reliable and unreliable messages with a wire v1 test server. Reliable ones arrive complete and in order. — proof: `node test/network.mjs` — Evidence: pending.
- [ ] AC-2 [local]: With UDP blocked, the same game connects over WebSocket in less than 5 seconds, without a change in its code, and `GetTransport` says `WebSocket`. — proof: `node test/network.mjs` — Evidence: pending.
- [ ] AC-3 [local]: The bytes of `DataStreamWriter` and the values of `DataStreamReader`, also after the end of the data, are equal to Unity. The order of the events of connect, send, receive and disconnect is equal too. — proof: `node test/network.mjs unity`, with golden files from `tools/oracle/run` — Evidence: pending.
- [ ] AC-4 [local]: A wrong credential, a wrong protocol name, a server that stops and a broken frame each give one `Disconnect` with a reason, and the game goes on. — proof: `node test/network.mjs` — Evidence: pending.
- [ ] AC-5 [local]: When the line stalls for 2 seconds on a WebSocket, the server then gets the newest unreliable message and not the old ones, and no reliable one is lost. — proof: `node test/network.mjs` — Evidence: pending.
- [ ] AC-6 [local]: A Blood client joins the existing Omaha Beach match server with the token `dev-0` and receives the match state, over each transport. — proof: `MATCH_SERVER=<fps-server> node test/network.mjs match` — Evidence: pending.
- [ ] AC-7 [local]: `engine api` finds the new names with each of the searches `websocket`, `webtransport`, `udp`, `multiplayer` and `server`, and lists them under `Own features`. — proof: `node test/cli.mjs` — Evidence: pending.
- [ ] AC-8 [local]: A game without a network has the same frame time as before, and a steady connection with 60 messages each second does not grow the memory in 1,000 frames. — proof: `node test/network.mjs speed` — Evidence: pending.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Transport | Game script → `NetworkDriver` → `src/net/` → `three.gpu.netOpen` | New | AC-1 to AC-6 |
| Discovery | `engine api <words>` → `///` lines and `Own features` in `tools/cli/engine` | Replaces "None yet." | AC-7 |

## Decisions

- 2027-01-01 (João): UDP with a WebSocket fallback. Use the Unity API, or a new capability that the command line finds.
- 2027-01-01 (agent): The protocol, the fallback and the API are here, and only the raw connection is in ThreeBlood. Each rule then exists once, in Blood, for both hosts.
- 2027-01-01 (agent): Wire v1 of ThreeNative and not the protocol of Unity. João's servers already speak it, and the protocol of Unity is not in its public manual.

## Execution Phases

#### Phase 1: A game exchanges messages

**Status:** NOT STARTED
**Files:** src/net/driver.blood, src/net/wire.blood, src/net/stream.blood, src/net/settings.blood, test/network.mjs, test/network/
**Implementation:** Write the Unity cases for the two stream types and the events. Write the test server and the failing test. Then the WebSocket path, the WebTransport path and the fallback.

- [ ] A game talks to a server over both transports. — proof: `node test/network.mjs` — covers AC-1 to AC-5, AC-8.

#### Phase 2: A real server, and agents find it

**Status:** NOT STARTED
**Files:** tools/cli/engine, tools/cli/AGENTS.md, docs/guide.md, test/cli.mjs, test/network.mjs
**Implementation:** Join the Omaha Beach server. Add the `///` lines, the `Own features` list, and a short example for agents in the two guides.

- [ ] A Blood client joins the match server, and `engine api` finds the network. — proof: `node test/network.mjs match` and `node test/cli.mjs` — covers AC-6, AC-7.
