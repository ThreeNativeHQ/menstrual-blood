// Mesh levels (PRD-042) in the browser: the draws, the triangles and the vertex memory of each frame.
// test/mesh.mjs runs clones, holders, crowd and loaded as parts, and levels as all four.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { browser } from '../reference/browser.mjs'
import { hook, ready } from '../reference/gpu.mjs'

// window.gpu: the draws and triangles so far, the bytes of the vertex buffers that live now, and the WebGPU errors.
// window.live(): the count and the bytes of all buffers that live now.
// window.sizes(): the size of each of these buffers.
export function count(page) {
    return page.addInitScript(() => {
        const live = new Map()
        const all = new Map()
        window.gpu = { draws: 0, triangles: 0, vertexBytes: 0, errors: [] }
        window.sizes = () => [...live.values()]
        window.live = () => [all.size, [...all.values()].reduce((a, b) => a + b, 0)]
        if (!window.GPUDevice) return
        const request = GPUAdapter.prototype.requestDevice
        GPUAdapter.prototype.requestDevice = async function (d) {
            const device = await request.call(this, d)
            device.addEventListener('uncapturederror', e => window.gpu.errors.push(e.error.message))
            return device
        }
        const make = GPUDevice.prototype.createBuffer
        GPUDevice.prototype.createBuffer = function (d) {
            const buffer = make.call(this, d)
            all.set(buffer, d.size)
            // A buffer that a compute pass can write is not a vertex copy of a mesh.
            if (d.usage & GPUBufferUsage.VERTEX && !(d.usage & GPUBufferUsage.STORAGE)) {
                live.set(buffer, d.size)
                window.gpu.vertexBytes += d.size
            }
            return buffer
        }
        const destroy = GPUBuffer.prototype.destroy
        GPUBuffer.prototype.destroy = function () {
            window.gpu.vertexBytes -= live.get(this) ?? 0
            live.delete(this)
            all.delete(this)
            return destroy.call(this)
        }
        for (const type of [GPURenderPassEncoder, GPURenderBundleEncoder]) for (const name of ['draw', 'drawIndexed']) {
            const real = type.prototype[name]
            type.prototype[name] = function (n, instances = 1, ...rest) {
                window.gpu.draws++
                window.gpu.triangles += (n / 3) * instances
                return real.call(this, n, instances, ...rest)
            }
        }
    })
}

// One frame of the game for each call: what that frame drew.
export function frames(page) {
    let frame = 0
    return async () => {
        const at = ++frame * 16
        return page.evaluate(async time => {
            const { draws, triangles } = window.gpu
            await window.tick(time)
            return { draws: window.gpu.draws - draws, triangles: window.gpu.triangles - triangles, vertexBytes: window.gpu.vertexBytes }
        }, at)
    }
}

// The triangles of the three levels of the sphere of test/mesh/levels/.
const FULL = 64 * 128 * 2, QUARTER = FULL / 16
// The vertex buffer of each level. The material has no light, so ThreeBlood keeps only the position: 12 bytes for each vertex.
const LEVELS = [65 * 129, 33 * 65, 17 * 33].map(v => v * 12)

