// PRD-055: a game plays online with the names of Unity Transport.
//   node test/network.mjs unity   the streams, NetworkEndpoint, the states and the event order against test/golden/network
//   node test/network.mjs wire    the handshake, the fallback, each broken frame and a slow line, on bytes. This file is the host
//   node test/network.mjs speed   the time of a frame without a network, and the memory with 60 messages each second
//   node test/network.mjs browser, or linux   a game in Chromium or in the Linux player, with the server of test/network/server
//   MATCH_SERVER=<fps-server of Omaha Beach> node test/network.mjs match   the same game joins a real match server, in both.
//     MATCH_ON=browser or linux takes one of them, and MATCH_CHANNELS=uru fits a server with a voice channel
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { X509Certificate, createHash } from 'node:crypto'
import { once } from 'node:events'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { loadavg, tmpdir } from 'node:os'
import { join } from 'node:path'

process.chdir(new URL('..', import.meta.url).pathname)
const parts = process.argv.slice(2), runs = name => parts.length === 0 ? name !== 'match' || !!process.env.MATCH_SERVER : parts.includes(name)
const golden = JSON.parse(readFileSync('test/golden/network/values.json'))
// The slow line case can run at a lower frame rate (SLOW_FPS=25): the amount of data in the 2 seconds must not depend on it.
const slowFps = Number(process.env.SLOW_FPS ?? 0)
const dir = mkdtempSync(join(tmpdir(), 'network-'))
const children = []
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1))
process.on('exit', () => { for (const child of children) child.kill(); rmSync(dir, { recursive: true, force: true }) })

let module
if (['unity', 'wire', 'speed'].some(runs)) {
  const program = join(dir, 'network.wasm')
  execFileSync('tools/runtime/build', ['test/network/app', 'game.root', program], { stdio: 'inherit' })
  module = new WebAssembly.Module(readFileSync(program))
}
const textAt = (game, at) => new TextDecoder().decode(new Uint8Array(game.memory.buffer, Number(at) + 4, new DataView(game.memory.buffer).getUint32(Number(at), true)))

// A game and its host in this file: `records` go into a frame, and the network calls of the game come out.
const [OPEN, CLOSED, WAITING, DATA] = [48, 49, 50, 51], [WEBTRANSPORT, WEBSOCKET] = [0, 1]
const [HELLO, WELCOME, BIND, BOUND, MESSAGE] = [1, 2, 3, 4, 16]
const utf8 = text => new TextEncoder().encode(text)
const frame = (kind, channel, payload = []) => Uint8Array.of(1, kind, channel >> 8, channel & 255, ...[24, 16, 8, 0].map(s => payload.length >>> s & 255), ...payload)
const number = (value, extra = 0) => new Uint8Array([...new Uint8Array(Int32Array.of(value).buffer), ...new Uint8Array(extra)])
class Play {
  constructor() {
    this.game = new WebAssembly.Instance(module).exports
    this.game.__wasm_call_ctors?.()
    this.size = 1 << 18
    this.output = Number(this.game.blood_alloc(this.size * 4, 16)) >>> 0
    this.time = 1000
    this.records = []
    this.data = []
  }
  words() { return new Uint32Array(this.game.memory.buffer, this.output, this.size) }
  connect(url, { token = 'me', kinds = 'ru', hash = '' } = {}) {
    const given = [url, token, kinds, hash].map(text => {
      const bytes = utf8(text), at = Number(this.game.blood_alloc(bytes.length + 1, 16)) >>> 0
      new Uint8Array(this.game.memory.buffer).set(bytes, at)
      return [at, bytes.length]
    })
    return this.game.connect(...given.flat().map(BigInt))
  }
  open(id, datagram = 0) { this.records.push([OPEN, id, datagram]) }
  waiting(id, bytes) { this.records.push([WAITING, id, bytes]) }
  closed(id, code, reason) {
    const bytes = utf8(reason), words = new Uint32Array(Math.ceil(bytes.length / 4))
    new Uint8Array(words.buffer).set(bytes)
    this.records.push([CLOSED, id, code, bytes.length, ...words])
  }
  give(id, stream, ...messages) { for (const bytes of messages) this.data.push([id, stream, bytes]) }
  // One frame. The data record comes first, as in the contract. Gives the network calls of the frame.
  frame({ ms = 16, update = 1 } = {}) {
    this.time += ms
    const records = [...this.records], pointers = []
    if (this.data.length) {
      const size = this.data.reduce((n, [, , bytes]) => n + 12 + (bytes.length + 3 & ~3), 0), at = Number(this.game.blood_alloc(size, 16)) >>> 0
      const view = new DataView(this.game.memory.buffer, at, size)
      let to = 0
      for (const [id, stream, bytes] of this.data) {
        view.setUint32(to, id, true); view.setUint32(to + 4, stream, true); view.setUint32(to + 8, bytes.length, true)
        new Uint8Array(this.game.memory.buffer, at + to + 12, bytes.length).set(bytes)
        to += 12 + (bytes.length + 3 & ~3)
      }
      pointers.push([at, size])
      records.unshift([DATA, size, at, 0])
    }
    const input = this.words()
    let at = 2
    for (const [kind, ...words] of records) { input.set([kind, words.length + 2, ...words], at); at += words.length + 2 }
    if (at > 2) { input[0] = 0x4e494254; input[1] = at }
    this.records = []
    this.data = []
    assert.equal(this.game.frame(this.time, update, this.output, this.size), 16)
    for (const [pointer, size] of pointers) this.game.blood_free(pointer, size)
    const head = this.words(), from = head[10], end = head[12], calls = []
    const words = new Uint32Array(this.game.memory.buffer, from, end), bytes = new Uint8Array(this.game.memory.buffer, from, end * 4)
    const cut = (start, count) => bytes.slice(start, start + count), text = (start, count) => new TextDecoder().decode(cut(start, count))
    for (let i = 0; i < end; i += words[i] >>> 8) {
      const code = words[i] & 255, b = i * 4
      if (code === 100) {
        const hash = words[i + 3], urlAt = b + 16 + hash
        calls.push({ call: 'open', id: words[i + 1], kind: words[i + 2], hash: Buffer.from(cut(b + 16, hash)).toString('hex'), url: text(urlAt + 4, new DataView(bytes.buffer, from + urlAt).getUint32(0, true)) })
      } else if (code === 101) calls.push({ call: 'stream', id: words[i + 1], stream: words[i + 2] })
      else if (code === 102) calls.push({ call: 'send', id: words[i + 1], stream: words[i + 2], bytes: cut(b + 16, words[i + 3]) })
      else if (code === 103) calls.push({ call: 'close', id: words[i + 1], reason: text(b + 12, words[i + 2]) })
    }
    return calls
  }
  log() { return textAt(this.game, this.game.log()).split('\n').filter(Boolean) }
  state() { return textAt(this.game, this.game.state()) }
}
const channels = kinds => ['u', ...kinds].map((k, i) => ({ id: i + 1, delivery: k === 'r' ? 'reliable-ordered' : 'unreliable' }))
const welcome = (kinds, change = {}) => utf8(JSON.stringify({ applicationProtocol: 'test/1', sessionId: '0123456789abcdef0123456789abcdef', channels: channels(kinds), maxReliableMessageBytes: 65536, maxQueuedReliableBytes: 1048576, maxQueuedDatagrams: 256, ...change }))
const sent = calls => calls.filter(c => c.call === 'send').map(c => [c.stream, c.bytes])
// A connected client. Gives the id of its connection at the host.
function joined(play, { url = 'http://localhost:5/play', kinds = 'ru', datagram = 1200, change } = {}) {
  assert.equal(play.connect(url, { kinds }), 1)
  const id = play.frame().find(c => c.call === 'open').id, udp = url.startsWith('https')
  play.open(id, udp ? datagram : 0)
  play.frame()
  play.give(id, udp ? 1 : 0, frame(WELCOME, 0, welcome(kinds, change)))
  play.frame()
  for (const { id: channel, delivery } of channels(kinds)) if (delivery !== 'unreliable') { play.give(id, udp ? channel + 1 : 0, frame(BOUND, channel)); play.frame() }
  assert.deepEqual(play.log(), ['Connect Connected'])
  return id
}

