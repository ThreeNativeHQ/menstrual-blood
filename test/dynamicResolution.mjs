// PRD-046: dynamic resolution, in Chrome and in the Linux player. The app is test/dynamicResolution/app.
// AC-1: at the scale 0.5 a load that follows the pixels takes at least 40% less time of the graphics card, and the text of
//       the UI is the same pixel for pixel.
// AC-2: the sizes, factors, limits and rays agree with a Linux player of Unity (test/golden/dynamicResolution/values.json,
//       recorded with test/dynamicResolution/unity).
// AC-3: the automatic form reaches 60 frames a second within 3 seconds of a load that needs 70% of the pixels, changes at
//       most one time in the next 10 seconds, and returns to the scale 1 without the load.
// AC-4: a script that waits 20 ms keeps the scale 1.
// AC-5: cameras with rectangles, a camera stack, post effects and a resize of the window draw the same picture at 0.5 as
//       at 1, but for its sharpness.
// AC-6: with the feature off, and for a plain camera at the scale 1, a frame has the graphics commands of the engine before
//       PRD-046 (test/golden/dynamicResolution/off.json). A new scale makes no texture.
// Parts: browser needs no graphics card, and tools/ci runs it. card is the Linux player and the times.
//   node test/dynamicResolution.mjs [browser|orders|card]   orders is a piece of browser.
//   SHOTS=<folder> keeps the pictures.
//   node test/dynamicResolution.mjs record <dist>   Writes off.json from a page of an older engine.
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { browser } from './reference/browser.mjs'
import { hook, ready } from './reference/gpu.mjs'