export async function crowd() {
    const root = mkdtempSync(join(tmpdir(), 'ua042-crowd-'))
    try {
        execFileSync(resolve('tools/web/build'), [resolve('test/mesh/levels')], { cwd: root, stdio: 'inherit' })
        await browser(join(root, 'dist'), async page => {
            await ready(page)
            const frame = frames(page)
            let at = 0
            // The last frame before the step of frame `n` of the game.
            const before = async n => { let last; while (at < n - 1) { last = await frame(); at++ } return last }
            const empty = await before(4)
            const one = await before(9)
            const buffers = async () => { const sizes = await page.evaluate(() => window.sizes()); return LEVELS.map(n => sizes.filter(s => s === n).length) }
            assert.deepEqual(await buffers(), [1, 0, 0], 'one copy has the vertex buffer of the mesh')
            const many = await before(15)
            // Each level one time. Level 0 is the vertex buffer of the mesh, which the one copy has already.
            assert.deepEqual(await buffers(), [1, 1, 1], 'each level one time')
            const first = one.vertexBytes - empty.vertexBytes, all = many.vertexBytes - one.vertexBytes
            // The frame without a mesh has the draws of the output pass.
            const draws = d => d.draws - empty.draws
            const triangles = d => d.triangles - empty.triangles
            console.log(`one copy: ${first} bytes of vertices; 500 copies with 3 levels: ${draws(many)} draws, ${triangles(many)} triangles, ${all} bytes more`)
            assert.ok(first > 0, 'the one copy has no vertex buffer')
            assert.equal(draws(many), 3, 'one draw for each level')
            // The one copy has the same mesh, so this is each vertex buffer of the model: mesh, levels and instance matrices.
            assert.ok(first + all <= 2 * first, `the model needs ${first + all} bytes with 500 copies, ${first} with one copy`)
            assert.ok(triangles(many) < 500 * FULL / 2, `${triangles(many)} triangles: the far copies draw all of theirs`)
            const full = await before(20)
            assert.deepEqual([draws(full), triangles(full)], [1, 500 * FULL], 'forceMeshLod 0')
            const coarse = await before(25)
            assert.deepEqual([draws(coarse), triangles(coarse)], [1, 500 * QUARTER], 'forceMeshLod 2')
            assert.equal(triangles(await before(30)), 0, 'the levels keep the old vertices')
            const back = await before(35)
            assert.deepEqual([draws(back), triangles(back)], [3, triangles(many)], 'the vertices come back')
            const cut = await before(40)
            assert.deepEqual([draws(cut), triangles(cut)], [1, 500 * FULL / 2], 'the levels keep the old triangles')
            const plain = await before(45)
            console.log(`500 copies without instancing: ${draws(plain)} draws`)
            assert.equal(triangles(plain), triangles(many), 'without instancing')
            assert.ok(draws(plain) < 50, `${draws(plain)} draws without instancing`)
            const gone = await before(50)
            // The instance matrix buffers of Unity instancing stay. The geometry of each level goes.
            assert.ok(gone.vertexBytes < many.vertexBytes)
            const kept = await buffers()
            assert.deepEqual(kept, [1, 0, 0], `the levels stay after the last renderer: ${kept}`)
            console.log(`after the last copy: buffers of the vertices of each level: ${kept}`)
            const two = await before(56)
            assert.equal(triangles(two), FULL + QUARTER, 'two cameras with two levels')
            assert.equal(triangles(await before(61)), FULL / 2, 'a level 0 of half the sphere')
            // The three lists of the index buffer: level 1 is a quarter of the full one, level 2 a sixteenth.
            assert.equal(triangles(await before(66)), FULL + FULL / 4 + QUARTER, 'a level that is the whole index list draws all of it')
            // 300 copies: a pass looks at a quarter of them, so a level is at most 3 frames late after a small step.
            const read = async n => triangles(await before(n + 1))
            for (const step of [72, 84]) {
                const first = await read(step), late = await read(step + 3), all = await read(step + 8)
                console.log(`300 copies, a step of the camera: ${first} triangles in its frame, ${late} after 3 frames, ${all} after a pass over all`)
                assert.ok(first > all, 'the first frame of a step looks at all copies, not at a part')
                assert.equal(late, all, 'a level is more than 3 frames late')
            }
            const jump = await read(96)
            assert.equal(jump, await read(100), 'a cut of the camera leaves a level late')
            assert.equal(await read(104), 300 * FULL, 'forceMeshLod 0 leaves a level late')
            // A copy that appears waits for its turn with level 0, not with every index list of the mesh.
            assert.equal(await read(112), 4 * FULL, 'a copy that appears draws more than its full mesh')
            assert.equal(await read(124), 1, 'level 0 of the square is one triangle')
            assert.equal(await read(126), 2, 'lodCount 1 keeps the draw range of the old level 0')
            const written = { 'lodCount 2': [132, QUARTER * 4], 'MeshFilter.mesh': [138, QUARTER * 4], MarkModified: [144, QUARTER * 4], 'DrawMesh alone': [150, FULL] }
            for (const entry of Object.values(written)) entry.push(await read(entry[0]))
            for (const [what, [, want, drew]] of Object.entries(written)) console.log(`${what}: ${drew} triangles, ${want} expected`)
            for (const [what, [, want, drew]] of Object.entries(written)) assert.equal(drew, want, `${what} loses a level`)
            // Two cameras want two levels of one instanced copy, so each of them moves it to another group.
            const alive = async n => { await before(n + 1); return page.evaluate(() => window.live()) }
            const early = await alive(166), late = await alive(216)
            console.log(`two cameras, one instanced copy: ${early} buffers and bytes after 10 frames, ${late} after 60`)
            assert.equal(triangles(await before(218)), FULL + QUARTER, 'each camera has its level')
            assert.deepEqual(late, early, 'an instance buffer stays in each frame')
            // Now each frame also writes the mesh: new level geometries and a new index list, with two cameras.
            const written10 = await alive(230), written60 = await alive(280)
            console.log(`two cameras, a write in each frame: ${written10} buffers and bytes after 10 writes, ${written60} after 60`)
            assert.deepEqual(written60, written10, 'a buffer stays after a write of the mesh')
            await page.waitForTimeout(200)
            assert.deepEqual(await page.evaluate(() => window.gpu.errors.slice(0, 3)), [], 'the browser reports a WebGPU error')
            assert.equal(await page.locator('p').textContent(), '')
        }, async page => { await hook(page); await count(page) })
        // The Linux player runs the same frames, with the disposals of each step.
        execFileSync(resolve('tools/native/build'), [resolve('test/mesh/levels'), join(root, 'linux')], { stdio: 'inherit' })
        const player = spawnSync(join(root, 'linux/threeblood-host'), [], {
            env: { ...process.env, XDG_CONFIG_HOME: join(root, 'config'), STRESS_MODE: 'capture', STRESS_FRAMES: '280', STRESS_STEP: '16', STRESS_OUT: join(root, 'last.png') },
            timeout: 120000, encoding: 'utf8',
        })
        const log = player.stdout + player.stderr
        console.log(`the Linux player ran 280 frames: ${log.split('\n').length} lines of log`)
        assert.equal(player.status, 0, log)
        assert.doesNotMatch(log, /validation|destroyed|uncaptured/i)
    } finally { rmSync(root, { recursive: true, force: true }) }
}

