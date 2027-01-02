// PRD-045: frame times and the limit of the frame, in Chrome and in the Linux player.
// The app is test/frameTiming/app. test/frameTiming/unity/FrameTiming.cs is the Unity twin of its ac2 phase; the
// numbers it recorded with tools/oracle/run are test/golden/frameTiming/values.json.
// AC-1: a slow script gives CPU, a heavy shader GPU, an empty scene with a goal of 60 TargetFrameRate.
// AC-2: the ac2 lines agree with Unity: number of results, order, numFrames limit, result before the first capture.
// AC-3: a script that waits 20 ms measures 20 to 23 ms (a page has no clock for the script: the test waits 20 ms
//       inside the engine frame call of the cpu phase); twice the layers of the shader grows gpuFrameTime 1.6 to 2.4 times.
// AC-4: without CaptureFrameTimings a frame makes the same graphics commands (no timer, no timestamp write). The speed
//       gate `tools/speed-gate blood stress` is a separate command.
// AC-5: in a page without timestamp-query the game runs, gpuFrameTime is 0 and the limit is not GPU.
// The vsync run: the app sets vSyncCount 2 in a page, which has no refresh rate. At 60 Hz the goal is 30 frames a
// second, so the script of 21 ms is not the limit. With frames every 1/120 s the display is faster than 60 Hz: the goal
// is then 60 frames a second and the same script is the limit.
// The late run: the reads of the timer results stay open for 40 frames. A timer measures no new frame until its own
// result is there, so at most its 8 timers write timestamps.
// Parts: browser is the vsync and the late run. They need no graphics card, and tools/ci runs them. card is the rest
// (AC-1 to AC-5 in Chrome and the Linux player): it times heavy shaders, so it runs on a PC with a card.
//   node test/frameTiming.mjs [browser|card|vsync|late]
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { browser } from './reference/browser.mjs'
import { hook, ready } from './reference/gpu.mjs'