// The events of Events.cs, with this file as the server.
function events() {
  const play = new Play(), names = { 1: 'null', 2: 'reliable', 3: 'plain' }, reason = { 2: 'MaxConnectionAttempts', 3: 'ClosedByRemote' }
  // "Data 1 50 of 4 Disconnected" as the C# case writes it.
  const told = lines => lines.map(l => l.replace(/^Data (\d)/, (_, c) => 'Data ' + names[c]).replace(/^Disconnect (\d)/, (_, r) => 'Disconnect 1 ' + reason[r]).replace(/^Connect /, 'Connect 0 ').split(' '))
  const event = line => line.slice(0, -1).join(' '), all = lines => [...told(lines).map(event), 'Empty 0']
  assert.equal(play.connect('http://localhost:5/'), 1)
  let id = play.frame()[0].id
  assert.deepEqual([play.state().split(' ')[0], play.game.say(1, 1, 0)], [golden.connecting[2], golden.connecting[4]])
  play.open(id); play.frame()
  play.give(id, 0, frame(WELCOME, 0, welcome('ru'))); play.frame()
  play.give(id, 0, frame(BOUND, 2)); play.frame()
  assert.deepEqual(all(play.log()), golden.connect)
  assert.equal(play.state().split(' ')[0], golden.connected[0])
  assert.deepEqual([1, 2, 3].map(c => play.game.say(c, c, 0) > 0), golden.send)
  assert.deepEqual(sent(play.frame()).map(([, b]) => `Data ${names[b[3]]} ${b[8]}`).sort(), [...golden['server got']].sort())
  for (let i = 0; i < 3; i++) play.give(id, 0, frame(MESSAGE, 2, number(10 + i)), frame(MESSAGE, 3, number(20 + i, i)), frame(MESSAGE, 1, number(30 + i)))
  play.frame()
  const lines = all(play.log())
  for (const name of ['reliable', 'plain', 'null']) assert.deepEqual(lines.filter(l => l.includes(` ${name} `)), golden['data ' + name])
  assert.deepEqual([lines.at(-1), lines.length], golden['data end'])
  // An update throws away the events that the game left.
  play.give(id, 0, frame(MESSAGE, 2, number(40)), frame(MESSAGE, 2, number(41)))
  const queue = [0, 0].map(() => { play.frame({ update: 2 }); return play.game.queued() })
  assert.deepEqual(queue, golden.queue)
  play.frame()
  assert.deepEqual(play.log(), [])
  play.give(id, 0, frame(MESSAGE, 1, number(50)), frame(MESSAGE, 1, number(51)))
  play.closed(id, 1000, 'bye')
  play.frame()
  assert.deepEqual([...told(play.log()).map(l => `${event(l)} link ${l.at(-1)}`), 'Empty 0 none Disconnected'], golden['remote close events'])
  assert.deepEqual([play.state().split(' ')[0], play.game.say(1, 5, 0), play.game.leave(), Number(play.state().split(' ')[2])], [0, 1, 2, 4].map(i => golden['remote close after'][i]))
  // A second connection, and a close by the game itself.
  joined(play)
  assert.deepEqual([play.game.leave(), play.state().split(' ')[0], play.game.say(1, 6, 0), play.game.leave()], golden['own close'])
  play.frame(); play.frame()
  assert.deepEqual([[...new Set(all(play.log()))], play.state().split(' ')[0]], golden['own close events'])
  play.connect('http://localhost:5/')
  id = play.frame()[0].id
  play.closed(id, 0, 'refused')
  play.frame()
  assert.deepEqual([all(play.log()), play.state().split(' ')[0]], golden.lost)
  console.log('the states and the order of the events equal Unity')
}