// A PNG of 8 by 8 squares in two colors.
function checker(size = 256) {
    const raw = Buffer.alloc((size * 3 + 1) * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const light = ((x * 8 / size | 0) + (y * 8 / size | 0)) % 2
        raw.set(light ? [235, 220, 180] : [50, 70, 120], y * (size * 3 + 1) + 1 + x * 3)
    }
    const chunk = (name, data) => {
        const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8)
        out.writeUInt32BE(data.length, 0)
        body.copy(out, 4)
        out.writeUInt32BE(crc32(body), body.length + 4)
        return out
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(size, 0)
    head.writeUInt32BE(size, 4)
    head.set([8, 2], 8)
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

// A bumpy sphere of 40,960 triangles as a .glb file, with vertex colors or with a texture.
const RINGS = 128, SEGMENTS = 160
export function bumpy(textured) {
    const positions = [], uv = [], colors = [], indices = []
    for (let r = 0; r <= RINGS; r++) for (let s = 0; s <= SEGMENTS; s++) {
        const a = Math.PI * r / RINGS, b = 2 * Math.PI * (s % SEGMENTS) / SEGMENTS
        const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]
        // Large bumps, and fine ones that a level with half the triangles changes by more than half a pixel up close.
        const radius = 1 + 0.08 * Math.sin(5 * d[0]) * Math.sin(5 * d[1] + 1) * Math.sin(5 * d[2] + 2)
            + 0.015 * Math.sin(24 * d[0]) * Math.sin(24 * d[1]) * Math.sin(24 * d[2])
        positions.push(...d.map(v => v * radius))
        uv.push(s / SEGMENTS, r / RINGS)
        colors.push(...d.map(v => 0.5 + 0.45 * v))
    }
    for (let r = 0; r < RINGS; r++) for (let s = 0; s < SEGMENTS; s++) {
        const at = r * (SEGMENTS + 1) + s, below = at + SEGMENTS + 1
        // The first and the last ring are one point: one triangle for each segment.
        if (r > 0) indices.push(at, at + 1, below)
        if (r < RINGS - 1) indices.push(at + 1, below + 1, below)
    }
    // Smooth normals, equal at the seam and at the poles.
    const sums = new Map(), key = v => positions.slice(v * 3, v * 3 + 3).map(x => x.toFixed(6)).join()
    for (let t = 0; t < indices.length; t += 3) {
        const [p, q, w] = [0, 1, 2].map(c => positions.slice(indices[t + c] * 3, indices[t + c] * 3 + 3))
        const u = q.map((x, k) => x - p[k]), v = w.map((x, k) => x - p[k])
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        for (let c = 0; c < 3; c++) {
            const at = key(indices[t + c])
            sums.set(at, (sums.get(at) ?? [0, 0, 0]).map((x, k) => x + n[k]))
        }
    }
    const normals = []
    for (let v = 0; v < positions.length / 3; v++) {
        const n = sums.get(key(v)) ?? [0, 1, 0], length = Math.hypot(...n) || 1
        normals.push(...n.map(x => x / length))
    }
    const parts = [], views = [], accessors = []
    let length = 0
    const view = bytes => {
        views.push({ buffer: 0, byteOffset: length, byteLength: bytes.length })
        parts.push(bytes, Buffer.alloc((4 - bytes.length % 4) % 4))
        length += bytes.length + (4 - bytes.length % 4) % 4
        return views.length - 1
    }
    const add = (values, type, size, extra = {}) => {
        const array = type === 5123 ? new Uint16Array(values) : new Float32Array(values)
        accessors.push({ bufferView: view(Buffer.from(array.buffer)), componentType: type, count: values.length / size, type: ['', 'SCALAR', 'VEC2', 'VEC3'][size], ...extra })
        return accessors.length - 1
    }
    const reach = f => [0, 1, 2].map(k => positions.reduce((best, x, i) => i % 3 === k ? f(best, x) : best, f === Math.min ? Infinity : -Infinity))
    const attributes = { POSITION: add(positions, 5126, 3, { min: reach(Math.min), max: reach(Math.max) }), NORMAL: add(normals, 5126, 3) }
    if (textured) attributes.TEXCOORD_0 = add(uv, 5126, 2)
    else attributes.COLOR_0 = add(colors, 5126, 3)
    const primitive = { attributes, indices: add(indices, 5123, 1), material: 0 }
    const material = { pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.8, ...textured ? { baseColorTexture: { index: 0 } } : {} } }
    const json = {
        asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Bumpy' }],
        meshes: [{ primitives: [primitive] }], materials: [material], accessors,
    }
    if (textured) {
        json.images = [{ bufferView: view(checker()), mimeType: 'image/png' }]
        json.textures = [{ source: 0 }]
    }
    json.bufferViews = views
    json.buffers = [{ byteLength: length }]
    const text = Buffer.from(JSON.stringify(json))
    const head = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)])
    const bin = Buffer.concat(parts)
    const out = Buffer.alloc(12 + 8 + head.length + 8 + bin.length)
    out.write('glTF', 0)
    out.writeUInt32LE(2, 4)
    out.writeUInt32LE(out.length, 8)
    out.writeUInt32LE(head.length, 12)
    out.write('JSON', 16)
    head.copy(out, 20)
    out.writeUInt32LE(bin.length, 20 + head.length)
    out.writeUInt32LE(0x004e4942, 24 + head.length)
    bin.copy(out, 28 + head.length)
    return out
}

