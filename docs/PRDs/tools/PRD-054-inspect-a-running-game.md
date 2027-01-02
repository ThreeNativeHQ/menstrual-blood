# PRD-054 — Agents read and change a running game

**Status:** NOT STARTED
**Release:** [v0.4.0](../../releases/v0.4.0.md)
**Priority:** P2 — an agent sees only the picture and the log of a running game, so it must add log lines and build again to read one value (AC-1, AC-2).
**Complexity:** 7 (HIGH)
**Owner:** João
**Depends on:** PRD-015 and PRD-040, both done. It is independent of PRD-052 and PRD-053.
**Lane:** Opus 5.6 high. Follow the [lane rules](../../releases/v1.0.0.md#lane-rules).

## Context

Read in the code on 2027-01-01:

| Fact | Source |
|---|---|
| Blood has no reflection. The build step writes JSON code for the structs of a game, but only if the game names `JsonUtility` | `tools/lower/json.blood`, `tools/lower/types.blood` |
| That code reads and writes the public fields of a script too, through its accessors | `Table.jsonSource` in `tools/lower/json.blood` |
| Each script registers its name and its type number | `registerScript` in `src/scripting/frame.blood` |
| `GameObject.Find`, `GetComponents`, `AddComponent`, `Instantiate` and `Destroy` exist | `src/core/` |
| Object ids have a generation, so an old id cannot reach a new object | `allocate` in `src/core/component.blood` |
| The player has no way to receive a command while it runs | `tools/platform/bridge.c` |

## Solution

1. **Start.** `engine run --inspect` builds the Linux player with the JSON code for each script and opens a local socket in a private temporary folder. Only the same user can open it. A normal build has neither the code nor the socket.
2. **Use.** `engine inspect <command>` sends one command to the running game of this folder and prints one JSON answer. An agent needs only its shell, with no server and no new dependency.

| Command | Answer |
|---|---|
| `list [name]` | Each object with its id, name, parent, active state and component names |
| `get <id> [component]` | The values of its components |
| `set <id> <component> <json>` | Changes the named fields and gives the new values |
| `create <name> [primitive]` | Makes an object, or a Unity primitive, and gives its id |
| `add <id> <component>` | Adds a component by name |
| `destroy <id>` | Destroys the object, as `Object.Destroy` does |

3. **When.** The engine runs the commands at the start of a frame, before the scripts. So a script never sees half of a change.
4. **Values.** Scripts give the public fields that `JsonUtility` supports. Built-in types have a short fixed list: `Transform`, `Rigidbody`, `Camera`, `Light`, `Renderer`, `Collider` and `AudioSource`. Names are those of Unity, for example `localPosition`. A change uses the public setter, so physics and drawing see it. A reference to another object is its id, and it is read only.
5. **Errors.** An answer is `{"ok":true,…}` or `{"ok":false,"error":…,"fix":…}`. For a wrong component or field name, `fix` lists the correct names. The command exits 1 on an error.

Risks:

- The socket can change the game. It exists only with `--inspect`, on this machine and for this user. An export never has it.
- The JSON code for each script makes the build larger and slower. Measure both and record them here.
- A large scene gives a long answer. `list` stops at 200 objects and says how many more there are.

## Non-Goals

- A scene editor, undo, batches of changes, selection with the mouse, and saving changes to the source of the game.
- The browser, Windows, macOS and phones. They can follow when the Linux form is useful.
- Private fields, calls of methods, and each built-in component.
- An MCP server. The shell command is enough for an agent.

## Acceptance Criteria

- [ ] AC-1 [local]: In the running sample game, `list` gives each object of the scene with its parent and components, equal to what a script in the game counts. — proof: `node test/inspect.mjs` — Evidence: pending.
- [ ] AC-2 [local]: `get` gives the public fields of a script and the values of the seven built-in types, equal to what a script reads in the same frame. — proof: `node test/inspect.mjs` — Evidence: pending.
- [ ] AC-3 [local]: After `set`, a script reads the new speed in its next `Update`, and a moved `Rigidbody` collides at its new place. — proof: `node test/inspect.mjs` — Evidence: pending.
- [ ] AC-4 [local]: `create`, `add` and `destroy` work in a running game: the new script gets `Awake` and `Start`, and the destroyed one gets `OnDestroy`. — proof: `node test/inspect.mjs` — Evidence: pending.
- [ ] AC-5 [local]: An old id, an unknown component, a wrong field, a wrong type and broken JSON each give their own error and exit 1, and the game runs on without a change. — proof: `node test/inspect.mjs` — Evidence: pending.
- [ ] AC-6 [local]: A normal web or Linux build holds no inspect command, no socket code and no JSON code for a script that does not name `JsonUtility`. An `--inspect` build holds all three, so the check can fail. — proof: `node test/cli.mjs inspect` — Evidence: pending.
- [ ] AC-7 [local]: Another user of the machine cannot open the socket, and it is gone after the game ends. — proof: `node test/inspect.mjs` — Evidence: pending.

## Integration Ledger

| Capability | Consumer path | Disposition | Evidence |
|---|---|---|---|
| Commands | `engine inspect` → socket in `tools/platform` → `src/scripting/inspect.blood` at the start of `Player.frame` | Added, only in an `--inspect` build | AC-1 to AC-5 |
| Values of scripts | `tools/lower/json.blood` → the same functions as `JsonUtility` | Reused, switched on for each script by the flag | AC-2, AC-3 |
| Instructions for agents | `tools/cli/AGENTS.md`, "Check your work" | One new line | AC-1 |

## Decisions

- 2027-01-01 (João): agents must inspect a running game. The scene editor features are out, because they are not useful for us.
- 2027-01-01 (engineering): a shell command and not an MCP server. It works for each agent and needs no Node.
- 2027-01-01 (engineering): the commands call the public Unity API of this engine and have no second way to change an object.

## Execution Phases

#### Phase 1: Read a running game

**Status:** NOT STARTED
**Files:** src/scripting/inspect.blood (new), src/player.blood, tools/platform/bridge.c, tools/platform/platform.blood, tools/lower/types.blood, tools/lower/json.blood, tools/cli/engine, test/inspect.mjs (new), test/inspect/ (new)
**Implementation:** Write the failing test. Keep the code behind the build flag, so that AC-6 holds from the first commit. Choose the client of the socket from what the download already has, and record it under Decisions. Use state slot 54.

- [ ] An agent reads objects and values. — proof: `node test/inspect.mjs` and `node test/cli.mjs inspect` — covers AC-1, AC-2, AC-6, AC-7.

#### Phase 2: Change a running game

**Status:** NOT STARTED
**Files:** src/scripting/inspect.blood, tools/cli/engine, tools/cli/AGENTS.md, docs/guide.md, test/inspect.mjs
**Implementation:** Check the whole command before the first change, so that an error changes nothing. Then add the commands and the error texts.

- [ ] An agent changes values and objects, and wrong commands are safe. — proof: `node test/inspect.mjs` — covers AC-3, AC-4, AC-5.