if (runs('unity')) {
  const game = new WebAssembly.Instance(module).exports
  game.__wasm_call_ctors?.()
  const got = JSON.parse(textAt(game, game.unity()))
  // A stream has one owner in Blood, so it has no copies. The Editor throws for a stream that nobody made.
  const own = ['copy writer', 'copy writer after', 'copy reader', 'default reader', 'default writer']
  const want = Object.fromEntries(Object.entries(golden).filter(([name]) => /^(stream|read|end|seek|full|copy|default|zero|little|endpoint|reasons|codes|driver|none|empty|disposed)/.test(name) && !own.includes(name)))
  for (const name of Object.keys(want)) assert.deepEqual(got[name], want[name], name)
  assert.deepEqual(Object.keys(got).sort(), Object.keys(want).sort())
  console.log('streams and endpoints equal Unity:', Object.keys(want).length)
  events()
}

if (runs('wire')) {
  const play = new Play(), hash = 'ab'.repeat(32)
  let id, calls
  // The handshake on a WebSocket, byte by byte.
  assert.equal(play.connect('http://localhost:5/play?room=1', { token: 'say "hi" é' }), 1)
  calls = play.frame();
  [{ id }] = calls
  assert.deepEqual(calls, [{ call: 'open', id, kind: WEBSOCKET, hash: '', url: 'ws://localhost:5/play?room=1' }])
  assert.match(play.state(), /^Connecting WebSocket -3 -3 -3$/)
  assert.deepEqual(play.frame(), [], 'nothing goes out before the connection is open')
  play.open(id)
  const hello = { applicationProtocol: 'test/1', credential: 'say "hi" é', channels: channels('ru'), maxReliableMessageBytes: 65536, maxQueuedReliableBytes: 1048576, maxQueuedDatagrams: 256 }
  assert.deepEqual(sent(play.frame()), [[0, frame(HELLO, 0, utf8(JSON.stringify(hello)))]])
  play.give(id, 0, frame(WELCOME, 0, welcome('ru')))
  assert.deepEqual(sent(play.frame()), [[0, frame(BIND, 2)]])
  assert.deepEqual(play.log(), [])
  play.give(id, 0, frame(BOUND, 2), frame(MESSAGE, 2, number(7)))
  play.frame()
  assert.deepEqual(play.log(), ['Connect Connected', 'Data 2 7 of 4 Connected'])
  assert.equal(play.state(), 'Connected WebSocket 1192 65536 1192')
  assert.equal(play.game.say(2, -2, 1), 13)
  assert.deepEqual(sent(play.frame()), [[0, frame(MESSAGE, 2, number(-2, 1))]])

  // WebTransport: each reliable channel has a stream, in pieces of any size, and the others use datagrams.
  play.connect('https://play.example.com/match', { kinds: 'rur', hash: hash.toUpperCase().replace(/..(?!$)/g, '$&:') })
  calls = play.frame()
  assert.deepEqual(calls.filter(c => c.call === 'close').map(c => c.id), [id], 'Dispose closes the old connection')
  id = calls.find(c => c.call === 'open').id
  assert.deepEqual(calls.find(c => c.call === 'open'), { call: 'open', id, kind: WEBTRANSPORT, hash, url: 'https://play.example.com/match' })
  play.open(id, 1100)
  calls = play.frame()
  assert.deepEqual(calls.map(c => [c.call, c.stream]), [['stream', 1], ['send', 1]])
  for (const byte of frame(WELCOME, 0, welcome('rur'))) play.give(id, 1, Uint8Array.of(byte))
  play.give(id, 0, frame(MESSAGE, 1, number(1)))
  calls = play.frame()
  assert.deepEqual(calls.map(c => [c.call, c.stream]), [['stream', 3], ['send', 3]])
  assert.deepEqual(sent(calls)[0][1], frame(BIND, 2))
  // The server ends the stream of the handshake, and its first message comes with the BOUND.
  play.give(id, 1, new Uint8Array(0))
  play.give(id, 3, Uint8Array.of(...frame(BOUND, 2), ...frame(MESSAGE, 2, number(8)).slice(0, 9)))
  calls = play.frame()
  assert.deepEqual(calls.map(c => [c.call, c.stream]), [['stream', 5], ['send', 5]])
  play.give(id, 5, frame(BOUND, 4))
  play.give(id, 3, frame(MESSAGE, 2, number(8)).slice(9), Uint8Array.of(...frame(MESSAGE, 2, number(9)), ...frame(MESSAGE, 2, number(10))))
  play.frame()
  assert.deepEqual(play.log(), ['Connect Connected', 'Data 2 8 of 4 Connected', 'Data 2 9 of 4 Connected', 'Data 2 10 of 4 Connected'])
  assert.equal(play.state(), 'Connected WebTransport 1092 65536 1092 65536')
  play.game.say(1, 1, 0); play.game.say(2, 2, 0); play.game.say(3, 3, 0); play.game.say(4, 4, 0)
  assert.deepEqual(sent(play.frame()), [[0, frame(MESSAGE, 1, number(1))], [0, frame(MESSAGE, 3, number(3))], [3, frame(MESSAGE, 2, number(2))], [5, frame(MESSAGE, 4, number(4))]])
  // A broken datagram is a lost one: short, another version, another kind, no channel, a reliable channel, a bad length.
  const good = frame(MESSAGE, 1, number(5))
  for (const bad of [[], [1], good.slice(0, 7), Uint8Array.of(2, ...good.slice(1)), frame(WELCOME, 0), frame(9, 1), frame(MESSAGE, 0), frame(MESSAGE, 2), frame(MESSAGE, 9), good.slice(0, -1), [...good, 0]]) play.give(id, 0, Uint8Array.from(bad))
  play.give(id, 0, good)
  play.frame()
  assert.deepEqual(play.log(), ['Data 1 5 of 4 Connected'])
  play.give(id, 3, new Uint8Array(0))
  assert.deepEqual(play.frame().map(c => c.call), ['close'])
  assert.deepEqual(play.log(), ['Disconnect 3 Disconnected'])

  // The fallback: an end before the connection is open, and no answer for 3 seconds. Late records of the first try do nothing.
  for (const silent of [false, true]) {
    play.connect('https://play.example.com/match')
    const start = play.time, first = play.frame().find(c => c.call === 'open').id
    if (!silent) play.closed(first, 0, 'no UDP')
    calls = play.frame({ ms: silent ? 2900 : 16 })
    if (silent) { assert.deepEqual(calls, []); calls = play.frame({ ms: 100 }) }
    assert.deepEqual(calls.map(c => c.call), silent ? ['close', 'open'] : ['open'])
    const next = calls.at(-1)
    assert.deepEqual([next.kind, next.url, next.id > first], [WEBSOCKET, 'wss://play.example.com/match', true])
    play.open(first, 1200); play.closed(first, 0, 'late'); play.give(first, 1, frame(WELCOME, 0, welcome('ru')))
    assert.deepEqual(play.frame(), [])
    play.open(next.id)
    assert.equal(sent(play.frame()).length, 1)
    assert.match(play.state(), /^Connecting WebSocket/)
    assert.deepEqual(play.log(), [])
    // No WELCOME: the whole connect has 10 seconds.
    play.frame({ ms: start + 9990 - play.time })
    assert.deepEqual(play.log(), [])
    assert.deepEqual(play.frame({ ms: 10 }).map(c => c.call), ['close'])
    assert.deepEqual(play.log(), ['Disconnect 1 Disconnected'])
  }
  // A WebSocket takes no certificate hash, so on this computer it has no encryption then.
  for (const [url, mine, want] of [['https://127.0.0.1:5/a', hash, 'ws://127.0.0.1:5/a'], ['https://localhost/', hash, 'ws://localhost/'], ['https://127.0.0.1:5/a', '', 'wss://127.0.0.1:5/a'], ['https://127.0.0.1.example.com/', hash, 'wss://127.0.0.1.example.com/'], ['https://localhosts/', hash, 'wss://localhosts/']]) {
    play.connect(url, { hash: mine })
    play.closed(play.frame().find(c => c.call === 'open').id, 0, 'no UDP')
    assert.equal(play.frame()[0].url, want)
  }
  play.connect('https://play.example.com/match')
  play.frame(); play.frame({ ms: 3000 }); play.frame({ ms: 7000 })
  assert.deepEqual(play.log(), ['Disconnect 2 Disconnected'], 'no server at all')

  // Each answer that does not fit ends the connection with one reason, and the next connection works.
  const ends = (name, url, reason, act) => {
    play.connect(url)
    const id = play.frame().find(c => c.call === 'open').id, udp = url.startsWith('https')
    play.open(id, 1200)
    play.frame()
    act(id, udp ? 1 : 0)
    const closes = [...play.frame(), ...play.frame(), ...play.frame()].filter(c => c.call !== 'send' && c.call !== 'stream')
    assert.deepEqual(play.log(), [`Disconnect ${reason} Disconnected`], name)
    if (reason === 7) assert.deepEqual(closes.map(c => [c.call, c.id]), [['close', id]], name)
    assert.ok(!closes.some(c => c.call === 'open'), name + ': no fallback')
    assert.match(play.state(), /^Disconnected None -3/)
  }
  const pair = channels('ru'), long = utf8(' '.repeat(5000))
  const answers = {
    'another protocol': { applicationProtocol: 'other/1' }, 'a key too much': { more: 1 }, 'a key too few': { sessionId: undefined }, 'a bad session': { sessionId: 'x'.repeat(32) }, 'a short session': { sessionId: 'ab' },
    'a channel too few': { channels: pair.slice(1) }, 'one channel two times': { channels: [pair[0], pair[1], pair[1]] }, 'another delivery': { channels: [pair[0], { id: 2, delivery: 'unreliable' }, pair[2]] }, 'channel 0': { channels: [{ id: 0, delivery: 'unreliable' }, pair[1], pair[2]] },
    'a large channel': { channels: [{ id: 65536 * 65536, delivery: 'unreliable' }, pair[1], pair[2]] }, 'a channel with more': { channels: [{ ...pair[0], x: 1 }, pair[1], pair[2]] }, 'channels as text': { channels: 'all' },
    'no message bytes': { maxReliableMessageBytes: 0 }, 'negative bytes': { maxReliableMessageBytes: -1 }, 'half a byte': { maxReliableMessageBytes: 1.5 }, 'messages over the queue': { maxReliableMessageBytes: 9, maxQueuedReliableBytes: 8 }, 'no datagrams': { maxQueuedDatagrams: 0 }
  }
  for (const url of ['http://localhost:5/', 'https://play.example.com/']) {
    for (const [name, change] of Object.entries(answers)) ends(name, url, 7, (id, s) => play.give(id, s, frame(WELCOME, 0, welcome('ru', change))))
    for (const [name, bytes] of Object.entries({
      'no JSON': frame(WELCOME, 0, utf8('{')), 'an empty WELCOME': frame(WELCOME, 0), 'a list': frame(WELCOME, 0, utf8('[]')), 'bytes that are no text': frame(WELCOME, 0, [0x22, 0xff, 0x22]), 'deep JSON': frame(WELCOME, 0, utf8('['.repeat(4000))),
      'a long WELCOME': frame(WELCOME, 0, [...welcome('ru'), ...long]), 'DATA first': frame(MESSAGE, 1, number(1)), 'BOUND first': frame(BOUND, 2), 'WELCOME on a channel': frame(WELCOME, 1, welcome('ru')), 'another version': Uint8Array.of(2, ...frame(WELCOME, 0, welcome('ru')).slice(1))
    })) ends(name, url, 7, (id, s) => play.give(id, s, bytes))
    for (const [name, bytes] of Object.entries({ 'BOUND of another channel': frame(BOUND, 3), 'BOUND with bytes': frame(BOUND, 2, [1]), 'WELCOME again': frame(WELCOME, 2, welcome('ru')) })) {
      ends(name, url, 7, (id, s) => { play.give(id, s, frame(WELCOME, 0, welcome('ru'))); play.frame(); play.give(id, s && 3, bytes) })
    }
    ends('a server that refuses', url, 6, id => play.closed(id, 4001, 'bad credential'))
    ends('a server that refuses after WELCOME', url, 6, (id, s) => { play.give(id, s, frame(WELCOME, 0, welcome('ru'))); play.frame(); play.closed(id, 0, '') })
    joined(play, { url })
  }
  ends('the end of the handshake', 'https://play.example.com/', 6, id => play.give(id, 1, new Uint8Array(0)))

  // A broken frame in the game. A stream and a WebSocket lose no bytes, so it is an error of the server.
  const whole = frame(MESSAGE, 2, number(1))
  const broken = {
    'another version': Uint8Array.of(0, ...whole.slice(1)), 'an unknown kind': frame(7, 2), 'WELCOME again': frame(WELCOME, 0, welcome('ru')), 'channel 0': frame(MESSAGE, 0), 'an unknown channel': frame(MESSAGE, 4, number(1)),
    'a long message': frame(MESSAGE, 2, new Uint8Array(65537)), 'a huge length': Uint8Array.of(...whole.slice(0, 4), 255, 255, 255, 255)
  }
  for (const [url, stream, more] of [['http://localhost:5/', 0, { 'too short': whole.slice(0, 5), 'no bytes': new Uint8Array(0), 'a byte too few': whole.slice(0, -1), 'a byte too much': Uint8Array.of(...whole, 0) }], ['https://play.example.com/', 3, { 'another channel': frame(MESSAGE, 1, number(1)) }]]) {
    for (const [name, bytes] of Object.entries({ ...broken, ...more })) {
      id = joined(play, { url })
      play.give(id, stream, frame(MESSAGE, 2, number(3)), bytes, whole)
      assert.deepEqual(play.frame().map(c => [c.call, c.id]), [['close', id]], name)
      assert.deepEqual(play.log(), ['Data 2 3 of 4 Disconnected', 'Disconnect 7 Disconnected'], name)
    }
  }

  // The limits of the server hold.
  id = joined(play, { change: { maxReliableMessageBytes: 100, maxQueuedReliableBytes: 300 } })
  assert.equal(play.state(), 'Connected WebSocket 1192 100 1192')
  assert.deepEqual([play.game.say(2, 1, 97), play.game.say(2, 1, 88), play.game.say(2, 1, 88), play.game.say(2, 1, 88), play.game.say(2, 1, 88)], [-4, 100, 100, 100, -5])

  // A slow line: the newest unreliable message of each channel stays, and no reliable one is lost. When the line clears,
  // one reliable message goes before the unreliable ones.
  id = joined(play)
  play.waiting(id, 70000)
  play.frame()
  for (let i = 0; i < 20; i++) { for (const c of [1, 2, 3]) assert.ok(play.game.say(c, i, 0) > 0); assert.deepEqual(play.frame(), [], 'the line is full') }
  play.waiting(id, 0)
  const got = sent(play.frame()).map(([, b]) => [b[3], b[8]])
  assert.deepEqual(got, [[2, 0], [1, 19], [3, 19], ...Array.from({ length: 19 }, (_, i) => [2, i + 1])])
  // Reliable messages wait up to 1 MiB. The line takes 64 KiB and one message in each frame.
  let queued = 0
  while (play.game.say(2, queued, 60000) > 0) queued++
  assert.deepEqual([queued, play.game.say(2, 0, 60000)], [Math.floor(1048576 / 60012), -5])
  assert.equal(sent(play.frame()).length, 2)
  const order = [0, 1]
  for (let i = 0; i < 20; i++) order.push(...sent(play.frame()).map(([, b]) => b[8]))
  assert.deepEqual(order, Array.from({ length: queued }, (_, i) => i))

  // A burst of 55 full unreliable messages in each frame does not hold the reliable ones: one reliable message goes first.
  id = joined(play)
  const values = [0, 1, 2, 3]
  for (const n of values) assert.ok(play.game.say(2, n, 0) > 0, 'the reliable messages queue')
  const went = []
  let frames = 0
  while (went.length < values.length && frames < 8) {
    play.waiting(id, 0)
    for (let i = 0; i < 55; i++) assert.ok(play.game.say(3, i, 1188) > 0, '55 unreliable messages of full size queue')
    for (const [, b] of sent(play.frame())) if (b[3] === 2) went.push(new DataView(b.buffer, b.byteOffset + 8, 4).getInt32(0, true))
    frames += 1
  }
  assert.deepEqual(went, values, 'the reliable messages arrive, in order')
  assert.ok(frames <= values.length + 1, `the reliable messages took ${frames} frames for ${values.length} messages`)

  // A message kept from a blocked frame goes out only when no newer message of its channel waited with it.
  id = joined(play)
  play.waiting(id, 70000)
  assert.ok(play.game.say(2, 7, 0) > 0)
  assert.ok(play.game.say(1, 0, 0) > 0)
  assert.deepEqual(play.frame(), [], 'the line is full')
  assert.ok(play.game.say(2, 8, 0) > 0)
  assert.ok(play.game.say(1, 1, 0) > 0)
  play.waiting(id, 0)
  assert.deepEqual(sent(play.frame()).map(([, b]) => [b[3], b[8]]), [[2, 7], [1, 1], [2, 8]], 'the newer message replaces the kept one, and the reliable ones stay in order')

  // A close on a blocked line sends only the close, and the next connection starts with no kept messages.
  id = joined(play)
  play.waiting(id, 70000)
  assert.ok(play.game.say(1, 0, 0) > 0)
  assert.ok(play.game.say(2, 0, 0) > 0)
  assert.deepEqual(play.frame(), [], 'the line is full')
  play.game.leave()
  assert.deepEqual(play.frame().map(c => c.call), ['close'], 'a close on a blocked line sends only the close')
  id = joined(play)
  assert.ok(play.game.say(1, 1, 0) > 0)
  assert.deepEqual(sent(play.frame()).map(([, b]) => [b[3], b[8]]), [[1, 1]], 'the next connection has no kept message')

  // The queue of 256 datagrams drops the oldest, also when a kept message is at its start, and the rest all go out.
  id = joined(play)
  play.waiting(id, 70000)
  assert.ok(play.game.say(1, 7, 0) > 0)
  assert.deepEqual(play.frame(), [], 'the line is full')
  play.waiting(id, 0)
  for (let i = 0; i < 300; i++) assert.ok(play.game.say(1, i, 0) > 0, 'datagrams queue')
  const dumped = sent(play.frame()).map(([, b]) => new DataView(b.buffer, b.byteOffset + 8, 4).getInt32(0, true))
  assert.deepEqual([dumped.length, dumped[0], dumped.at(-1)], [256, 44, 299], 'the newest 256 datagrams go out')

  // One 64 KiB reliable message in each frame takes the whole budget, and the newest unreliable message of each channel
  // still goes out: the reliable ones stay in order, and both unreliable channels advance in each frame.
  id = joined(play)
  const big = [], loose = []
  for (let i = 0; i < 8; i++) {
    assert.ok(play.game.say(2, i, 65532) > 0, 'the 64 KiB reliable message queues')
    assert.ok(play.game.say(1, i, 0) > 0, 'the channel 1 message queues')
    assert.ok(play.game.say(3, i, 0) > 0, 'the channel 3 message queues')
    play.waiting(id, 0)
    for (const [, b] of sent(play.frame())) {
      const value = new DataView(b.buffer, b.byteOffset + 8, 4).getInt32(0, true)
      if (b[3] === 2) big.push(value)
      else loose.push([b[3], value])
    }
  }
  assert.deepEqual(big, [0, 1, 2, 3, 4, 5, 6, 7], 'the reliable messages stay in order')
  assert.deepEqual(loose, Array.from({ length: 8 }, (_, i) => [[1, i], [3, i]]).flat(), 'both unreliable channels advance in each frame')

  // One message above the 64 KiB budget takes the newest unreliable message of each channel with it; nothing waits.
  id = joined(play)
  assert.ok(play.game.say(2, 42, 65532) > 0)
  assert.ok(play.game.say(1, 7, 0) > 0)
  assert.ok(play.game.say(3, 8, 0) > 0)
  assert.deepEqual(sent(play.frame()).map(([, b]) => [b[3], b[8]]), [[2, 42], [1, 7], [3, 8]], 'the newest unreliable message of each channel goes out')
  assert.deepEqual(sent(play.frame()), [], 'nothing is left for the next frame')

  // A game that does not read: the newest 256 datagrams stay, and too much other data ends the connection.
  id = joined(play, { url: 'https://play.example.com/' })
  for (let i = 0; i < 300; i++) { play.give(id, 0, frame(MESSAGE, 1, number(i))); if (i % 10 === 9) play.frame({ update: 0 }) }
  play.frame()
  assert.deepEqual(play.log().map(l => Number(l.split(' ')[2])), Array.from({ length: 256 }, (_, i) => i + 44))
  for (let i = 0; i < 40; i++) { play.give(id, 3, frame(MESSAGE, 2, new Uint8Array(60000))); play.frame({ update: 0 }) }
  play.frame()
  assert.ok(play.log().at(-1) === 'Disconnect 7 Disconnected')

  // Many small messages for one connection, read with PopEventForConnection. Four times the messages take about four times
  // the time, also when the first event is of the other connection and waits.
  id = joined(play)
  const url = utf8('http://localhost:6/'), at = Number(play.game.blood_alloc(url.length, 16)) >>> 0
  new Uint8Array(play.game.memory.buffer).set(url, at)
  play.game.mate(BigInt(at), BigInt(url.length))
  const other = play.frame()[0].id
  play.open(other); play.frame()
  play.give(other, 0, frame(WELCOME, 0, welcome('ru'))); play.frame()
  play.give(other, 0, frame(BOUND, 2)); play.frame()
  assert.deepEqual(play.log(), ['Connect Connected'])
  for (const first of [false, true]) {
    const time = count => {
      // The events of the two connections mix, and the second connection gets most of them.
      let mine = 0
      if (first) play.give(id, 0, frame(MESSAGE, 2, number(mine++)))
      for (let i = 0; i < count; i++) { play.give(other, 0, frame(MESSAGE, 2, number(i))); if (i % 1000 === 999) play.give(id, 0, frame(MESSAGE, 2, number(mine++))) }
      play.frame({ update: 2 })
      const start = performance.now()
      assert.equal(play.game.drain(1), count)
      const end = performance.now()
      assert.deepEqual([play.game.drain(0), play.game.drain(1), play.game.drain(0)], [mine, 0, 0])
      return end - start
    }
    time(1000)
    const small = Math.min(...[0, 0, 0].map(() => time(10000))), large = Math.min(...[0, 0, 0].map(() => time(40000)))
    console.log(`PopEventForConnection: 10,000 messages ${small.toFixed(1)} ms, 40,000 messages ${large.toFixed(1)} ms`)
    assert.ok(large < small * 8, 'the time grows with the square of the messages')
  }

  // The game leaves: its last message goes out, and then the close.
  id = joined(play)
  play.game.say(2, 77, 0)
  play.game.leave()
  calls = play.frame()
  assert.deepEqual(calls.map(c => c.call), ['send', 'close'])
  play.give(id, 0, whole)
  play.frame()
  assert.deepEqual(play.log(), [])

  // Addresses that a game cannot use.
  for (const url of ['', 'localhost', 'ws://localhost/', 'ftp://a/', 'http://example.com/', 'http://localhost.example.com/', 'http://127.0.0.1@example.com/', 'https://', 'https:///x', 'https://me:secret@example.com/', 'https://example.com/#top', 'https://exa mple.com/', 'https://example.com\\x', 'https://a/' + 'x'.repeat(3000)]) {
    assert.equal(play.connect(url), 0, url)
    assert.ok(!play.frame().some(c => c.call === 'open'), url)
  }
  assert.equal(play.connect('https://example.com', { token: 'x'.repeat(5000) }), 0, 'a credential that is too long')
  for (const url of ['https://example.com', 'https://[::1]:5/', 'https://example.com:5?a=b@c', 'http://127.0.0.1:5', 'http://localhost']) assert.equal(play.connect(url), 1, url)
  console.log('wire v1 on bytes: handshake, fallback, broken frames, slow line and limits')
}