// The red, green and blue of each pixel of a PNG file with 8 bits a channel.
export function pixels(d) {
    const width = d.readUInt32BE(16), height = d.readUInt32BE(20), n = d[25] === 6 ? 4 : 3, line = width * n, data = []
    for (let at = 8; at < d.length; at += 12 + d.readUInt32BE(at)) if (d.toString('ascii', at + 4, at + 8) === 'IDAT') data.push(d.subarray(at + 8, at + 8 + d.readUInt32BE(at)))
    const raw = inflateSync(Buffer.concat(data)), rows = Buffer.alloc(line * height)
    for (let y = 0; y < height; y++) for (let x = 0; x < line; x++) {
        const a = x >= n ? rows[y * line + x - n] : 0, b = y ? rows[(y - 1) * line + x] : 0, c = x >= n && y ? rows[(y - 1) * line + x - n] : 0, p = a + b - c
        const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c
        rows[y * line + x] = raw[y * (line + 1) + 1 + x] + [0, a, b, (a + b) >> 1, paeth][raw[y * (line + 1)]]
    }
    return { width, height, n, rows }
}

// The share of pixels within 8 levels: of the whole picture, and of the box of the model in the full picture.
export function compare(level, full) {
    const a = pixels(level), b = pixels(full)
    assert.deepEqual([a.width, a.height], [b.width, b.height])
    const differs = (x, i, y, j) => Math.max(...[0, 1, 2].map(c => Math.abs(x.rows[i * x.n + c] - y.rows[j * y.n + c])))
    let left = b.width, right = -1, top = b.height, bottom = -1
    for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) if (differs(b, y * b.width + x, b, 0) > 8) {
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
    let off = 0, inside = 0
    for (let i = 0; i < a.width * a.height; i++) {
        if (differs(a, i, b, i) <= 8) continue
        off++
        const x = i % a.width, y = i / a.width | 0
        if (x >= left && x <= right && y >= top && y <= bottom) inside++
    }
    const size = right < 0 ? [0, 0] : [right - left + 1, bottom - top + 1]
    return { picture: 1 - off / (a.width * a.height), box: 1 - inside / (size[0] * size[1] || 1), size }
}

