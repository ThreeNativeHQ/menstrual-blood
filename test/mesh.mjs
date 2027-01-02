// UnityEngine meshes compared with Unity 6000.7. test/mesh/unity*/ make the calls in Unity and test/mesh/app/
// makes the same calls in Wasm. Floats may differ by 1e-5 relative plus 1e-6.
//   node test/mesh.mjs            all parts
//   node test/mesh.mjs clones|holders|crowd|loaded   one mesh level part (PRD-042)
//   node test/mesh.mjs levels     the four mesh level parts (PRD-042)
//   node test/mesh.mjs data       the mesh data parts (not levels)
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { browser } from './reference/browser.mjs'
import { hook, ready } from './reference/gpu.mjs'
import { countAllocations } from './math/allocations.mjs'
import { clones, holders, crowd, loaded, levels } from './mesh/levels.mjs'

process.chdir(new URL('..', import.meta.url).pathname)
const MARK = -1234567.5
// One number list for each Write of a case: an array and a string are a length and the elements.
const flat = v => Array.isArray(v) ? [v.length, ...v.flatMap(flat)]
  : typeof v === 'string' ? (/^-?(NaN|Infinity)$/.test(v) ? [Number(v)] : [v.length, ...[...v].map(c => c.charCodeAt(0))])
  : v === null ? [-999999] : [Number(v)]
const same = (a, b) => a === b || (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= 1e-6 + 1e-5 * Math.abs(b)

export function build() {
  const work = mkdtempSync(join(tmpdir(), 'ua008-'))
  try {
    execFileSync('tools/runtime/build', ['test/mesh/app', 'game.root', join(work, 'mesh.wasm')], { stdio: 'inherit' })
    return readFileSync(join(work, 'mesh.wasm'))
  } finally { rmSync(work, { recursive: true, force: true }) }
}

// AC-5, CPU side: after the first change, a change of 100,000 vertices allocates nothing.
function allocates(bytes) {
  const app = new WebAssembly.Instance(countAllocations(bytes)).exports
  app.__wasm_call_ctors?.()
  app.big()
  app.change()
  const before = app.allocations.value
  for (let i = 0; i < 10; i++) app.change()
  assert.equal(app.allocations.value - before, 0, 'allocations for 10 changes of a mesh with 100,000 vertices')
  console.log('10 changes of a mesh with 100,000 vertices: 0 allocations')
}

// AC-5, GPU side: a frame writes the vertex buffer of the changed mesh once, and makes no buffer. ThreeBlood keeps
// position and normal in one buffer, 24 bytes a vertex. For a material without normals it keeps only positions, 12 bytes.
async function uploads(shader, size) {
  const root = mkdtempSync(join(tmpdir(), 'ua008-web-'))
  try {
    cpSync('test/mesh/upload', join(root, 'app'), { recursive: true })
    for (const [file, text] of [['project.json', '{ "scaffold": 1 }\n'], ['AGENTS.md', ''], ['CLAUDE.md', '']]) writeFileSync(join(root, 'app', file), text)
    const main = join(root, 'app/main.blood'), source = readFileSync(main, 'utf8')
    assert.ok(source.includes('"Unlit/Color"'))
    writeFileSync(main, source.replace('"Unlit/Color"', JSON.stringify(shader)))
    execFileSync(resolve('tools/web/build'), [join(root, 'app')], { cwd: root, stdio: 'inherit' })
    await browser(join(root, 'dist'), async page => {
      await ready(page)
      for (let i = 0; i < 5; i++) await page.evaluate(time => window.tick(time), i * 16)
      const frames = []
      for (let i = 5; i < 15; i++) {
        frames.push(await page.evaluate(time => {
          const { uploadBytes, buffers } = window.stats
          window.tick(time)
          return { bytes: window.stats.uploadBytes - uploadBytes, buffers: window.stats.buffers - buffers }
        }, i * 16))
      }
      const vertices = 100000 * size
      for (const f of frames) {
        assert.ok(f.bytes >= vertices && f.bytes < vertices + 4096, `${shader}: a frame uploads ${f.bytes} bytes for ${vertices} of vertices`)
        assert.equal(f.buffers, 0)
      }
      console.log(`${shader}: a frame uploads ${frames[0].bytes} bytes: ${vertices} of vertices once, no new buffer`)
    }, hook)
  } finally { rmSync(root, { recursive: true, force: true }) }
}

export function compare(module, name, golden) {
  const app = new WebAssembly.Instance(module).exports
  app.__wasm_call_ctors?.()
  const at = Number(app[name]())
  // The count of the numbers is in front of them.
  const count = new Float64Array(app.memory.buffer, at - 8, 1)[0]
  const writes = []
  for (const v of new Float64Array(app.memory.buffer, at, count)) v === MARK ? writes.push([]) : writes.at(-1).push(v)
  assert.equal(writes.length, Object.keys(golden).length, `${name}: the two sides write a different number of results`)
  const failures = []
  let values = 0
  if (process.env.MESH_DUMP) console.log(name, JSON.stringify(writes[Object.keys(golden).indexOf(process.env.MESH_DUMP)]?.map(x => +x.toFixed(3))), JSON.stringify(flat(golden[process.env.MESH_DUMP] ?? 0).map(x => +x.toFixed(3))))
  Object.entries(golden).forEach(([key, unity], k) => {
    const want = flat(unity), got = writes[k] ?? []
    values += want.length
    const bad = want.findIndex((v, i) => name === 'meshBuffers' ? got[i] !== v : !same(got[i], v))
    if (bad >= 0 || got.length !== want.length) failures.push(`${key}: value ${bad}, Unity ${want[bad]}, got ${got[bad]} (${got.length}/${want.length}) near ${got.slice(Math.max(0, bad - 4), bad + 4).map(x => +x.toFixed(4))} want ${want.slice(Math.max(0, bad - 4), bad + 4).map(x => +x.toFixed(4))}`)
  })
  console.log(failures.slice(0, 30).join('\n'))
  assert.equal(failures.length, 0, `${failures.length} of ${Object.keys(golden).length} results of ${name} differ from Unity`)
  console.log(`${name}: ${Object.keys(golden).length} of ${Object.keys(golden).length} results, ${values} values equal to Unity`)
}

async function data() {
  const bytes = build(), module = new WebAssembly.Module(bytes)
  allocates(bytes)
  compare(module, 'meshBuffers', JSON.parse(readFileSync('test/golden/mesh/buffers/values.json', 'utf8')))
  await uploads('Unlit/Color', 12)
  await uploads('Standard', 24)
  compare(module, 'meshes', JSON.parse(readFileSync('test/golden/mesh/values.json', 'utf8')))
  compare(module, 'lines', JSON.parse(readFileSync('test/golden/mesh/lines/values.json', 'utf8')))
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const part = process.argv[2]
  const parts = { clones, holders, crowd, loaded, data, levels }
  if (part === undefined) { await levels(); await data() }
  else {
    assert.ok(parts[part], 'unknown part: ' + part)
    await parts[part]()
  }
}