if (runs('speed')) {
  const play = new Play(), count = 1e7
  // A game without a network: the player calls networkFrame in each frame.
  for (let i = 0; i < 1e6; i++) play.game.idle()
  const start = performance.now()
  for (let i = 0; i < count; i++) play.game.idle()
  const idle = (performance.now() - start) / count
  console.log(`load ${loadavg()[0].toFixed(1)}. Without a network, a frame takes ${(idle * 1e6).toFixed(1)} ns more`)
  assert.ok(idle < 0.001, 'less than 1 microsecond of the 16.7 ms of a frame')
  for (const url of ['http://localhost:5/', 'https://play.example.com/']) {
    const id = joined(play, { url }), udp = url.startsWith('https')
    // One reliable and one unreliable message in and out, in each frame.
    const run = frames => {
      for (let i = 0; i < frames; i++) {
        play.give(id, udp ? 3 : 0, frame(MESSAGE, 2, number(i, 100)))
        play.give(id, 0, frame(MESSAGE, 1, number(i, 100)))
        assert.ok(play.game.say(1, i, 100) > 0 && play.game.say(2, i, 100) > 0)
        assert.equal(play.frame().length, 2)
        assert.equal(play.log().length, 2)
      }
      return play.game.memory.buffer.byteLength
    }
    const before = run(200), steady = run(1000), from = performance.now(), long = run(20000)
    console.log(`${udp ? 'WebTransport' : 'WebSocket'}: memory ${before} bytes, after 1,000 frames ${steady}, after 20,000 more ${long}. ${((performance.now() - from) / 20).toFixed(1)} microseconds for a frame, with this test`)
    assert.deepEqual([steady, long], [before, before], 'the memory grows')
  }
}