const TRIANGLES = 2 * SEGMENTS * (RINGS - 1)

export async function loaded() {
    const root = mkdtempSync(join(tmpdir(), 'ua042-loaded-'))
    try {
        const app = join(root, 'loaded')
        cpSync('test/mesh/loaded', app, { recursive: true })
        // The copy is outside the repository, so the builds need the files of the project.
        execFileSync(resolve('tools/cli/engine'), ['init'], { cwd: app, stdio: 'ignore' })
        mkdirSync(join(app, 'assets/Resources/models'), { recursive: true })
        writeFileSync(join(app, 'assets/Resources/models/tinted.glb'), bumpy(false))
        writeFileSync(join(app, 'assets/Resources/models/checked.glb'), bumpy(true))
        execFileSync(resolve('tools/web/build'), [app], { cwd: root, stdio: 'inherit' })
        execFileSync(resolve('tools/native/build'), [app, join(root, 'linux')], { stdio: 'inherit' })
        const shots = process.env.MESH_SHOTS
        if (shots) mkdirSync(shots, { recursive: true })
        const save = (name, png) => { if (shots) writeFileSync(join(shots, name + '.png'), png) }
        const scenes = [], meshes = []
        const results = []
        const check = (where, scene, got) => {
            const name = `${where} ${scene.model ? 'checked' : 'tinted'} level ${scene.level} (${got.size[0]}x${got.size[1]} px): ${(100 * got.picture).toFixed(3)}% of the picture, ${(100 * got.box).toFixed(2)}% of the box of the model within 8 levels`
            console.log(name)
            // The levels that start far away show the model on a few pixels, or on none: the near ones must show it.
            if (scene.level <= 4) assert.ok(got.size[1] > 20, `no model in the picture: ${name}`)
            results.push({ name, ...got })
        }
        await browser(join(root, 'dist'), async page => {
            await ready(page)
            const frame = frames(page)
            let at = 0, last
            const until = async n => { while (at < n) { last = await frame(); at++; await page.waitForTimeout(at < 10 ? 100 : 0) } return last }
            // The frames before the first scene draw no model: what they draw is the output pass.
            const base = Math.round((await until(8)).triangles)
            assert.deepEqual(meshes, [0, 1].map(m => `mesh ${m} lodCount 1 triangles ${TRIANGLES * 3} vertices ${(RINGS + 1) * (SEGMENTS + 1)}`), 'scripts see the mesh of the file')
            assert.ok(scenes.length > 4, 'no level was made')
            const pictures = []
            for (const [i, scene] of scenes.entries()) {
                // The first frame of the scene moves the object, and the picture of the second one is taken.
                // A step changes its object in the second frame of the scene, after the object drew a level.
                const drew = await until(10 + i * 3 + (['gone', 'orphan', 'batched', 'cloned'].includes(scene.kind) ? 2 : 1))
                const shot = await page.locator('canvas').screenshot()
                save(`browser-${scene.model ? 'checked' : 'tinted'}-${scene.kind}-${scene.level}`, shot)
                pictures[i] = { shot, triangles: Math.round(drew.triangles), sizes: await page.evaluate(() => window.sizes()) }
            }
            for (const [i, scene] of scenes.entries()) if (['gone', 'orphan', 'batched', 'cloned'].includes(scene.kind)) console.log(`${scene.kind}: ${pictures[i].triangles - base} of ${TRIANGLES} triangles`)
            for (const [i, scene] of scenes.entries()) {
                const triangles = pictures[i].triangles - base
                if (scene.kind === 'full') assert.equal(triangles, TRIANGLES, 'a model that fills the screen draws all its triangles (AC-1)')
                if (scene.kind === 'eighth') {
                    assert.ok(triangles <= TRIANGLES / 4, `${triangles} of ${TRIANGLES} triangles at an eighth of the screen height (AC-1)`)
                    console.log(`${scene.model ? 'checked' : 'tinted'} at an eighth of the screen height: ${triangles} of ${TRIANGLES} triangles`)
                }
                if (scene.kind === 'buffered') assert.equal(triangles, TRIANGLES, 'a mesh that gave its vertex buffer to a script draws all its triangles')
                if (scene.kind === 'again') assert.ok(triangles > 0 && triangles < TRIANGLES, `a level before the mesh is cleared: ${triangles}`)
                if (scene.kind === 'cleared') assert.equal(triangles, 0, 'a filter without a mesh draws nothing')
                if (scene.kind === 'destroyed') {
                    assert.equal(triangles, 0)
                    // The two whole meshes stay with their prefabs: position and normal, and the color or the uv.
                    const vertices = (RINGS + 1) * (SEGMENTS + 1)
                    const kept = pictures[i].sizes.filter(n => n > 64).sort((a, b) => a - b)
                    assert.deepEqual(kept, [8, 12, 24, 24].map(n => n * vertices), 'the levels stay after the last instance, while the prefab has none on the screen')
                }
                if (scene.kind === 'reborn') assert.ok(triangles > 0 && triangles < TRIANGLES, `a new instance has levels again: ${triangles}`)
                if (scene.kind === 'gone') assert.ok(triangles > 0 && triangles < TRIANGLES, `the game stopped at an object that is destroyed before its first render: ${triangles}`)
                if (scene.kind === 'orphan') assert.equal(triangles, TRIANGLES, 'a clone without a MeshFilter draws a level')
                if (scene.kind === 'batched') assert.equal(triangles, 2 * TRIANGLES, 'a static batch copies a level')
                if (scene.kind === 'cloned') assert.equal(triangles, TRIANGLES, 'a clone keeps a level that is disposed')
                if (scene.kind === 'level') {
                    assert.ok(triangles < TRIANGLES, `level ${scene.level} draws ${triangles}`)
                    assert.equal(pictures[i + 1].triangles - base, TRIANGLES, 'forceMeshLod 0 draws the full mesh')
                    check('browser', scene, compare(pictures[i].shot, pictures[i + 1].shot))
                }
            }
            assert.equal(await page.locator('p').textContent(), '')
        }, async page => {
            await page.setViewportSize({ width: 1280, height: 720 })
            page.on('console', m => {
                const text = m.text()
                const scene = text.match(/scene (\d+) model (\d) (full|eighth|level|forced|buffered|again|cleared|destroyed|reborn|gone|orphan|batched|cloned) ?(\d*)/)
                if (scene) scenes[+scene[1]] = { model: +scene[2], kind: scene[3], level: +scene[4] }
                if (text.includes('lodCount')) meshes.push(text.slice(text.indexOf('mesh ')))
                if (/scene|mesh/.test(text)) console.log(text)
            })
            await hook(page)
            await count(page)
        })
        // The same pictures on Linux: one run of the player for each, at the middle frame of the scene.
        const shot = i => {
            const png = join(root, `scene-${i}.png`)
            execFileSync(join(root, 'linux/threeblood-host'), [], {
                env: { ...process.env, XDG_CONFIG_HOME: join(root, 'config'), STRESS_MODE: 'capture', STRESS_FRAMES: String(11 + i * 3), STRESS_STEP: '16', STRESS_OUT: png },
                timeout: 60000, stdio: 'ignore',
            })
            return readFileSync(png)
        }
        for (const [i, scene] of scenes.entries()) {
            if (scene.kind !== 'level') continue
            const level = shot(i), full = shot(i + 1)
            save(`linux-${scene.model ? 'checked' : 'tinted'}-level-${scene.level}`, level)
            save(`linux-${scene.model ? 'checked' : 'tinted'}-forced-${scene.level}`, full)
            check('Linux', scene, compare(level, full))
        }
        const worst = results.reduce((a, b) => a.picture < b.picture ? a : b)
        assert.ok(worst.picture >= 0.995, worst.name)
    } finally { rmSync(root, { recursive: true, force: true }) }
}

