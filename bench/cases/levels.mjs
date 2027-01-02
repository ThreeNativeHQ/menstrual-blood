// Phase 1 of PRD-042: the largest gain that levels of detail can give, on scene A (2,000 imported trees and
// rocks, case DENSE) and on the stress scene with quarter characters.
//   node bench/cases/levels.mjs build <variant...>          the native player of each variant (this PC, desk.sh)
//   node bench/cases/levels.mjs build-web [variant]         the page of every variant, or one that starts its scene (laptop)
//   node bench/cases/levels.mjs speed <first> <second> [rounds] [seconds]   alternating pairs on the native player.
//        STRESS_UNCAPPED=0 paces both at the display rate, so that the main thread times compare when one card time is much shorter
//   node bench/cases/levels.mjs speed-draws <variant> [seconds]              draws and triangles in Chromium
//   node bench/cases/levels.mjs picture <variant> <out.png> a picture from the native player
// Variants: cubes (5), characters (7), dense-full (10), dense-far (11), dense-quarter (12), stress-full (6), stress-quarter (13) and the
// copies of step 6, copies (14) and copies-levels (15). Builds go to dist-levels/<variant>/ (ignored by git).
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir, loadavg } from 'node:os'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const cases = join(root, 'bench/cases')
const out = join(root, 'dist-levels')
const MANNEQUIN = join(root, '.tools/threeblood/examples/stress/assets/mannequin.glb')

const VARIANTS = {
  cubes: { case: 5 },
  characters: { case: 7 },
  'dense-full': { case: 10 },
  'dense-far': { case: 11 },
  'dense-quarter': { case: 12 },
  'stress-full': { case: 6 },
  'stress-quarter': { case: 13 },
  copies: { case: 14 },
  'copies-levels': { case: 15 },
}

function appDir(hostCase) {
  const work = mkdtempSync(join(tmpdir(), 'levels-app-'))
  for (const name of readdirSync(cases)) {
    if (name.endsWith('.blood') || name.endsWith('.entry')) copyFileSync(join(cases, name), join(work, name))
  }
  execFileSync('node', [join(cases, 'meshes.mjs'), join(work, 'meshes.blood')])
  // The models live in bench/cases/models, not in bench/cases/assets/Resources: the tests that copy bench/cases as an
  // app (test/workers.mjs, the gate) must keep the files of assets/Resources empty so that the player starts at once.
  mkdirSync(join(work, 'assets/Resources/models'), { recursive: true })
  for (const name of readdirSync(join(cases, 'models'))) {
    if (name.startsWith('mannequin')) continue
    copyFileSync(join(cases, 'models', name), join(work, 'assets/Resources/models', name))
  }
  copyFileSync(MANNEQUIN, join(work, 'assets/mannequin.glb'))
  copyFileSync(join(cases, 'models/mannequin-q.glb'), join(work, 'assets/mannequin-q.glb'))
  const main = join(work, 'main.blood')
  const text = readFileSync(main, 'utf8')
  if (!text.includes('const HOST_CASE: i32 = -1')) throw Error('no HOST_CASE in main.blood')
  writeFileSync(main, text.replace('const HOST_CASE: i32 = -1', `const HOST_CASE: i32 = ${hostCase}`))
  // The app is outside the repository, so a build needs the files of a project. init keeps the files that exist.
  execFileSync(join(root, 'tools/cli/engine'), ['init'], { cwd: work, stdio: 'ignore' })
  return work
}