const hidden = (process.env.PATH ?? '').split(':').some(dir => existsSync(join(dir, 'hidden-display')))
const golden = 'test/golden/dynamicResolution/'
const SCENES = { rectangles: 1, stack: 2, post: 3, window: 4, tone: 5, callback: 7 }
// The scenes whose commands off.json holds. The rectangles are not one: their height on the screen was wrong before.
const OFF = ['stack', 'post', 'window', 'tone']
const [mode, source] = process.argv.slice(2)
assert.ok([undefined, 'browser', 'orders', 'card', 'record'].includes(mode), 'usage: node test/dynamicResolution.mjs [browser|orders|card|record <dist>]')
const dir = mkdtempSync(join(tmpdir(), 'dynamic-resolution-'))
const shots = process.env.SHOTS ? resolve(process.env.SHOTS) : join(dir, 'shots')
mkdirSync(shots, { recursive: true })
try {
  if (mode === 'record') await record()
  else {
    execFileSync(resolve('tools/web/build'), [resolve('test/dynamicResolution/app')], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
    await open(join(dir, 'dist'), async page => {
      if (mode === 'orders') return orders(page)
      if (mode !== 'card') {
        await values(page)
        await commands(page)
        await orders(page)
      }
      await pictures(page, mode !== 'browser')
    })
    if (mode === 'orders') console.log('only the orders ran')
    else if (mode !== 'browser') times()
    else console.log('skip card part: its times need a graphics card. Run node test/dynamicResolution.mjs on a PC with one')
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}

// ---- the page ----

// The time of the first frames picks the scene. The page keeps its log lines and the graphics commands of each frame.
function open(dist, run) {
  return browser(dist, run, async page => {
    await hook(page)
    await page.addInitScript(() => {
      window.lines = []
      const log = console.log.bind(console)
      console.log = (...args) => { window.lines.push(String(args[0])); log(...args) }
      const instantiate = WebAssembly.instantiate
      WebAssembly.instantiate = async (...args) => {
        const result = await instantiate(...args)
        const start = result.exports.start
        return { ...result, exports: { ...result.exports, start: (w, h, t, s) => start(w, h, sessionStorage.scene * 1000 || 0, s) } }
      }
      window.commands = []
      for (const type of [GPUDevice, GPUQueue, GPUCommandEncoder, GPURenderPassEncoder, GPUComputePassEncoder]) {
        for (const name of Object.getOwnPropertyNames(type.prototype)) {
          const call = Object.getOwnPropertyDescriptor(type.prototype, name).value
          if (typeof call !== 'function' || name === 'constructor') continue
          type.prototype[name] = function (...args) {
            // The fourth argument of writeBuffer is an address in the memory of the page.
            window.commands.push([name, ...args.filter((a, i) => typeof a === 'number' && !(name === 'writeBuffer' && i === 3))].join(' '))
            return call.apply(this, args)
          }
        }
      }
    })
  })
}
async function show(page, scene, variant, width = 1280, height = 720) {
  await page.setViewportSize({ width, height })
  await page.evaluate(n => { sessionStorage.scene = n }, scene * 10 + variant)
  await page.reload()
  await ready(page)
  // The game starts when its files are in memory. Before that a frame has no graphics command.
  for (let i = 0; !(await draw(page, 0, 1)).length; i++) { assert.ok(i < 500, 'the game did not start'); await page.waitForTimeout(20) }
}
// Draws frames and gives the commands of the last one.
function draw(page, from, count) {
  return page.evaluate(async ([from, count]) => {
    for (let i = from; i < from + count; i++) { window.commands.length = 0; await window.tick(sessionStorage.scene * 1000 + i * 16) }
    return [...window.commands]
  }, [from, count])
}

async function values(page) {
  await show(page, 6, 0, 640, 360)
  await draw(page, 0, 1)
  const lines = await page.evaluate(() => window.lines)
  assert.ok(lines.includes('values done'), 'AC-2: the value scene ends: ' + lines.at(-1))
  const unity = JSON.parse(readFileSync(golden + 'values.json'))
  const ours = {}
  for (const line of lines.filter(l => l.startsWith('value '))) { const [, name, ...rest] = line.split(' '); ours[name] = rest.map(Number) }
  let count = 0
  for (const [name, list] of Object.entries(unity)) {
    // A change acts at once: the lines of the frames after it repeat its line.
    const first = name.replace(/^(s\d+)later$/, '$1now').replace(/^limitlater/, 'limit')
    if (first !== name) { assert.deepEqual(list, unity[first], name); continue }
    // No provider of the automatic form runs on a desktop in Unity. The checks of the scaler are below.
    if (/^(holder|scaler\w+|settings)$/.test(name)) continue
    const want = [list].flat(2).map(Number), got = ours[name]
    assert.equal(got?.length, want.length, `AC-2: ${name} is missing`)
    const exact = !/ray|point|viewport|world/.test(name)
    want.forEach((x, i) => assert.ok(Math.abs(got[i] - x) <= (exact ? 1e-6 : 2e-5) * Math.max(1, Math.abs(x)), `AC-2: ${name}[${i}] is ${got[i]}, Unity gives ${x}`))
    count += want.length
  }
  // A new scaler, and the values that a script sets. After it is enabled, it has the limits of a new project.
  const scaler = {}
  for (const line of lines.filter(l => l.startsWith('scaler '))) { const [, name, ...rest] = line.split(' '); scaler[name] = rest.join(' ').replace(/^Base Scaler/, 'Base_Scaler').split(' ').map(x => isNaN(x) ? x.replace('_', ' ') : Number(x)) }
  for (const name of ['new', 'set']) assert.deepEqual(scaler[name], unity['scaler' + name].slice(0, 12).map(x => typeof x === 'boolean' ? Number(x) : x), 'AC-2: scaler ' + name)
  const [, , , , , ...limits] = unity.settings
  assert.deepEqual(scaler.defaults.slice(5, 8), limits, 'AC-3: the limits of a new project')
  console.log('AC-2', count, 'values equal Unity')
}

async function commands(page) {
  const before = JSON.parse(readFileSync(golden + 'off.json'))
  for (const name of OFF) {
    await show(page, SCENES[name], 0)
    assert.deepEqual(await draw(page, 0, 8), before[name], `AC-6: ${name}: the commands of a frame without the flag`)
    // The chain of `post` draws through a target when the flag is on: the UI needs its picture.
    if (name === 'post') continue
    await show(page, SCENES[name], 1)
    assert.deepEqual(await draw(page, 0, 8), before[name], `AC-6: ${name}: the commands of a frame at the scale 1`)
  }
  // GL lines make buffers in each frame, so the frames of a fixed scale give the number.
  const made = async variant => {
    await show(page, SCENES.stack, variant)
    const count = () => page.evaluate(() => [window.stats.textures, window.stats.pipelines, window.stats.buffers])
    await draw(page, 0, 12)
    const first = await count()
    await draw(page, 12, 22)
    return (await count()).map((n, i) => n - first[i])
  }
  const fixed = await made(2)
  assert.deepEqual(fixed.slice(0, 2), [0, 0], 'AC-6: a fixed scale makes no texture or pipeline')
  assert.deepEqual(await made(3), fixed, 'AC-6: a new scale makes no texture, pipeline or buffer')
  console.log('AC-6', OFF.map(name => `${name} ${before[name].length} commands`).join(', '), 'as before. 22 new scales make nothing')
}
async function record() {
  const all = {}
  await open(resolve(source), async page => { for (const name of OFF) { await show(page, SCENES[name], 0); all[name] = await draw(page, 0, 8); assert.ok(all[name].length) } })
  writeFileSync(golden + 'off.json', JSON.stringify(all, null, 1) + '\n')
  console.log(Object.entries(all).map(([name, list]) => name + ' ' + list.length))
}

// ---- the order of cameras and callbacks ----

// The colors that a picture has at some places, at the scales 1 and 0.5. Scene: [number, last log line, places].
async function orders(page) {
  const back = [26, 51, 89], bar = [230, 77, 26], cube = [26, 204, 230], yellow = [204, 204, 51], inset = [89, 26, 38], mark = [255, 0, 255]
  const at = { back: [20, 20, back], bar: [380, 284, bar], cube: [900, 480, cube], yellow: [668, 341, yellow], inset: [1200, 60, inset], square: [328, 516, mark] }
  const scenes = {
    'a callback that draws the scene': [7, null, [at.back, at.bar, at.cube]],
    'a stack with 4 samples and then none': [8, null, [at.back, at.bar, at.yellow, at.cube]],
    'a camera by hand and one of the engine': [9, null, [at.back, at.bar, at.cube, at.inset]],
    // A camera that keeps the picture, with nothing below it in its frame, keeps the screen. The scale changes in that frame.
    'a camera by hand after a stack': [10, 'order alone', [at.back, at.bar, at.yellow]],
    'GL before the second camera': [11, null, [at.back, at.bar, at.yellow, at.square]],
    'a new scale inside a stack': [12, null, [at.back, at.bar, at.yellow, at.cube]],
    'GL outside the rectangle': [13, null, [at.back, at.bar, at.inset, [200, 180, mark], [1000, 180, mark]]],
    'GL after bloom': [14, null, [at.square, [900, 480, [190, 235, 240]], [20, 20, [8, 35, 82]]]],
    'a destroyed camera': [15, 'order destroyed', [at.back, at.bar, at.cube]],
    // The second camera needs the depth of the first: the whole picture is the one of the scale 1.
    'a camera without the flag that keeps the depth': [18, null, [at.back, at.bar], true],
    'a smaller camera that keeps the depth': [19, null, [at.back, at.bar], true],
    'a third camera that keeps the depth': [20, null, [at.back, at.bar, at.yellow], true],
    'a smaller camera that clears the depth': [21, null, [at.back, at.bar]],
    // allowDynamicResolution = false at the scale 0.5: the camera draws the picture of the scale 1 again.
    'a camera switched off again': [22, null, [at.back, at.bar], true]
  }
  const faults = []
  const pictures = {}
  for (const [name, [scene, last, places, equal]] of Object.entries(scenes)) for (const variant of [1, 2]) {
    await show(page, scene, variant)
    await draw(page, 1, 6)
    for (let i = 0; last && (await page.evaluate(() => window.lines.at(-1))) !== last && i < 20; i++) await draw(page, 7 + i, 1)
    const image = await page.locator('canvas').screenshot({ path: join(shots, `chrome-order${scene}-${variant}.png`) })
    const got = await page.evaluate(async ([s, places]) => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob())
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      return places.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data.slice(0, 3)])
    }, [image.toString('base64'), places])
    const wrong = places.flatMap(([x, y, want], i) => want.some((c, k) => Math.abs(c - got[i][k]) > 14) ? [`${x},${y} is ${got[i]}, not ${want}`] : [])
    if (wrong.length) faults.push(`${name}, scale ${variant === 1 ? 1 : 0.5}: ${wrong.join('; ')}`)
    if (equal && variant === 2 && !image.equals(pictures[scene])) faults.push(`${name}: the picture at 0.5 is not the one at 1`)
    pictures[scene] = image
    // The next frame must work too.
    await draw(page, 40, 2)
  }
  // A camera that changes its samples, a chain that comes and goes, a chain camera and a plain camera in one frame,
  // and glass with a chain (scene 25) make their objects one time, also with a constant ACES tone mapping and the
  // ScreenSpaceOverlay canvas of main.blood. ThreeBlood has one copy of the screen for all sizes, so a frame of
  // another size frees the old texture and makes one new; the living textures stay flat.
  for (const [name, scene] of [['allowMSAA changes in each frame', 16], ['a chain in each second frame', 17], ['a chain camera then a plain camera', 23], ['a plain camera then a chain camera', 24], ['a chain with a transmissive material in each second frame', 25]]) {
    await show(page, scene, 2)
    // Textures of scene 16: ThreeBlood makes the targets of the canvas again when the samples change, also with the flag off.
    const count = () => page.evaluate(scene => [scene === 16 ? '' : window.stats.textures, window.stats.pipelines, window.stats.buffers, window.lines.filter(l => l.startsWith('memory ')).at(-1), scene === 25 ? window.stats.textures - window.stats.texturesDestroyed : 0], scene)
    await draw(page, 1, 12)
    const first = await count()
    await draw(page, 13, 200)
    const after = await count()
    if (scene === 25) {
      if (after[1] !== first[1] || after[2] !== first[2] || after[3] !== first[3] || after[0] - first[0] > 200 || after[4] !== first[4]) {
        faults.push(`${name}: textures, pipelines, buffers, memory, living textures ${first} become ${after} in 200 frames (at most one new texture each frame)`)
      }
    } else if (String(first) !== String(after)) faults.push(`${name}: textures, pipelines, buffers, memory ${first} become ${after} in 200 frames`)
  }
  assert.deepEqual(faults, [], 'AC-5: the order of cameras and callbacks')
  console.log('AC-5', Object.keys(scenes).length, 'orders of cameras and callbacks draw the same colors at 1 and 0.5')
}