// A node without geometry is a group: neither copyTree nor the level pass reads one.
export async function clones() {
    const root = mkdtempSync(join(tmpdir(), 'ua042-clones-'))
    try {
        const app = join(root, 'clones')
        cpSync('test/mesh/clones', app, { recursive: true })
        execFileSync(resolve('tools/cli/engine'), ['init'], { cwd: app, stdio: 'ignore' })
        mkdirSync(join(app, 'assets/Resources/models'), { recursive: true })
        cpSync('.tools/threeblood/examples/stress/assets/mannequin.glb', join(app, 'assets/Resources/models/mannequin.glb'))
        writeFileSync(join(app, 'assets/Resources/models/bumpy.glb'), bumpy(false))
        execFileSync(resolve('tools/web/build'), [app], { cwd: root, stdio: 'inherit' })
        const logs = []
        await browser(join(root, 'dist'), async page => {
            await ready(page)
            const frame = frames(page)
            let at = 0, last
            const until = async n => { while (at < n) { last = await frame(); at++; await page.waitForTimeout(at < 12 ? 100 : 0) } return Math.round(last.triangles) }
            const drawn = [await until(3), await until(9), await until(14), await until(19)]
            await until(36)
            const text = await page.locator('p').textContent()
            console.log(`clones: ${drawn.join(', ')} triangles, logs: ${logs.join(', ')}, error text: '${text}'`)
            assert.equal(text, '')
            // Two entries for each character: the two skinned meshes of the model have levels.
            assert.deepEqual(logs, ['character clone made', 'tracked 4', 'sprite clone made', 'tracked 6', 'tracked 4', 'levels pass done'])
            // The clone of a loaded character draws nothing, before PRD-042 too: this part only checks that the app goes on.
            assert.ok(drawn[1] > drawn[0] && drawn[3] >= drawn[2] + 4, `the character, then the sprite and its clone: ${drawn.join(', ')}`)
            // The level check is skipped while nothing moves: each character alone, the others stay.
            const t104 = await until(104), t110 = await until(110)
            const alone = {}
            for (const [name, n] of Object.entries({ near: 115, mover: 120, grower: 125, big: 130, hidden: 135, far: 140 })) alone[name] = t110 - await until(n)
            console.log(`clones: near ${alone.near}, mover ${alone.mover}, grower ${alone.grower}, big ${alone.big}, hidden ${alone.hidden}, far ${alone.far} triangles; ${t104} at frame 104, ${t110} at frame 110`)
            assert.ok(alone.near > 0 && alone.big > 0 && alone.far > 0, `each character draws triangles: ${JSON.stringify(alone)}`)
            assert.equal(alone.mover, alone.near, 'a character that moves slowly from 3 units to 2 units has the level of one at 2 units')
            assert.equal(alone.grower, alone.big, 'a character that grows two times in place has the level of its new size')
            assert.equal(alone.hidden, alone.far, 'a character that appears has the level of its place')
            assert.equal(t104, t110, 'the level of the grown and of the shown character is there within 4 frames')
            assert.deepEqual(await page.evaluate(() => window.gpu.errors.slice(0, 3)), [])
        }, async page => {
            page.on('console', m => { if (/clone made|^tracked|pass done/.test(m.text())) logs.push(m.text()) })
            await hook(page)
            await count(page)
        })
    } finally { rmSync(root, { recursive: true, force: true }) }
}