// The invisible display of this PC, or Xvfb where it is missing.
const hidden = (process.env.PATH ?? '').split(':').some(dir => existsSync(join(dir, 'hidden-display')))
const golden = JSON.parse(readFileSync('test/golden/frameTiming/values.json'))
// One state slot, the number of this PRD (docs/releases/v1.0.0.md, lane rule 10): the next number is the slot of the next PRD.
const source = readFileSync('src/render/frameTiming.blood', 'utf8')
assert.match(source, /const FRAME_TIMING_SLOT: u64 = 45\n/)
assert.deepEqual(source.match(/setStateRoot\(\w+/g), ['setStateRoot(FRAME_TIMING_SLOT'], 'frame timing takes one state slot')
const app = resolve('test/frameTiming/app')
const dir = mkdtempSync(join(tmpdir(), 'frame-timing-'))
// The four timestamps of one frame are in order, and the frame ends when its work ends: the wait for the next frame of
// the display is not in it.
function stamps(logs, where) {
  const line = logs.find(l => l.startsWith('stamps ')) ?? ''
  const [st0, st1, st2, st3, cpu] = line.split(/\s+/).slice(1).map(Number)
  assert.ok(st0 > 0 && st0 <= st1 && st1 <= st2 && st2 <= st3 && st3 > st0, `${where}: the timestamps of a frame are in order: ${line}`)
  assert.ok(Math.abs((st3 - st0) / 1000 - cpu) <= 0.002, `${where}: the frame ends ${(st3 - st0) / 1000} ms after its start, its work takes ${cpu} ms`)
}
const check = (logs, where) => {
  const by = (word) => logs.filter(l => l.startsWith(word))
  for (const line of logs) if (/^(start|phase|ring|idle|tune|once|gpu layers) /.test(line) || line === 'done') console.log(where + ':', line)
  a2(logs, where)
  const [once] = by('once ')
  assert.match(once ?? '', /^once [\d.]+ [\d.]+ true$/, where + ': one CaptureFrameTimings gives the next frame')
  assert.ok(Number(once.split(' ')[1]) > 0 && Number(once.split(' ')[2]) > 0, `${where}: the frame of one call has both times: ${once}`)
  const start = by('start ')
  assert.equal(start.length, 1, where + ': one start line')
  assert.match(start[0], / gpu \d+ cpu 1000000 vsync [\d.]+$/, where + ': the frequencies and the refresh rate')
  stamps(logs, where)
  const phases = {}, rings = {}
  for (const line of by('phase ')) {
    const [, name, limit, ...rest] = line.split(/\s+/)
    const [avgFrame, avgCpu, avgGpu, curFrame, curCpu, curGpu, newestCpu, newestMain, newestGpu] = rest.map(Number)
    phases[name] = { limit, avgFrame, avgCpu, avgGpu, curFrame, curCpu, curGpu, newestCpu, newestMain, newestGpu }
  }
  for (const line of by('ring ')) {
    const [, name, n, meanCpu, meanGpu, meanFrame] = line.split(/\s+/)
    rings[name] = { n: Number(n), meanCpu: Number(meanCpu), meanGpu: Number(meanGpu), meanFrame: Number(meanFrame) }
  }
  for (const name of ['empty', 'cpu', 'gpu', 'gpu2']) {
    const p = phases[name], r = rings[name]
    assert.ok(p && r, `${where}: phase ${name} was not reported`)
    assert.equal(r.n, 32, `${where}: ${name} ring holds 32 frames`)
    assert.ok(Math.abs(p.avgCpu - r.meanCpu) < 0.02, `${where}: ${name} AverageCpuFrameTime ${p.avgCpu} is not the mean of the ring ${r.meanCpu}`)
    assert.ok(Math.abs(p.avgGpu - r.meanGpu) < 0.02, `${where}: ${name} AverageGpuFrameTime ${p.avgGpu} is not the mean of the ring ${r.meanGpu}`)
    assert.ok(Math.abs(p.avgFrame - r.meanFrame) < 0.02, `${where}: ${name} AverageFrameTime ${p.avgFrame} is not the mean of the ring ${r.meanFrame}`)
    assert.ok(Math.abs(p.curCpu - p.newestCpu) < 0.011, `${where}: ${name} CurrentCpuFrameTime ${p.curCpu} is not the newest frame ${p.newestCpu}`)
    assert.ok(Math.abs(p.curGpu - p.newestGpu) < 0.011, `${where}: ${name} CurrentGpuFrameTime ${p.curGpu} is not the newest frame ${p.newestGpu}`)
    assert.ok(Math.abs(p.curFrame - Math.max(p.curCpu, p.curGpu)) < 0.011, `${where}: ${name} CurrentFrameTime ${p.curFrame} is not max(cpu, gpu)`)
  }
  assert.equal(phases.empty.limit, 'TargetFrameRate', `${where}: an empty scene with a goal of 60`)
  assert.ok(phases.empty.avgFrame <= 1000 / 60 * 1.05, `${where}: empty frame ${phases.empty.avgFrame} fits the goal of 60`)
  assert.equal(phases.cpu.limit, 'CPU', `${where}: a slow script`)
  assert.ok(phases.cpu.avgCpu >= 0.88 * phases.cpu.avgFrame, `${where}: cpu ${phases.cpu.avgCpu} is not 88% of ${phases.cpu.avgFrame}`)
  for (const name of ['gpu', 'gpu2']) {
    assert.equal(phases[name].limit, 'GPU', `${where}: a heavy shader (${name})`)
    assert.ok(phases[name].avgGpu >= 0.88 * phases[name].avgFrame, `${where}: ${name} gpu ${phases[name].avgGpu} is not 88% of ${phases[name].avgFrame}`)
  }
  const ratio = phases.gpu2.avgGpu / phases.gpu.avgGpu
  assert.ok(ratio >= 1.6 && ratio <= 2.4, `${where}: twice the layers grew gpuFrameTime ${phases.gpu.avgGpu} to ${phases.gpu2.avgGpu}, ${ratio.toFixed(3)} times`)
  console.log(where, 'empty', phases.empty.avgFrame, 'cpu', phases.cpu.newestCpu, 'gpu', phases.gpu.avgGpu, 'gpu2', phases.gpu2.avgGpu, 'ratio', ratio.toFixed(3))
  return { phases, rings, start: start[0] }
}
// The ac2 lines of the app against the Unity golden values.
function a2(logs, where) {
  const got = {}
  for (const line of logs) {
    const m = /^ac2 (\w+) (.*)$/.exec(line)
    if (!m) continue
    got['ac2' + m[1]] = m[2].split(/\s+/).map(v => v === 'true' ? true : v === 'false' ? false : Number(v))
  }
  for (const [key, want] of Object.entries(golden)) {
    assert.ok(key in got, `${where}: no ac2 line for ${key}`)
    assert.deepEqual(got[key], Array.isArray(want) ? want : [want], `${where}: ${key}`)
  }
  assert.equal(Object.keys(got).length, Object.keys(golden).length, where + ': ac2 lines')
}
function ac1Linux(logs, where, start) {
  assert.equal(logs.filter(l => l === 'done').length, 1, where + ': done')
  assert.match(start, /^start clock true /, where + ': the Linux player has a clock')
  return check(logs, where)
}
function ac1Browser(logs, where, start) {
  assert.equal(logs.filter(l => l === 'done').length, 1, where + ': done')
  assert.match(start, /^start clock false gpu 1000000000 cpu 1000000 /, where + ': a page has no clock and the device has timestamps')
  return check(logs, where)
}

async function vsync() {
  for (const [hz, limit] of [[0, 'TargetFrameRate'], [120, 'CPU']]) {
    await browser(join(dir, 'dist'), async page => {
      const { logs } = await drive(page, { until: 'phase cpu ', hz })
      const cpu = parsePhases(logs).cpu
      const name = `vsync ${hz || 60} Hz`
      stamps(logs, name)
      assert.ok(cpu, name + ': phase cpu')
      assert.ok(cpu.avgCpu > 1000 / 60 * 1.05, `${name}: the script (${cpu.avgCpu} ms) misses 60 frames a second`)
      assert.equal(cpu.limit, limit, `${name}: every 2nd refresh`)
      console.log(name, 'cpu', cpu.avgCpu, cpu.limit)
    }, async page => { await page.setViewportSize({ width: 800, height: 600 }); await setup(page, { timestamps: true }) })
  }
}
async function late() {
  await browser(join(dir, 'dist'), async page => {
    await drive(page, { until: 'phase empty ' })
    const before = await page.evaluate(() => {
      window.__held = new Promise(release => { window.__release = release })
      return window.__timestampPasses
    })
    await drive(page, { frames: 40 })
    const held = await page.evaluate(before => {
      window.__release()
      window.__held = null
      return window.__timestampPasses - before
    }, before)
    assert.ok(held <= 8, `late: ${held} passes wrote timestamps while no result arrived: a timer was used again`)
    const { logs } = await drive(page, { until: 'phase cpu ' })
    const cpu = parsePhases(logs).cpu
    assert.ok(cpu.curGpu > 0, `late: the timers measure again after the results (${cpu.curGpu})`)
    console.log('late', held, 'timestamp writes in 40 frames without results, then gpu', cpu.curGpu)
  }, page => setup(page, { timestamps: true }))
}

const mode = process.argv[2]
if ([undefined, 'browser', 'card', 'vsync', 'late'].includes(mode)) {
  try {
    execFileSync(resolve('tools/web/build'), [app], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
    // The charter allows one host call for each frame.
    const frame = /\n( *)let count\n[^]*?\n\1saved\(\)/.exec(readFileSync(join(dir, 'dist/app.js'), 'utf8'))[0]
    assert.deepEqual(frame.match(/wasm\.\w+\(/g), ['wasm.frame('], 'the page calls the app one time in a frame')
    if (!mode || mode === 'browser' || mode === 'vsync') await vsync()
    if (!mode || mode === 'browser' || mode === 'late') await late()
    if (!mode || mode === 'card') await all()
    if (mode === 'browser') console.log('skip card part: its times of heavy shaders need a graphics card. Run node test/frameTiming.mjs on a PC with one')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
} else {
  assert.fail('usage: node test/frameTiming.mjs [browser|card|vsync|late]')
}

async function all() {
  execFileSync('tools/native/build', [app, join(dir, 'linux')], { stdio: ['ignore', 'pipe', 'pipe'] })

  // The Linux player with the real card: its clock, its own presentation.
  const player = join(dir, 'linux/threeblood-host')
  const linux = spawnSync(hidden ? 'hidden-display' : 'xvfb-run', hidden ? [player] : ['-a', player], { encoding: 'utf8', timeout: 180000 })
  assert.equal(linux.status, 0, linux.stderr)
  const linuxLogs = linux.stderr.split('\n').map(l => l.trim()).filter(Boolean)
  const linuxResult = ac1Linux(linuxLogs, 'Linux', linuxLogs.find(l => l.startsWith('start ')) ?? '')
  const cpuKnown = linuxResult.phases.cpu
  assert.ok(cpuKnown.newestCpu >= 20 && cpuKnown.newestCpu <= 23, `Linux: the script that waits 20 ms measured ${cpuKnown.newestCpu} ms`)
  assert.ok(cpuKnown.avgCpu >= 20 && cpuKnown.avgCpu <= 23, `Linux: the average of the script that waits 20 ms is ${cpuKnown.avgCpu} ms`)

  // Chrome: a page without a clock inside a frame. The test drives the ticks with the time of the page.
  await browser(join(dir, 'dist'), async page => {
    const { logs, snaps, emptyAt } = await drive(page, {})
    const result = ac1Browser(logs, 'Chrome', logs.find(l => l.startsWith('start ')) ?? '')
    const cpu = result.phases.cpu
    assert.ok(cpu.newestCpu >= 20 && cpu.newestCpu <= 23, `Chrome: the slow script measured ${cpu.newestCpu} ms`)
    assert.ok(cpu.avgCpu >= 20 && cpu.avgCpu <= 23, `Chrome: the average of the slow script is ${cpu.avgCpu} ms`)
    const counters = await page.evaluate(() => ({ queries: window.__queries, passes: window.__passes, stamps: window.__timestampPasses, resolves: window.__resolves }))
    assert.ok(counters.queries > 0 && counters.stamps > 0, 'Chrome: the captured run writes timestamps')
    // Frames of the empty phase of the capturing run, for AC-4.
    globalThis.captureFrames = []
    for (let i = emptyAt - 40; i < emptyAt - 10; i++) globalThis.captureFrames.push(statsDelta(snaps[i], snaps[i - 1]))
    console.log('Chrome counters', counters, 'empty phase frame', globalThis.captureFrames[0])
  }, page => setup(page, { timestamps: true }))

  // AC-5: the page without timestamp-query.
  await browser(join(dir, 'dist'), async page => {
    const { logs } = await drive(page, {})
    assert.equal(logs.filter(l => l === 'done').length, 1, 'no timestamps: done')
    assert.match(logs.find(l => l.startsWith('start ')) ?? '', /^start clock false gpu 0 cpu 1000000 /, 'no timestamps: GetGpuTimerFrequency is 0')
    const phases = parsePhases(logs)
    assert.match(logs.find(l => l.startsWith('once ')) ?? '', /^once (?!0\.000 )[\d.]+ 0\.000 true$/, 'no timestamps: one call gives the next frame')
    for (const name of ['empty', 'cpu', 'gpu', 'gpu2']) {
      const p = phases[name]
      assert.ok(p, 'no timestamps: phase ' + name)
      assert.equal(p.avgGpu, 0, `no timestamps: ${name} AverageGpuFrameTime is ${p.avgGpu}`)
      assert.equal(p.curGpu, 0, `no timestamps: ${name} CurrentGpuFrameTime is ${p.curGpu}`)
      assert.equal(p.newestGpu, 0, `no timestamps: ${name} gpuFrameTime is ${p.newestGpu}`)
      assert.notEqual(p.limit, 'GPU', `no timestamps: ${name} limit is ${p.limit}`)
    }
    console.log('no timestamps limits', Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, v.limit])))
  }, page => setup(page, { timestamps: false }))

  // AC-4: frames without CaptureFrameTimings: no timer, no timestamp write, the same commands.
  await browser(join(dir, 'dist'), async page => {
    const { logs, snaps } = await drive(page, { idle: true })
    assert.ok(logs.includes('done'), 'idle: done')
    assert.equal(logs.filter(l => l.startsWith('idle ')).length, 1, 'idle: one idle line')
    assert.match(logs.find(l => l.startsWith('idle ')) ?? '', /^idle gpu 1000000000$/, 'idle: the device has timestamps')
    const c = await page.evaluate(() => ({ queries: window.__queries, passes: window.__passes, stamps: window.__timestampPasses, resolves: window.__resolves }))
    assert.equal(c.queries, 0, 'idle: no query set')
    assert.equal(c.stamps, 0, 'idle: no timestamp write')
    assert.equal(c.resolves, 0, 'idle: no query resolve')
    const deltas = []
    for (let i = 12; i < 22; i++) deltas.push(statsDelta(snaps[i], snaps[i - 1]))
    for (const d of deltas) {
      assert.equal(d.buffers, 0, 'idle: no new buffer in a frame')
      assert.equal(d.pipelines, 0, 'idle: no new pipeline in a frame')
      assert.equal(d.textures, 0, 'idle: no new texture in a frame')
      assert.equal(d.uploadBytes, 0, 'idle: no upload in a frame')
      assert.equal(d.draws, deltas[0].draws, 'idle: the same draws in every frame')
      assert.equal(d.passes, deltas[0].passes, 'idle: the same passes in every frame')
      assert.equal(d.stamps, 0, 'idle: no pass writes timestamps')
    }
    // AC-4: the same graphics commands without CaptureFrameTimings. The capturing run adds timestamp writes only.
    const capture = globalThis.captureFrames
    assert.ok(capture && capture.length === 30, 'the empty phase of the capturing run')
    for (const c of capture) {
      assert.equal(c.draws, deltas[0].draws, 'AC-4: draws with and without CaptureFrameTimings')
      assert.equal(c.passes, deltas[0].passes, 'AC-4: passes with and without CaptureFrameTimings')
      assert.equal(c.pipelines, 0, 'AC-4: no new pipeline in a captured frame')
      assert.equal(c.textures, 0, 'AC-4: no new texture in a captured frame')
      assert.equal(c.uploadBytes, 0, 'AC-4: no upload in a captured frame')
      assert.ok(c.stamps > 0, 'AC-4: the captured frame writes the timestamp of its pass')
    }
    console.log('idle per frame', deltas[0], 'counters', c)
  }, page => setup(page, { timestamps: true }))
}

function parsePhases(logs) {
  const phases = {}
  for (const line of logs.filter(l => l.startsWith('phase '))) {
    const [, name, limit, ...rest] = line.split(/\s+/)
    const [avgFrame, avgCpu, avgGpu, curFrame, curCpu, curGpu, newestCpu, newestMain, newestGpu] = rest.map(Number)
    phases[name] = { limit, avgFrame, avgCpu, avgGpu, curFrame, curCpu, curGpu, newestCpu, newestMain, newestGpu }
  }
  return phases
}
function statsDelta(b, a) {
  return { calls: b.calls - a.calls, buffers: b.buffers - a.buffers, pipelines: b.pipelines - a.pipelines, textures: b.textures - a.textures, uploadBytes: b.uploadBytes - a.uploadBytes, draws: b.draws - a.draws, passes: b.passes - a.passes, stamps: b.stamps - a.stamps }
}

// The page side: the query sets and the passes of the page, and the drive of the app's frames.
function setup(page, { timestamps }) { return hook(page).then(() => slow(page)).then(() => prepare(page, { timestamps })) }
// The 20 ms of the cpu phase: from the report of the empty phase to the report of the cpu phase.
function slow(page) {
  return page.addInitScript(() => {
    const instantiate = WebAssembly.instantiate
    WebAssembly.instantiate = async (...args) => {
      const { exports } = await instantiate(...args)
      const frame = (...a) => {
        const said = (word) => window.__logs.some(l => l.startsWith(word))
        if (said('phase empty ') && !said('phase cpu ')) for (const end = performance.now() + 20; performance.now() < end;);
        return exports.frame(...a)
      }
      return { exports: { ...exports, frame } }
    }
  })
}
function prepare(page, { timestamps }) {
  return page.addInitScript(({ timestamps }) => {
    const logs = []
    window.__logs = logs
    const log = console.log.bind(console)
    console.log = (...args) => { logs.push(String(args[0])); log(...args) }
    window.__queries = 0
    window.__passes = 0
    window.__timestampPasses = 0
    window.__resolves = 0
    // While __held is a promise, a read of the graphics card stays open until it resolves.
    const map = GPUBuffer.prototype.mapAsync
    GPUBuffer.prototype.mapAsync = function (...args) {
      const read = map.apply(this, args), held = window.__held
      return held ? read.then(() => held) : read
    }
    const req = GPUAdapter.prototype.requestDevice
    GPUAdapter.prototype.requestDevice = function (desc) {
      if (!timestamps && desc && desc.requiredFeatures) desc = { ...desc, requiredFeatures: desc.requiredFeatures.filter(f => f !== 'timestamp-query') }
      return req.call(this, desc).then(device => { window.device = device; window.queue = device.queue; return device })
    }
    const make = GPUDevice.prototype.createQuerySet
    GPUDevice.prototype.createQuerySet = function (desc) {
      if (desc && desc.type === 'timestamp') window.__queries++
      return make.call(this, desc)
    }
    const begin = GPUCommandEncoder.prototype.beginRenderPass
    GPUCommandEncoder.prototype.beginRenderPass = function (desc) {
      window.__passes++
      if (desc && (desc.timestampWrites || (desc.colorAttachments && desc.colorAttachments.some(a => a && a.timestampWrites)))) window.__timestampPasses++
      return begin.call(this, desc)
    }
    const resolve = GPUCommandEncoder.prototype.resolveQuerySet
    GPUCommandEncoder.prototype.resolveQuerySet = function (...args) {
      window.__resolves++
      return resolve.apply(this, args)
    }
  }, { timestamps })
}

// The frames follow the display, as in a browser: one tick per animation frame. A tick that the host does not
// draw (its frame rate limit) leaves no snapshot. A shown page also holds the next frame back while the graphics
// card is behind; a headless page does not, so the loop waits for the queue.
async function drive(page, { idle = false, until = 'done', hz = 0, frames = 1500 } = {}) {
  await ready(page)
  return page.evaluate(({ idle, until, hz, frames }) => new Promise((resolve, reject) => {
    const logs = window.__logs
    const snaps = []
    let ticks = 0, emptyAt = 0
    const snap = () => {
      if (window.stats && snaps.at(-1)?.passes !== window.__passes) snaps.push({ ...window.stats, passes: window.__passes, stamps: window.__timestampPasses })
    }
    const loop = async (time) => {
      try {
        // A first tick at the time 0 runs the app without CaptureFrameTimings.
        // With hz the ticks carry the times of a display of that rate.
        await window.tick(hz ? (window.__clock = (window.__clock ?? performance.now()) + 1000 / hz) : !idle ? time : ticks === 0 ? 0 : 100 + time)
      } catch (error) { return reject(error) }
      snap()
      await window.queue?.onSubmittedWorkDone()
      if (!emptyAt && logs.some(l => l.startsWith('ring empty '))) emptyAt = snaps.length
      if (logs.some(l => l.startsWith(until)) || ++ticks >= (idle ? 60 : frames)) return resolve({ logs, snaps, emptyAt })
      requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  }), { idle, until, hz, frames })
}