// ---------- Real connections ----------

// Starts a program and waits for a line of it. Gives the groups of the line.
function start(program, args, sign, env = {}) {
  const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } })
  children.push(child)
  child.log = ''
  return new Promise((done, fail) => {
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { child.log += data; const found = sign.exec(child.log); if (found) done({ child, found }) })
    child.once('error', fail)
    child.once('exit', code => fail(Error(`${program} ended with ${code}: ${child.log.slice(-500)}`)))
  })
}
// Plays the cases in a game of this system. Gives the result of each one.
const text = value => JSON.stringify(value)
function build(system, cases) {
  const app = join(dir, 'online')
  cpSync('test/network/online', app, { recursive: true })
  execFileSync(join(process.cwd(), 'tools/cli/engine'), ['init'], { cwd: app, stdio: 'inherit' })
  writeFileSync(join(app, 'cases.blood'), `namespace game\npub fn cases() -> Vec<Case> { [\n${cases.map(c => `    Case { ${Object.entries(c).map(([k, v]) => `${k}: ${text(v)}`).join(', ')} }`).join(',\n')}\n] }\n`)
  if (system === 'browser') execFileSync(join(process.cwd(), 'tools/web/build'), [app], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] })
  else execFileSync('tools/native/build', [app, join(dir, 'linux')], { stdio: ['ignore', 'ignore', 'inherit'] })
}
// `ready` runs between the build and the game.
async function play(system, cases, ready) {
  build(system, cases)
  await ready?.()
  console.log(system, 'load', loadavg().map(n => n.toFixed(1)).join(' '))
  const lines = []
  let over
  const done = new Promise(finish => { over = finish })
  const line = l => { lines.push(l); if (l.includes('CASES DONE')) over() }
  const limit = new Promise((_, fail) => setTimeout(fail, 240000, Error('the cases take too long')).unref())
  const told = () => lines.slice(-20).join('\n')
  try {
    if (system === 'browser') {
      const { browser, gpuArgs } = await import('./reference/browser.mjs')
      // For the case without a certificate hash. The other cases check the hash of their certificate.
      gpuArgs.push('--ignore-certificate-errors')
      await browser(join(dir, 'dist'), () => Promise.race([done, limit]), page => page.on('console', m => m.text().split('\n').forEach(line)))
    } else {
      const host = spawn('xvfb-run', ['-a', join(dir, 'linux/threeblood-host')], { stdio: ['ignore', 'pipe', 'pipe'] })
      children.push(host)
      let rest = ''
      for (const stream of [host.stdout, host.stderr]) stream.on('data', data => { const all = (rest + data).split('\n'); rest = all.pop(); all.forEach(line) })
      // The game ends itself after the last case.
      const [code] = await Promise.race([once(host, 'exit'), limit])
      assert.equal(code, 0, 'the end of the player')
    }
  } catch (error) { throw Error(`${error.message}\n${told()}`, { cause: error }) }
  const results = lines.filter(l => l.includes('CASE {')).map(l => JSON.parse(l.slice(l.indexOf('{'), l.lastIndexOf('}') + 1)))
  assert.deepEqual(results.map(r => r.name), cases.map(c => c.name), told())
  assert.ok(!lines.some(l => /panic|trap|unreachable/i.test(l)), told())
  for (const l of lines) if (l.includes('the connection ended')) console.log(system, l.trim())
  return results
}