// The rows of test/mesh/holders/main.blood: each way in which a node can keep a level that the level pass does not
// reach. No row may stop the app after the mesh changes and one object is cloned. `draws`: the clone must be drawn.
const HOLDERS = [
    ['static batch', true], ['instance group', true], ['a node that leaves its group', true], ['inactive object', true],
    ['disabled renderer', false], ['destroyed renderer', false], ['destroyed filter', false], ['DontDestroyOnLoad and an unload', true],
    ['camera off', true], ['no camera', true], ['two cameras', true], ['DrawMesh, MeshCollider, second filter', true],
    ['mesh.Clear', false], ['destroyed filter of a static batch', false],
]
export async function holders() {
    const root = mkdtempSync(join(tmpdir(), 'ua042-holders-'))
    try {
        const app = join(root, 'holders')
        cpSync('test/mesh/holders', app, { recursive: true })
        execFileSync(resolve('tools/cli/engine'), ['init'], { cwd: app, stdio: 'ignore' })
        mkdirSync(join(app, 'assets/Resources/models'), { recursive: true })
        writeFileSync(join(app, 'assets/Resources/models/bumpy.glb'), bumpy(false))
        execFileSync(resolve('tools/web/build'), [app], { cwd: root, stdio: 'inherit' })
        const failed = []
        let logs = []
        await browser(join(root, 'dist'), async page => {
            const runs = [false, true].flatMap(imported => HOLDERS.map(([name, draws], row) => ({ imported, name, draws, row })))
            for (const [i, { imported, name, draws, row }] of runs.entries()) {
                if (i > 0) await page.reload()
                logs = []
                await ready(page)
                const frame = frames(page)
                for (let i = 0; i < 4; i++) { await frame(); await page.waitForTimeout(60) }
                if (imported) await page.keyboard.down('Space')
                await page.keyboard.down(String.fromCharCode(97 + row))
                let before = 0, last = 0
                for (let i = 0; i < 40 && !logs.includes('row done'); i++) {
                    const cloned = logs.includes('row cloned')
                    last = Math.round((await frame()).triangles)
                    if (!cloned && !logs.includes('row cloned')) before = last
                    await page.waitForTimeout(20)
                }
                await page.keyboard.up(String.fromCharCode(97 + row))
                if (imported) await page.keyboard.up('Space')
                await page.waitForTimeout(100)
                const text = await page.locator('p').textContent()
                const errors = await page.evaluate(() => window.gpu.errors.slice(0, 2))
                const good = text === '' && errors.length === 0 && logs.includes('row done') && (!draws || last > before)
                console.log(`holder ${row} ${name}, ${imported ? 'imported mesh' : 'SetLods'}: ${good ? 'ok' : 'FAILED'}, ${before} triangles before the clone, ${last} at the end${text ? `, error text '${text}'` : ''}${errors.length ? `, WebGPU '${errors[0].slice(0, 120)}'` : ''}`)
                if (!good) failed.push(`${name} (${imported ? 'imported mesh' : 'SetLods'})`)
            }
        }, async page => {
            page.on('console', m => { if (m.text().startsWith('row ')) logs.push(m.text()) })
            await hook(page)
            await count(page)
        })
        assert.deepEqual(failed, [], 'a node keeps a level that is disposed')
    } finally { rmSync(root, { recursive: true, force: true }) }
}

export async function levels() { await clones(); await holders(); await crowd(); await loaded() }