function buildWeb(variant) {
  const work = appDir(variant ? VARIANTS[variant].case : -1)
  try {
    const web = join(out, variant ? `${variant}/web` : 'web')
    mkdirSync(web, { recursive: true })
    execFileSync(join(root, 'tools/web/build'), [work], { cwd: web, stdio: 'inherit' })
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

function build(variants) {
  for (const variant of variants) {
    const entry = VARIANTS[variant]
    if (!entry) throw Error(`unknown variant ${variant}`)
    const folder = join(out, variant)
    const work = appDir(entry.case)
    try {
      execFileSync(join(root, 'tools/native/build'), [work, join(folder, 'player')], { stdio: 'inherit' })
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
}

function player(variant) {
  const path = join(out, variant, 'player/threeblood-host')
  if (!existsSync(path)) throw Error(`${path} is missing: run build ${variant} first`)
  return path
}

function stats(values) {
  const ordered = [...values].sort((a, b) => a - b)
  return { p50: ordered[Math.floor(ordered.length * 0.5)], p95: ordered[Math.floor(ordered.length * 0.95)] }
}

// One measure run of the native player: frame, main thread (CpuTime) and GPU time of every frame in the window.
function runPlayer(variant, seconds = 5, settle = 3) {
  const folder = mkdtempSync(join(tmpdir(), 'levels-run-'))
  const csv = join(folder, 'frames.csv')
  const before = loadavg()
  try {
    execFileSync(player(variant), [], {
      env: { ...process.env, WAYLAND_DISPLAY: '', STRESS_MODE: 'measure', STRESS_SETTLE: String(settle), STRESS_PROFILE: String(seconds), STRESS_OUT: csv, STRESS_UNCAPPED: process.env.STRESS_UNCAPPED ?? '1' },
      // The lines of gamescope are noise; a failure shows in the exit code of the player.
      stdio: 'ignore', timeout: 180000,
    })
    const rows = readFileSync(csv, 'utf8').trim().split('\n').slice(1).map(line => line.split(',').map(Number))
    const after = loadavg()
    const frame = rows.map(r => r[0]), main = rows.map(r => r[1]), gpu = rows.map(r => r[2])
    return { variant, frames: rows.length, load: [Number(before[0].toFixed(2)), Number(after[0].toFixed(2))],
      frame: stats(frame), main: stats(main), gpu: stats(gpu) }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

// Alternating pairs: the first arm runs first in odd rounds and second in even rounds.
function speed(first, second, rounds = 3, seconds = 5) {
  const rows = []
  for (let round = 0; round < rounds; round++) {
    const order = round % 2 === 0 ? [first, second] : [second, first]
    for (const variant of order) {
      const row = runPlayer(variant, seconds)
      row.round = round + 1
      rows.push(row)
      console.log(JSON.stringify(row))
    }
  }
  const medians = {}
  for (const variant of [first, second]) {
    const own = rows.filter(r => r.variant === variant)
    const spread = key => {
      const values = own.map(r => r[key].p50)
      const middle = median(values)
      return middle ? Number(((100 * (Math.max(...values) - Math.min(...values))) / middle).toFixed(1)) : 0
    }
    medians[variant] = { frame: median(own.map(r => r.frame.p50)), main: median(own.map(r => r.main.p50)), gpu: median(own.map(r => r.gpu.p50)), spread: { frame: spread('frame'), main: spread('main'), gpu: spread('gpu') } }
  }
  console.log(JSON.stringify({ round: 'median', ...medians }))
}

function median(values) {
  const ordered = [...values].sort((a, b) => a - b)
  return ordered.length % 2 ? ordered[(ordered.length - 1) / 2] : (ordered[ordered.length / 2 - 1] + ordered[ordered.length / 2]) / 2
}

// Copies the page of bench/cases/web.mjs with a counter around the draw calls of a frame, and reads the numbers
// that the case reports through bench_value.
async function speedDraws(kind, seconds = 3) {
  const { chromium } = await import('playwright')
  const dist = join(out, 'web/dist')
  const types = { wasm: 'application/wasm', html: 'text/html', js: 'text/javascript' }
  const server = createServer(async (request, response) => {
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    response.setHeader('Cross-Origin-Embedder-Policy', 'require-corp')
    const path = request.url.split('?')[0]
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
    try {
      if (!file.startsWith(resolve(dist) + sep)) throw Error()
      const data = await readFileSync(file)
      response.writeHead(200, { 'Content-Type': types[file.split('.').pop()] ?? 'application/octet-stream' }).end(data)
    } catch {
      response.writeHead(404).end()
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  let chrome
  try {
    chrome = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=vulkan', '--enable-features=Vulkan',
      '--disable-gpu-vsync', '--disable-frame-rate-limit'] })
    const page = await chrome.newPage({ viewport: { width: 1280, height: 720 } })
    const errors = []
    page.on('pageerror', error => { errors.push(error.message); console.error('page error: ' + error.message) })
    page.on('console', message => { console.error(`page ${message.type()}: ${message.text()}`) })
    await page.addInitScript(({ kind, seconds }) => {
      let wasm, built = false, measuring = false, count = 0, start = 0, last = 0
      const frames = [], main = [], draws = [], triangles = []
      const live = { draws: 0, triangles: 0, indirect: 0 }
      window.levelLive = live
      const wrap = (type, name, each) => {
        const real = type.prototype[name]
        if (!real) return
        type.prototype[name] = function (...args) { const result = real.apply(this, args); each(args); return result }
      }
      wrap(GPURenderPassEncoder, 'draw', ([vertices, instances]) => { live.draws++; live.triangles += Math.floor(vertices / 3) * (instances ?? 1) })
      wrap(GPURenderPassEncoder, 'drawIndexed', ([indices, instances]) => { live.draws++; live.triangles += Math.floor(indices / 3) * (instances ?? 1) })
      wrap(GPURenderPassEncoder, 'drawIndirect', () => { live.draws++; live.indirect++ })
      wrap(GPURenderPassEncoder, 'drawIndexedIndirect', () => { live.draws++; live.indirect++ })
      const stat = values => {
        if (!values.length) return null
        const ordered = [...values].sort((a, b) => a - b)
        return { p50: ordered[Math.floor(ordered.length * 0.5)], p95: ordered[Math.floor(ordered.length * 0.95)] }
      }
      const instantiate = WebAssembly.instantiate
      WebAssembly.instantiate = async (...args) => {
        const instance = await instantiate(...args)
        wasm = instance.exports ?? instance.instance.exports
        const wrapped = { ...wasm }
        wrapped.start = (width, height, time, scale) => {
          try { return wasm.start(width, height, time, scale) } catch (error) { console.error('trap in wasm.start: ' + error.message); throw error }
        }
        wrapped.frame = (app, time, ...rest) => { try { return wasm.frame(app, time, ...rest) } catch (error) { if (!window.trapped) { window.trapped = true; console.error('trap in frame: ' + error.message) } throw error } }
        return instance.exports ? { exports: wrapped } : { ...instance, instance: { exports: wrapped } }
      }
      const request = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = callback => {
        if (callback.name !== 'tick') return request(callback)
        return request(async function tick(time) {
          if (window.row) return
          // bench_build gives 0 until the files of assets/Resources are in memory; the scene is built once.
          if (!built) { try { built = wasm.bench_build(kind) === 1 } catch (error) { console.error('trap in bench_build: ' + error.message); throw error } }
          const now = performance.now(), delta = now - last
          last = now
          if (!measuring && built && now >= 2000 && count >= 3) { measuring = true; start = now; live.draws = 0; live.triangles = 0; live.indirect = 0 }
          else if (measuring) frames.push(delta)
          if (measuring && now - start >= seconds * 1000 && frames.length >= 3) {
            // The raw exports give a trap without its cause; the trap byte of the module names it.
            const cause = () => { try { return ' (cause ' + new Uint8Array(wasm.memory.buffer)[wasm.__blood_last_trap_ptr()] + ')' } catch { return '' } }
            const values = []
            for (let i = 0; i < 6; i++) {
              try { values.push(wasm.bench_value(i)) } catch (error) { values.push('trap: ' + error.message + cause()) }
            }
            window.row = { frames: frames.length, frame: stat(frames), main: stat(main), draws: stat(draws), triangles: stat(triangles), indirect: live.indirect, values }
            return
          }
          const before = performance.now()
          const wasDraws = live.draws, wasTriangles = live.triangles
          await callback(time)
          count++
          if (measuring) {
            main.push(performance.now() - before)
            draws.push(live.draws - wasDraws)
            triangles.push(live.triangles - wasTriangles)
          }
        })
      }
    }, { kind, seconds })
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    await page.waitForFunction(() => window.row || document.querySelector('p').textContent, null, { polling: 100, timeout: 120000 })
    if (errors[0]) throw Error(errors[0])
    const text = await page.locator('p').textContent()
    if (text) throw Error(text)
    const row = await page.evaluate(() => window.row)
    row.graph = await page.evaluate(async () => { const { info } = await navigator.gpu.requestAdapter(); return `Chromium ${info.vendor} ${info.architecture}` })
    console.log(JSON.stringify(row))
  } finally {
    await chrome?.close()
    server.close()
  }
}

// A picture of the scene from the native player, at 10 s, as tools/speed-gate does for the stress scene.
function picture(kind, path) {
  execFileSync(player(kind), [], {
    env: { ...process.env, WAYLAND_DISPLAY: '', STRESS_MODE: 'capture', STRESS_FREEZE: '10', STRESS_FRAMES: '12', STRESS_OUT: path },
    stdio: 'ignore', timeout: 180000,
  })
}

const [command, ...rest] = process.argv.slice(2)
if (command === 'build') build(rest)
else if (command === 'build-web') buildWeb(rest[0])
else if (command === 'speed') {
  // speed <first> <second> [rounds] [seconds]
  const rounds = Number(rest[2] ?? 3), seconds = Number(rest[3] ?? 5)
  speed(rest[0], rest[1], rounds, seconds)
} else if (command === 'speed-draws') await speedDraws(VARIANTS[rest[0]].case, Number(rest[1] ?? 3))
else if (command === 'picture') picture(rest[0], rest[1])
else {
  console.error('usage: node bench/cases/levels.mjs build|speed|speed-draws|picture ...')
  process.exit(2)
}