// ---- the pictures ----

async function pictures(page, linux) {
  const player = join(dir, 'linux/threeblood-host')
  if (linux) execFileSync('tools/native/build', ['test/dynamicResolution/app', join(dir, 'linux')], { stdio: ['ignore', 'pipe', 'pipe'] })
  for (const [name, scene] of Object.entries(SCENES)) {
    const web = {}, host = {}
    for (const variant of [1, 2]) {
      await show(page, scene, variant)
      await draw(page, 0, 4)
      if (name === 'window') {
        await page.setViewportSize({ width: 960, height: 540 })
        // The page learns its new size some time later, and the game takes it at the next frame.
        for (let i = 0; (await page.locator('canvas').evaluate(c => c.width)) !== 960; i++) { assert.ok(i < 500, 'no resize'); await page.waitForTimeout(20); await draw(page, 4, 1) }
      }
      await draw(page, 4, 8)
      web[variant] = await page.locator('canvas').screenshot({ path: join(shots, `chrome-${name}-${variant}.png`) })
      // A capture has no window. The run in a window shows the resize.
      if (!linux || name === 'window') continue
      const png = join(shots, `linux-${name}-${variant}.png`)
      const run = spawnSync(player, [], { encoding: 'utf8', timeout: 60000, env: { ...process.env, STRESS_MODE: 'capture', STRESS_FREEZE: String(scene * 10 + variant), STRESS_FRAMES: '8', STRESS_OUT: png } })
      assert.equal(run.status, 0, run.stderr)
      host[variant] = readFileSync(png)
    }
    await same(page, 'Chrome ' + name, web[1], web[2], name)
    if (!linux) continue
    if (name === 'window') await same(page, 'Linux window', web[1], await resized(player), name)
    else await same(page, 'Linux ' + name, host[1], host[2], name)
  }
}
// The player in a window of 1280 x 720 that the game changes to 960 x 540.
async function resized(player) {
  const server = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1280x720x24', '-nolisten', 'tcp'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] })
  let host
  try {
    const [number] = await once(server.stdio[3], 'data')
    const env = { ...process.env, DISPLAY: ':' + String(number).trim() }
    delete env.WAYLAND_DISPLAY
    host = spawn(player, [], { env, stdio: ['ignore', 'ignore', 'pipe'] })
    let text = ''
    await new Promise((done, fail) => {
      host.stderr.on('data', data => { text += data; if (/window \d+ \d+/.test(text)) done() })
      host.once('exit', code => fail(Error(`the player ended with ${code}: ${text}`)))
      setTimeout(() => fail(Error('no window line: ' + text)), 60000).unref()
    })
    assert.match(text, /window 960 540/, 'AC-5: the size of the window after the change')
    const png = join(shots, 'linux-window-2.png')
    const window = execFileSync('xdotool', ['search', '--name', 'threeblood-host'], { env }).toString().trim().split('\n')[0]
    execFileSync('import', ['-window', window, png], { env })
    return readFileSync(png)
  } finally {
    host?.kill()
    server.kill()
  }
}
// The pictures at the scales 1 and 0.5: the same means of blocks of 8 x 8 pixels, and the same pixels of the text.
async function same(page, where, one, half, name) {
  const { size, mean, worst, moved, far, letters, sharp, probes } = await page.evaluate(async ([a, b]) => {
    const pixels = async s => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob())
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      return { w: bitmap.width, h: bitmap.height, d: ctx.getImageData(0, 0, bitmap.width, bitmap.height).data }
    }
    const x = await pixels(a), y = await pixels(b)
    const size = [x.w, x.h, y.w, y.h]
    if (x.w !== y.w || x.h !== y.h) return { size }
    let sum = 0, worst = 0, blocks = 0, moved = 0, far = 0, letters = 0, sharp = 0
    for (let by = 0; by + 8 <= x.h; by += 8) for (let bx = 0; bx + 8 <= x.w; bx += 8) {
      let most = 0
      for (let c = 0; c < 3; c++) {
        let m = 0
        for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const k = ((by + j) * x.w + bx + i) * 4 + c; m += x.d[k] - y.d[k]; if (x.d[k] !== y.d[k]) sharp++ }
        most = Math.max(most, Math.abs(m / 64))
      }
      sum += most; blocks++; worst = Math.max(worst, most)
    }
    for (let py = x.h - 60; py < x.h; py++) for (let px = 440; px < 760; px++) for (let c = 0; c < 3; c++) {
      const k = (py * x.w + px) * 4 + c
      if (x.d[k] !== y.d[k]) moved++
      far = Math.max(far, Math.abs(x.d[k] - y.d[k]))
      if (c === 0 && x.d[k] > 200) letters++
    }
    const probes = [[90, 640], [1200, 60], [20, 20], [405, 300]].map(([px, py]) => [...y.d.slice((py * y.w + px) * 4, (py * y.w + px) * 4 + 3)])
    return { size, mean: sum / blocks, worst, moved, far, letters, sharp, probes }
  }, [one, half].map(b => b.toString('base64')))
  assert.deepEqual(size.slice(2), size.slice(0, 2), where + ': the size of the pictures')
  console.log('AC-5', where, size.slice(2).join(' x ') + ', mean', mean.toFixed(2), 'worst', worst.toFixed(1), 'text pixels', letters, 'changed', moved, 'by', far)
  assert.ok(letters > 300, `${where}: the text shows (${letters})`)
  // The text has the same color behind it at both scales, except over the bloom. That scene has its own check at the end.
  if (name !== 'post') assert.equal(moved, 0, `AC-1 ${where}: the text at 0.5 has the pixels of the text at 1`)
  assert.ok(sharp > 1000, `${where}: the picture at 0.5 has pixels of its own (${sharp})`)
  // A line of GL is one pixel of the picture wide, so at 0.5 it is two pixels of the screen wide.
  assert.ok(mean < (name === 'post' ? 8 : 1.5) && worst < (name === 'stack' ? 100 : 60), `AC-5 ${where}: the picture at 0.5 is the one at 1 (mean ${mean}, worst ${worst})`)
  // The bloom lights the background beside the first bar. Its radius is in pixels of its picture, so at 0.5 the glow is a
  // little wider, also behind the text.
  if (name === 'post') assert.ok(far <= 12, `${where}: the glow behind the text changes by ${far} levels`)
  if (name === 'post') assert.ok(probes[3][0] > probes[2][0] + 20, where + ': the glow of the bloom ' + JSON.stringify(probes))
  // The colors of the three cameras: green at the lower left, red at the upper right, blue behind them.
  if (name !== 'rectangles') return
  const main = probes.slice(0, 3).map(([r, g, b]) => r > g && r > b ? 'red' : g > r && g > b ? 'green' : 'blue')
  assert.deepEqual(main, ['green', 'red', 'blue'], where + ': the places of the cameras ' + JSON.stringify(probes))
}