for (const system of ['browser', 'linux'].filter(runs)) {
  execFileSync('cargo', ['build', '--release', '--quiet', '--manifest-path', 'test/network/server/Cargo.toml'], { stdio: 'inherit' })
  const serve = async (...args) => {
    const { child, found: [, port, hash] } = await start('test/network/server/target/release/network-test-server', args, /ready (\d+) (\w+)/)
    return { child, hash, udp: `https://127.0.0.1:${port}`, tcp: `http://127.0.0.1:${port}` }
  }
  const server = await serve(), blocked = await serve('no-udp'), [first, second] = [await serve(), await serve()]
  // A port where nobody listens.
  const empty = createServer().listen(0, '127.0.0.1')
  await once(empty, 'listening')
  const nobody = `127.0.0.1:${empty.address().port}`
  empty.close()
  const { hash } = server, ends = {}
  const both = (name, reason, path, more = {}) => {
    for (const [way, url, secret] of [['WebTransport', server.udp, hash], ['WebSocket', server.tcp, '']]) { ends[`${name} ${way}`] = reason; list.push({ name: `${name} ${way}`, job: 'talk', url: url + path, hash: secret, ...more }) }
  }
  const list = [
    { name: 'udp', job: 'echo', url: server.udp + '/echo', hash },
    { name: 'socket', job: 'echo', url: server.tcp + '/echo' },
    { name: 'blocked', job: 'echo', url: blocked.udp + '/echo', hash: blocked.hash },
    ...system === 'browser' ? [{ name: 'blocked tls', job: 'echo', url: blocked.udp + '/echo' }] : [],
    { name: 'slow', job: 'slow', url: server.tcp + '/stall', fps: slowFps },
    { name: 'slow udp', job: 'slow', url: server.udp + '/stall', hash, fps: slowFps }
  ]
  const leaves = []
  for (const [way, url, secret] of [['WebTransport', server.udp, hash], ['WebSocket', server.tcp, '']]) for (const job of ['leave', 'leave large']) { leaves.push([way, job]); list.push({ name: `${job} ${way}`, job, url: `${url}/${job.replace(' ', '-')}`, hash: secret }) }
  both('credential', 6, '/echo', { token: 'you' })
  both('protocol', 6, '/echo', { protocol: 'other/1' })
  both('broken', 7, '/broken')
  both('closed', 3, '/bye')
  list.push({ name: 'killed WebSocket', job: 'talk', url: first.tcp + '/exit' }, { name: 'killed WebTransport', job: 'talk', url: second.udp + '/exit', hash: second.hash }, { name: 'nobody', job: 'talk', url: `https://${nobody}/`, hash }, { name: 'nobody WebSocket', job: 'talk', url: `http://${nobody}/` })
  Object.assign(ends, { 'killed WebSocket': 3, 'killed WebTransport': 3, nobody: 2, 'nobody WebSocket': 2 })
  const results = await play(system, list), one = Object.fromEntries(results.map(r => [r.name, r]))
  for (const r of results) console.log(system, JSON.stringify(r))
  for (const [name, way] of [['udp', 'WebTransport'], ['socket', 'WebSocket'], ['blocked', 'WebSocket'], ['blocked tls', 'WebSocket']]) {
    if (!one[name]) continue
    const { ends, sent, got, wrong, looseGot } = one[name]
    assert.deepEqual([one[name].way, sent, got, wrong, ends], [way, 600, 600, 0, 0], name)
    assert.ok(looseGot > 20, name)
  }
  assert.ok(one.blocked.ready < 5000, 'the fallback took ' + one.blocked.ready + ' ms')
  // The server got the newest unreliable message and not all old ones, and each reliable one.
  for (const [name, way] of [['slow', 'WebSocket'], ['slow udp', 'WebTransport']]) {
    const { sent, got, wrong, ends, loose, looseLast } = one[name]
    assert.deepEqual([one[name].way, got, wrong, ends, looseLast], [way, sent, 0, 0, loose - 1], name)
    assert.ok(sent > 30, name)
  }
  assert.ok(one.slow.looseGot < one.slow.loose, 'the slow line sent each old message')
  for (const [name, reason] of Object.entries(ends)) assert.deepEqual([one[name].ends, one[name].reason], [1, reason], name)
  for (const [way, job] of leaves) console.log(system, 'Disconnect after', job === 'leave' ? 'one small message' : '4 messages of 51,200 bytes', 'on', way + ': the server got (messages, bytes)', new RegExp(`gone ${way} /${job.replace(' ', '-')} (.*)`).exec(server.child.log)?.[1])
  const faults = server.child.log.split('\n').filter(l => l.startsWith('fault') && !/a bad credential|another protocol/.test(l))
  assert.deepEqual(faults, [], 'the server found a wrong frame')
  for (const { child } of [server, blocked, first, second]) child.kill()
  console.log(`${system}: both transports, the fallback, the slow line and ${Object.keys(ends).length} ends`)
}

