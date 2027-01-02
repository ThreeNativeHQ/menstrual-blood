// PRD-024: a game without threeblood in its package.blood uses three.*, tsl.* and the bridge, in the browser and on Linux.
//   node test/bridge.mjs                  all three parts
//   node test/bridge.mjs handle|kept|scenes   one part
import assert from 'node:assert/strict'
import { execFileSync, spawnSync, spawn } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { loadavg, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { browser } from './reference/browser.mjs'
import { hook, ready } from './reference/gpu.mjs'
import { bumpy, count, frames } from './mesh/levels.mjs'

if (!process.env.DISPLAY) {
  execFileSync('xvfb-run', ['-a', process.execPath, process.argv[1], ...process.argv.slice(2)], { stdio: 'inherit' })
  process.exit(0)
}
// What a game holds from the bridge stays alive while the engine changes the levels of detail (test/bridge/handle).
async function handle() {
  const root = mkdtempSync(join(tmpdir(), 'ua042-handle-'))
  try {
    const app = join(root, 'handle')
    cpSync('test/bridge/handle', app, { recursive: true })
    execFileSync(resolve('tools/cli/engine'), ['init'], { cwd: app, stdio: 'ignore' })
    mkdirSync(join(app, 'assets/Resources/models'), { recursive: true })
    writeFileSync(join(app, 'assets/Resources/models/bumpy.glb'), bumpy(false))
    execFileSync(resolve('tools/web/build'), [app], { cwd: root, stdio: 'inherit' })
    const logs = []
    await browser(join(root, 'dist'), async page => {
      await ready(page)
      const frame = frames(page)
      const drawn = []
      for (let i = 0; i < 30 && !logs.includes('handle done'); i++) {
        drawn.push(Math.round((await frame()).triangles))
        await page.waitForTimeout(i < 8 ? 80 : 20)
      }
      for (let i = 0; i < 3; i++) drawn.push(Math.round((await frame()).triangles))
      // The steps with the levels of a script: the triangles over those of the empty view of step 1.
      const steps = []
      for (let step = 1; step <= 11; step++) {
        await page.keyboard.down('n')
        await frame()
        await page.keyboard.up('n')
        let last
        for (let i = 0; i < 4; i++) { last = Math.round((await frame()).triangles); await page.waitForTimeout(20) }
        steps.push(last)
      }
      const scripted = steps.map(t => t - steps[0])
      console.log(`handle SetLods: ${scripted.join(' ')} triangles, ${logs.slice(3).join(', ')}`)
      const text = await page.locator('p').textContent()
      console.log(`handle: ${drawn[2]} triangles at the start, ${drawn.at(-1)} at the end, ${logs.join(', ')}, error text '${text}'`)
      assert.equal(text, '')
      assert.deepEqual(logs, ['handle walked 1', 'handle same true whole true', 'handle done',
        ...['forced after', 'edited', 'forced before', 'group after', 'group before'].map(name => `handle ${name} true`)])
      // A taken object draws the level that the script forces: 1,024 triangles, and 4,096 for each of the others.
      assert.deepEqual(scripted, [0, 4096, 1024, 1024, 1024, 1024, 1024, 40960, 37888, 34816, 34816])
      // Two copies of 40,640 triangles at a reduced level at the start. At the end the object that the game holds, the
      // other one and the mesh of the game with the geometry of the handle draw all of them, and the box of the game 12.
      assert.ok(drawn[2] < 40640, `the copies draw a reduced level: ${drawn[2]}`)
      assert.ok(drawn.at(-1) >= 3 * 40640 + 12, `${drawn.at(-1)} triangles at the end`)
      assert.deepEqual(await page.evaluate(() => window.gpu.errors.slice(0, 3)), [])
    }, async page => {
      page.on('console', m => { if (m.text().startsWith('handle ')) logs.push(m.text()) })
      await hook(page)
      await count(page)
    })
  } finally { rmSync(root, { recursive: true, force: true }) }
}
// What a game keeps from a walk of the scene stays usable after its mesh changes, and the levels of a mesh add no
// memory with each change (test/bridge/kept).
async function kept() {
  const ROWS = ['SetLods, forced level 1 to 0', 'SetLods, vertices written again', 'SetLods, mesh.Clear()',
    'normal mesh, mesh.Clear()', 'normal mesh, vertices written again', 'normal mesh, a shape of 3 vertices',
    '200 edits with other vertex counts', 'a level kept over 40 edits of its vertices',
    'a level kept over 300 times Clear() and a refill', '200 times the last object of a mesh',
    'a level kept over changes of the SetLods ranges', '200 writes of the same vertices',
    'a level reached through renderAttach', '200 meshes, each used one time',
    'a level with fewer triangles than its room', 'the same, two instanced copies', 'the same, its shadow',
    'a draw range of the game stays after GetIndexBuffer', 'a draw range of the game comes back after SetLods',
    'a draw range of the game on a model with levels', 'a draw range of the game after a level is on the screen',
    'an edit through mesh.geometry() after a level is on the screen',
    'a material swap and a sharedMesh change keep the shadow',
    'a material list follows the submeshes of the new mesh']
  const STEADY = [6, 8, 9, 10, 11, 13]
  const only = process.env.KEPT_ROWS?.split(',').map(Number)
  const root = mkdtempSync(join(tmpdir(), 'ua042-kept-'))
  try {
    const app = join(root, 'kept')
    cpSync('test/bridge/kept', app, { recursive: true })
    execFileSync(resolve('tools/cli/engine'), ['init'], { cwd: app, stdio: 'ignore' })
    mkdirSync(join(app, 'assets/Resources/models'), { recursive: true })
    writeFileSync(join(app, 'assets/Resources/models/bumpy.glb'), bumpy(false))
    writeFileSync(join(app, 'assets/Resources/models/bumpy2.glb'), bumpy(false))
    execFileSync(resolve('tools/web/build'), [app], { cwd: root, stdio: 'inherit' })
    let logs = []
    const failed = []
    await browser(join(root, 'dist'), async page => {
      // The white pixels: the ball.
      const white = async () => page.evaluate(async a => {
        const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + a)).blob())
        const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
        ctx.drawImage(bitmap, 0, 0)
        const p = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
        let n = 0
        for (let i = 0; i < p.length; i += 4) if (p[i] > 200 && p[i + 1] > 200 && p[i + 2] > 200) n++
        return n
      }, (await page.locator('canvas').screenshot()).toString('base64'))
      // The pixels that differ by more than 8 levels between two shots.
      const differ = async (a, b) => page.evaluate(async ([a, b]) => {
        const read = async s => {
          const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob())
          const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
          ctx.drawImage(bitmap, 0, 0)
          return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
        }
        const [p, q] = [await read(a), await read(b)]
        let n = 0
        for (let i = 0; i < p.length; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 8) n++
        return n
      }, [a, b])
      let loaded = false
      for (const [row, name] of ROWS.entries()) {
        if (only && !only.includes(row)) continue
        if (loaded) await page.reload()
        loaded = true
        logs = []
        await ready(page)
        const frame = frames(page)
        let base = 0
        for (let i = 0; i < 4; i++) {
          const f = await frame()
          if (i === 3) base = Math.round(f.triangles)
          await page.waitForTimeout(40)
        }
        await page.keyboard.down(String.fromCharCode(97 + row))
        let first = 0
        const shots = {}
        const phases = {}
        let last = null
        for (let i = 0; i < 900 && !logs.includes('kept done'); i++) {
          last = await frame()
          await page.waitForTimeout(STEADY.includes(row) ? 1 : 20)
          for (const name of ['full', 'shrunk', 'fresh', 'late', 'early', 'swapped', 'near', 'shared', 'one', 'oneFresh', 'two', 'twoFresh', 'blank']) {
            if (!shots[name] && logs.includes(`kept shot ${name}`)) shots[name] = (await page.locator('canvas').screenshot()).toString('base64')
          }
          for (const name of ['level', 'limited', 'back', 'late', 'early']) {
            if (!phases[name] && logs.includes(`kept phase ${name}`)) phases[name] = Math.round(last.triangles) - base
          }
          if ((row === 7 || row === 12) && !first && logs.some(l => l.startsWith('kept kept'))) first = await white()
        }
        await page.keyboard.up(String.fromCharCode(97 + row))
        await page.waitForTimeout(100)
        const text = await page.locator('p').textContent()
        const value = prefix => logs.find(l => l.startsWith(`kept ${prefix}: `))?.slice(`kept ${prefix}: `.length)
        const b = logs.filter(l => l.startsWith('kept bytes: ')).map(l => Number(l.slice(12)))
        let good = text === '' && logs.includes('kept done')
        let note = ''
        if (row === 6) {
          // The same 84 edits of the mesh, without levels and with levels.
          const [plain, levels] = [b[1] - b[0], b[3] - b[2]]
          good &&= b.length === 4 && levels === plain
          note = `, 84 edits add ${levels} geometry bytes with levels and ${plain} without`
        }
        if (row === 7 || row === 12) {
          // Written in place: the kept attribute has the new values, and a mesh of the game draws the new shape,
          // whose radius is 0.8 of the first one.
          const share = await white() / first
          good &&= value('after') !== value('kept') && value('fresh') === value('after') && share > 0.55 && share < 0.75
          note = `, ${value('kept')} before, ${value('after')} after, a mesh of the game draws ${share.toFixed(2)} of the first pixels`
        }
        if (row === 8) {
          // The same 50 edits, without levels and with levels, after the largest count was there.
          const [plain, levels] = [b[1] - b[0], b[3] - b[2]]
          good &&= value('after') === value('kept') && value('fresh') !== undefined && b.length === 4 && levels === plain
          note = `, the kept attribute reads ${value('after')}, the geometry has ${value('fresh')}, 50 edits add ${levels} geometry bytes with levels and ${plain} without`
        }
        if (row === 9 || row === 11) {
          good &&= b.length === 2 && b[0] === b[1]
          note = `, geometry bytes ${b.join(' then ')}`
        }
        if (row === 10) {
          good &&= ['fewer', 'more', 'changes'].every(k => value(k) === value('kept')) && b.length === 2 && b[0] === b[1]
            && value('index') !== undefined && value('index after') === value('index')
          note = `, the kept attribute reads ${value('kept')} each time, the geometry has ${value('fresh')} after more triangles, the kept index reads ${value('index after')}, bytes ${b.join(' then ')}`
        }
        if (row >= 14 && row <= 16) {
          good &&= ['full', 'shrunk', 'fresh'].every(n => shots[n])
          if (good) {
            const [stale, changed] = [await differ(shots.shrunk, shots.fresh), await differ(shots.full, shots.shrunk)]
            good &&= stale === 0 && changed > 500
            note = `, ${changed} pixels change with half the triangles, ${stale} differ from a new mesh with the same ranges`
          }
        }
        if (row === 13) {
          // 80 meshes each. The levels of a mesh that has no object must stay below the mesh itself.
          const [plain, levels] = [(b[1] - b[0]) / 80, (b[3] - b[2]) / 80]
          good &&= b.length === 4 && levels - plain < plain
          note = `, each mesh keeps ${Math.round(plain)} bytes without levels and ${Math.round(levels)} with them`
        }
        if (row >= 17 && row <= 19) {
          // The limit of the game is (0, 3): one triangle.
          const triangles = Math.round((last?.triangles ?? 0) - base)
          good &&= triangles === 1
          if (row === 18) good &&= value('range') === 'true'
          note = `, ${triangles} triangles drawn${row === 18 ? `, range ${value('range')}` : ''}`
        }
        if (row === 20) {
          // A level on the screen, then mesh.geometry() ends the levels: 1 triangle, then the whole mesh.
          good &&= phases.level > 1 && phases.level < 40640 && phases.limited === 1 && phases.back === 40640
          note = `, level ${phases.level} triangles, limited ${phases.limited}, back ${phases.back}`
        }
        if (row === 21) {
          // An edit through mesh.geometry() after a level is on screen equals the edit before the first draw.
          const stale = shots.late && shots.early ? await differ(shots.late, shots.early) : -1
          good &&= phases.level > 1 && phases.level < 40640 && phases.late === 40640 && phases.early === 40640 && stale === 0
          note = `, level ${phases.level} triangles, late ${phases.late}, early ${phases.early}, ${stale} pixels differ`
        }
        if (row === 22) {
          // A far model after a material swap equals one that had that material from the start; a near object
          // before and after a sharedMesh change is the same picture.
          const swapped = shots.swapped && shots.fresh ? await differ(shots.swapped, shots.fresh) : -1
          const shared = shots.near && shots.shared ? await differ(shots.near, shots.shared) : -1
          good &&= swapped === 0 && shared === 0
          note = `, swap ${swapped} pixels differ from a fresh model, sharedMesh change ${shared} pixels differ`
        }
        if (row === 23) {
          // A mesh of one submesh draws with the first material after a swap from two, and a mesh of two
          // submeshes draws both materials after a swap from one.
          const one = shots.one && shots.oneFresh ? await differ(shots.one, shots.oneFresh) : -1
          const two = shots.two && shots.twoFresh ? await differ(shots.two, shots.twoFresh) : -1
          const aVisible = shots.one && shots.blank ? await differ(shots.one, shots.blank) : -1
          const bVisible = shots.two && shots.blank ? await differ(shots.two, shots.blank) : -1
          good &&= one === 0 && two === 0 && aVisible > 0 && bVisible > 0
          note = `, one submesh ${one} pixels differ from fresh (${aVisible} from empty), two submeshes ${two} pixels differ from fresh (${bVisible} from empty)`
        }
        console.log(`kept ${row} ${name}: ${good ? 'ok' : 'FAILED'}${note}${text ? `, error text '${text}'` : ''}`)
        if (!good) failed.push(name)
      }
    }, async page => {
      page.on('console', m => { if (m.text().startsWith('kept ')) logs.push(m.text().slice(0, 80)) })
      await hook(page)
      await count(page)
    })
    assert.deepEqual(failed, [], 'what a game keeps from the scene breaks, or the levels grow')
  } finally { rmSync(root, { recursive: true, force: true }) }
}
async function scenes() {
  assert.ok(!readFileSync('test/bridge/app/package.blood', 'utf8').includes('threeblood'))
  const root = mkdtempSync(join(tmpdir(), 'ua024-')), png = join(root, 'linux.png')
  let lock
  try {
  execFileSync(resolve('tools/web/build'), [resolve('test/bridge/app')], { cwd: root, stdio: 'inherit' })
  execFileSync('tools/native/build', ['test/bridge/app', join(root, 'linux')], { stdio: 'inherit' })
  lock = spawn('tools/gpu-lock', ['-s', 'sh', '-c', 'echo ready; cat >/dev/null'])
  await once(lock.stdout, 'data')
  console.log({ load: loadavg() })
  const errors = [], shots = []
  await browser(join(root, 'dist'), async page => {
    page.on('pageerror', e => errors.push(e.message))
    for (let i = 0; i < 5; i++) {
      if (i) {
        await page.evaluate(i => sessionStorage.scene = i, i)
        await page.reload()
      }
      const run = spawnSync(join(root, 'linux/threeblood-host'), [], { encoding: 'utf8', timeout: 60000,
        env: { ...process.env, STRESS_MODE: 'capture', STRESS_FREEZE: String(i), STRESS_FRAMES: '5', STRESS_OUT: png } })
      assert.equal(run.status, 0, run.stderr)
      if (process.env.BRIDGE_SHOTS) copyFileSync(png, join(process.env.BRIDGE_SHOTS, `linux${i}.png`))
      await ready(page)
      for (let frame = 0; frame < 5; frame++) await page.evaluate(time => window.tick(time), frame * 16)
      const web = (await page.locator('canvas').screenshot({ path: process.env.BRIDGE_SHOTS && join(process.env.BRIDGE_SHOTS, `web${i}.png`) })).toString('base64')
      shots.push({ web, linux: readFileSync(png).toString('base64') })
    }
    // The share of pixels within 8 levels, and one pixel, of pictures at 640x360.
    const same = (a, b) => page.evaluate(async ([a, b]) => {
      async function pixels(s) {
        const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob())
        const ctx = new OffscreenCanvas(640, 360).getContext('2d')
        const width = bitmap.height * 640 / 360
        ctx.drawImage(bitmap, (bitmap.width - width) / 2, 0, width, bitmap.height, 0, 0, 640, 360)
        return ctx.getImageData(0, 0, 640, 360).data
      }
      const x = await pixels(a), y = await pixels(b)
      let same = 0
      for (let i = 0; i < x.length; i += 4) if ([0, 1, 2].every(j => Math.abs(x[i + j] - y[i + j]) <= 8)) same++
      return same / (640 * 360)
    }, [a, b])
    const pixel = (a, x, y) => page.evaluate(async ([a, x, y]) => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + a)).blob())
      const ctx = new OffscreenCanvas(640, 360).getContext('2d')
      const width = bitmap.height * 640 / 360
      ctx.drawImage(bitmap, (bitmap.width - width) / 2, 0, width, bitmap.height, 0, 0, 640, 360)
      return [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3)
    }, [a, x, y])
    for (const i of [0, 1, 2]) {
      const unity = readFileSync(`test/golden/bridge/scene${i}.png`).toString('base64')
      for (const [host, image] of Object.entries(shots[i])) {
        const match = await same(unity, image)
        console.log('scene', i, host, 'against Unity', match)
        assert.ok(match >= .995, `scene ${i} ${host} ${match}`)
      }
    }
    // One pixel in each object of scene 0, and in the textured quads of scene 2: a small object that is missing
    // would still pass the share above.
    for (const [i, points] of [[0, [[250, 180], [310, 150], [375, 167], [413, 128], [320, 251], [360, 251]]], [2, [[258, 102], [382, 102]]]]) {
      const unity = readFileSync(`test/golden/bridge/scene${i}.png`).toString('base64')
      for (const [x, y] of points) {
        const expected = await pixel(unity, x, y)
        for (const [host, image] of Object.entries(shots[i])) {
          const got = await pixel(image, x, y)
          assert.ok(got.every((v, j) => Math.abs(v - expected[j]) <= 8), `scene ${i} ${host} at ${x},${y}: ${got} expected ${expected}`)
        }
      }
    }
    for (const i of [3, 4]) {
      const match = await same(shots[i].web, shots[i].linux)
      console.log('scene', i, 'browser against Linux', match)
      assert.ok(match >= .99)
    }
    for (const host of ['web', 'linux']) {
      // Beside the bright cube: the bloom lights the background. In the middle: tone mapping keeps the color under white.
      const halo = [await pixel(shots[3][host], 366, 180), await pixel(shots[4][host], 366, 180)]
      const face = [await pixel(shots[3][host], 320, 180), await pixel(shots[4][host], 320, 180)]
      console.log(host, { halo, face })
      assert.ok(halo[0][0] > halo[1][0] + 20, 'bloom')
      assert.ok(face[0].some((v, j) => Math.abs(v - face[1][j]) > 8), 'tone mapping')
    }
  }, async page => {
    await hook(page)
    await page.addInitScript(() => {
      const i = Number(sessionStorage.scene || 0)
      const instantiate = WebAssembly.instantiate
      WebAssembly.instantiate = async (...args) => {
        const result = await instantiate(...args)
        const start = result.exports.start
        result.exports.start = (w, h, t, s) => start(w, h, i * 1000, s)
        return result
      }
    })
  })
  assert.deepEqual(errors, [])

  // The recipes of docs/threeblood.md: they draw the same picture in both hosts.
  const recipes = join(root, 'recipes')
  mkdirSync(recipes)
  execFileSync(resolve('tools/web/build'), [resolve('examples/bridge')], { cwd: recipes, stdio: 'inherit' })
  execFileSync('tools/native/build', ['examples/bridge', join(recipes, 'linux')], { stdio: 'inherit' })
  const drawn = spawnSync(join(recipes, 'linux/threeblood-host'), [], { encoding: 'utf8', timeout: 60000,
    env: { ...process.env, STRESS_MODE: 'capture', STRESS_FREEZE: '0', STRESS_FRAMES: '5', STRESS_OUT: png } })
  assert.equal(drawn.status, 0, drawn.stderr)
  await browser(join(recipes, 'dist'), async page => {
    page.on('pageerror', e => errors.push(e.message))
    await ready(page)
    for (let frame = 0; frame < 5; frame++) await page.evaluate(time => window.tick(time), frame * 16)
    const web = (await page.locator('canvas').screenshot({ path: process.env.BRIDGE_SHOTS && join(process.env.BRIDGE_SHOTS, 'recipes.png') })).toString('base64')
    const match = await page.evaluate(async ([a, b]) => {
      async function pixels(s) {
        const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob())
        const ctx = new OffscreenCanvas(640, 360).getContext('2d')
        const width = bitmap.height * 640 / 360
        ctx.drawImage(bitmap, (bitmap.width - width) / 2, 0, width, bitmap.height, 0, 0, 640, 360)
        return ctx.getImageData(0, 0, 640, 360).data
      }
      const x = await pixels(a), y = await pixels(b)
      let same = 0
      for (let i = 0; i < x.length; i += 4) if ([0, 1, 2].every(j => Math.abs(x[i + j] - y[i + j]) <= 8)) same++
      return same / (640 * 360)
    }, [web, readFileSync(png).toString('base64')])
    console.log('recipes browser against Linux', match)
    assert.ok(match >= .99)
  }, hook)
  assert.deepEqual(errors, [])
  } finally {
    lock?.stdin.end()
    rmSync(root, { recursive: true, force: true })
  }
}

const part = process.argv[2]
const parts = { handle, kept, scenes }
if (part === undefined) { await handle(); await kept(); await scenes() }
else {
  assert.ok(parts[part], 'unknown part: ' + part)
  await parts[part]()
}