// ---- the times ----

function times() {
  const player = join(dir, 'linux/threeblood-host')
  const run = spawnSync(hidden ? 'hidden-display' : 'xvfb-run', hidden ? [player] : ['-a', player], { encoding: 'utf8', timeout: 240000 })
  const lines = run.stderr.split('\n').filter(l => /^(tune|load|auto|idle|off|script|done)/.test(l))
  for (const line of lines) console.log('Linux:', line)
  assert.equal(run.status, 0, run.stderr)
  const number = pattern => Number(lines.map(l => pattern.exec(l)).find(Boolean)?.[1] ?? NaN)
  const full = number(/^load 1 (\S+)/), half = number(/^load 0.5 (\S+)/)
  assert.ok(half <= full * 0.6, `AC-1: gpuFrameTime ${full} ms falls to ${half} ms, by at least 40%`)
  const reached = number(/^auto reached (\S+)/)
  assert.ok(reached <= 3, `AC-3: the goal after ${reached} s`)
  const late = lines.filter(l => Number(/^auto change (\S+)/.exec(l)?.[1]) > 3)
  assert.ok(late.length <= 1, 'AC-3: at most one change after 3 s: ' + late)
  assert.ok(number(/^auto end (\S+)/) <= 1000 / 60 * 1.05, 'AC-3: the goal holds at the end')
  assert.ok(number(/^idle returned (\S+)/) >= 0, 'AC-3: the scale returns to 1 without the load')
  const lowered = number(/^off at \S+ scale (\S+)/), held = lines.find(l => l.startsWith('off end ')) ?? ''
  assert.ok(lowered < 1, `off switch: the automatic form lowers the scale under the load: ${lowered}`)
  assert.match(held, /^off end \S+ scale 1\.0 low 1\.0$/, 'off switch: Enabled = false gives the scale 1 and keeps it')
  assert.ok(number(/^off end (\S+)/) > 1000 / 60, `off switch: the load is still there: ${held}`)
  assert.match(lines.find(l => l.startsWith('script ')) ?? '', /^script low 1\.0 changes 0 cpu 2\d\.\d+ limited true$/, 'AC-4: a slow script keeps the scale 1')
  console.log(`AC-1 ${full} -> ${half} ms, ${(100 - half / full * 100).toFixed(0)}% less. AC-3 goal after ${reached.toFixed(2)} s, ${late.length} changes after 3 s. AC-4 scale 1`)
}