if (runs('match')) {
  assert.ok(process.env.MATCH_SERVER, 'MATCH_SERVER is the path of the match server')
  // A browser takes a certificate by its hash when it is an ECDSA one of at most 14 days.
  const [cert, key] = [join(dir, 'cert.pem'), join(dir, 'key.pem')]
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert], { stdio: 'ignore' })
  // The server takes a page only from an address that it knows.
  process.env.WEB_PORT = String(20000 + Math.floor(Math.random() * 20000))
  const hash = createHash('sha256').update(new X509Certificate(readFileSync(cert)).raw).digest('hex')
  for (const system of (process.env.MATCH_ON ?? 'browser linux').split(' ')) {
    const list = [], servers = []
    for (const [name, secure] of [['WebTransport', true], ['WebSocket', false]]) {
      const port = 40000 + Math.floor(Math.random() * 20000)
      // It ends itself when nobody comes for a minute, so it starts after the build.
      servers.push(() => start(process.env.MATCH_SERVER, ['--dev-seats', '2'], /listening/, { MATCH_PORT: String(port), MATCH_ALLOWED_ORIGINS: 'http://127.0.0.1:' + process.env.WEB_PORT, ...secure && { MATCH_TLS_CERT: cert, MATCH_TLS_KEY: key } }))
      list.push({ name, job: 'join', url: `${secure ? 'https' : 'http'}://127.0.0.1:${port}`, hash: secure ? hash : '', protocol: 'threenative-backend/1', token: 'dev-0', channels: process.env.MATCH_CHANNELS ?? 'ur' })
    }
    const results = await play(system, list, () => Promise.all(servers.map(begin => begin())))
    for (const r of results) console.log(system, JSON.stringify(r))
    for (const r of results) {
      assert.deepEqual([r.way, r.ends], [r.name, 0])
      assert.ok(r.got > 0 && r.bytes > 0, 'no message of the match')
    }
    for (const child of children.splice(0)) child.kill()
    console.log(system + ': the game joins the match server over both transports')
  }
}
