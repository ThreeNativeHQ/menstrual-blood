// Levels of a skinned model (PRD-042): the triangles and the pictures at eight moments of its clips.
// test/animation.mjs runs steps and pictures as parts, and levels as both.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { browser } from '../reference/browser.mjs'
import { hook, ready } from '../reference/gpu.mjs'
import { bumpy, compare, count, frames } from '../mesh/levels.mjs'

const model = '.tools/threeblood/examples/stress/assets/mannequin.glb'
const TRIANGLES = 5732 + 8012

// The distance of each of the four poses of the simplifier from each moment of the app, in seconds of clip time.
function moments() {
    const data = readFileSync(model), json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
    const clips = json.animations.map(a => ({ name: a.name, length: Math.max(...a.samplers.map(s => json.accessors[s.input].max[0])) }))
    const total = clips.reduce((sum, c) => sum + c.length, 0)
    const poses = [0, 1, 2, 3].map(k => {
        let at = (k + 0.5) / 4 * total
        for (const c of clips) { if (at < c.length) return [c.name, at]; at -= c.length }
    })
    const app = readFileSync('test/animation/levels/main.blood', 'utf8')
    const names = [...app.match(/let clips: Vec<str> = \[(.*)\]/)[1].matchAll(/"(\w+)"/g)].map(m => m[1])
    const times = app.match(/let times: Vec<f32> = \[(.*)\]/)[1].split(',').map(parseFloat)
    assert.equal(names.length, 8)
    for (const [i, name] of names.entries()) {
        const at = times[i] * clips.find(c => c.name === name).length
        for (const [clip, pose] of poses) assert.ok(clip !== name || Math.abs(pose - at) > 0.05, `moment ${i} is a pose of the simplifier`)
    }
}

export async function levels() { await steps(); await pictures() }

export async function pictures() {
    moments()
    const root = mkdtempSync(join(tmpdir(), 'ua042-skinned-'))
    try {
        const app = join(root, 'levels')
        cpSync('test/animation/levels', app, { recursive: true })
        // The copy is outside the repository, so the builds need the files of the project.
        execFileSync(resolve('tools/cli/engine'), ['init'], { cwd: app, stdio: 'ignore' })
        mkdirSync(join(app, 'assets/Resources/models'), { recursive: true })
        copyFileSync(model, join(app, 'assets/Resources/models/mannequin.glb'))
        execFileSync(resolve('tools/web/build'), [app], { cwd: root, stdio: 'inherit' })
        execFileSync(resolve('tools/native/build'), [app, join(root, 'linux')], { stdio: 'inherit' })
        const shots = process.env.MESH_SHOTS
        if (shots) mkdirSync(shots, { recursive: true })
        const save = (name, png) => { if (shots) writeFileSync(join(shots, name + '.png'), png) }
        const scenes = [], lines = []
        const results = []
        const check = (where, scene, got, triangles) => {
            results.push({ ...got, where, name: `${where} moment ${scene.moment} level ${scene.level} (${got.size[0]}x${got.size[1]} px, ${triangles} triangles): ${(100 * got.picture).toFixed(3)}% of the picture, ${(100 * got.box).toFixed(2)}% of the box of the model within 8 levels` })
        }
        await browser(join(root, 'dist'), async page => {
            await ready(page)
            const frame = frames(page)
            let at = 0, last
            const until = async n => { while (at < n) { last = await frame(); at++; await page.waitForTimeout(at < 10 ? 100 : 0) } return last }
            await until(9)
            assert.ok(scenes.length > 0, `no scene: ${await page.locator('p').textContent()}`)
            const pictures = []
            let base
            for (const [i, scene] of scenes.entries()) {
                // The first frame of the scene moves the character, and the picture of the second one is taken.
                const drew = await until(10 + i * 3 + 1)
                const shot = await page.locator('canvas').screenshot()
                save(`browser-${scene.moment}-${scene.level}-${scene.kind}`, shot)
                pictures[i] = { shot, triangles: Math.round(drew.triangles) }
            }
            // The output pass has the other draws: a forced scene draws the whole model and no more.
            base = pictures[1].triangles - TRIANGLES
            for (const [i, scene] of scenes.entries()) {
                if (scene.kind !== 'level') continue
                const triangles = pictures[i].triangles - base
                assert.equal(pictures[i + 1].triangles - base, TRIANGLES, 'forceMeshLod 0 draws the full character')
                assert.ok(triangles < TRIANGLES, `scene ${i} draws ${triangles} of ${TRIANGLES} triangles`)
                check('browser', scene, compare(pictures[i].shot, pictures[i + 1].shot), triangles)
            }
            assert.equal(await page.locator('p').textContent(), '')
        }, async page => {
            await page.setViewportSize({ width: 1280, height: 720 })
            page.on('console', m => {
                const text = m.text()
                const scene = text.match(/scene (\d+) moment (\d+) (level|forced) (\d+)/)
                if (scene) scenes[+scene[1]] = { moment: +scene[2], kind: scene[3], level: +scene[4] }
                else if (/part \d/.test(text)) console.log(text)
            })
            await hook(page)
            await count(page)
        })
        // The same pictures on Linux: one run of the player for each, at the middle frame of the scene.
        const shot = i => {
            const png = join(root, `scene-${i}.png`)
            execFileSync(join(root, 'linux/threeblood-host'), [], {
                env: { ...process.env, XDG_CONFIG_HOME: join(root, 'config'), STRESS_MODE: 'capture', STRESS_FRAMES: String(11 + i * 3), STRESS_STEP: '16', STRESS_OUT: png },
                timeout: 120000, stdio: 'ignore',
            })
            return readFileSync(png)
        }
        for (const [i, scene] of scenes.entries()) {
            if (scene.kind !== 'level') continue
            const level = shot(i), full = shot(i + 1)
            save(`linux-${scene.moment}-${scene.level}`, level)
            check('linux', scene, compare(level, full), 'the same')
        }
        const lowest = where => results.filter(r => r.where === where).reduce((a, b) => b.picture < a.picture ? b : a)
        for (const r of results) console.log(r.name)
        for (const where of ['browser', 'linux']) console.log(`lowest ${lowest(where).name}`)
        for (const r of results) assert.ok(r.picture >= 0.995, `the level changes the picture: ${r.name}`)
    } finally { rmSync(root, { recursive: true, force: true }) }
}

// The bumpy sphere of the static levels as a skinned model of one bone with one blend shape.
function morphed() {
    const glb = bumpy(false), length = glb.readUInt32LE(12)
    const json = JSON.parse(glb.subarray(20, 20 + length)), bin = glb.subarray(28 + length)
    const primitive = json.meshes[0].primitives[0], count = json.accessors[primitive.attributes.POSITION].count
    const parts = [bin]
    let size = bin.length
    const add = (array, componentType, type, extra = {}) => {
        const bytes = Buffer.from(array.buffer)
        json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length })
        json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, type, count: array.length / { VEC3: 3, VEC4: 4, MAT4: 16 }[type], ...extra })
        parts.push(bytes)
        size += bytes.length
        return json.accessors.length - 1
    }
    primitive.attributes.JOINTS_0 = add(new Uint16Array(count * 4), 5123, 'VEC4')
    primitive.attributes.WEIGHTS_0 = add(Float32Array.from({ length: count * 4 }, (_, i) => i % 4 === 0 ? 1 : 0), 5126, 'VEC4')
    primitive.targets = [{ POSITION: add(Float32Array.from({ length: count * 3 }, (_, i) => i % 3 === 1 ? 0.2 : 0), 5126, 'VEC3', { min: [0, 0.2, 0], max: [0, 0.2, 0] }) }]
    json.skins = [{ joints: [1], inverseBindMatrices: add(Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 5126, 'MAT4') }]
    json.nodes = [{ mesh: 0, skin: 0, name: 'Bumpy' }, { name: 'Bone' }]
    json.scenes = [{ nodes: [0, 1] }]
    json.buffers = [{ byteLength: size }]
    const text = Buffer.from(JSON.stringify(json))
    const head = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)])
    const data = Buffer.concat(parts)
    const out = Buffer.alloc(28 + head.length + data.length)
    out.write('glTF', 0)
    out.writeUInt32LE(2, 4)
    out.writeUInt32LE(out.length, 8)
    out.writeUInt32LE(head.length, 12)
    out.write('JSON', 16)
    head.copy(out, 20)
    out.writeUInt32LE(data.length, 20 + head.length)
    out.writeUInt32LE(0x004e4942, 24 + head.length)
    data.copy(out, 28 + head.length)
    return out
}

// The steps of test/animation/steps in the browser and in the Linux player.
export async function steps() {
    const root = mkdtempSync(join(tmpdir(), 'ua042-steps-'))
    try {
        const app = join(root, 'steps')
        cpSync('test/animation/steps', app, { recursive: true })
        execFileSync(resolve('tools/cli/engine'), ['init'], { cwd: app, stdio: 'ignore' })
        mkdirSync(join(app, 'assets/Resources/models'), { recursive: true })
        copyFileSync(model, join(app, 'assets/Resources/models/mannequin.glb'))
        writeFileSync(join(app, 'assets/Resources/models/morph.glb'), morphed())
        execFileSync(resolve('tools/web/build'), [app], { cwd: root, stdio: 'inherit' })
        const meshes = []
        await browser(join(root, 'dist'), async page => {
            await ready(page)
            const frame = frames(page)
            let at = 0, last
            // What the frame `n` of the game drew.
            const read = async n => { while (at < n) { last = await frame(); at++; await page.waitForTimeout(at < 10 ? 100 : 0) } return Math.round(last.triangles) }
            const empty = await read(9)
            const drew = async n => await read(n) - empty
            const seen = {}
            seen.far = await drew(14)
            assert.ok(seen.far > 0 && seen.far < TRIANGLES / 3, `a far character draws ${seen.far} of ${TRIANGLES} triangles`)
            seen.gone = await drew(18)
            seen.inactive = await drew(22)
            seen.active = await drew(26)
            seen.read = await drew(30)
            seen.cloned = await drew(36)
            seen.marked = await drew(46)
            seen.assigned = await drew(52)
            seen.scene = await drew(58)
            seen.unloaded = await drew(64)
            seen.morph = await drew(70)
            const alive = async n => { await read(n); return page.evaluate(() => window.live()) }
            const early = await alive(82), late = await alive(142)
            seen.two = await drew(144)
            seen.none = await drew(156)
            const after = await page.evaluate(() => window.sizes().reduce((sum, n) => sum + n, 0))
            console.log(`error text: ${await page.locator('p').textContent()}`)
            console.log(Object.entries(seen).map(([name, n]) => `${name} ${n}`).join(', '))
            console.log(`two cameras: ${early} buffers and bytes after 10 frames, ${late} after 70; ${after} bytes of vertices at the end`)
            assert.equal(seen.gone, seen.far, 'an object that is destroyed before its first render')
            assert.equal(seen.inactive, 0, 'an inactive character draws')
            assert.equal(seen.active, seen.far, 'a character that appears again')
            assert.equal(seen.read, seen.far, 'reading the mesh changes what is drawn')
            assert.deepEqual(meshes.map(m => m.match(/vertices (\d+) indices (\d+)/).slice(1).map(Number)), [[3389, 5732 * 3], [4233, 8012 * 3]], 'scripts see the full mesh of a character that draws a level')
            // The clone of a loaded character draws nothing, before PRD-042 too. It must not take the level away.
            assert.ok(seen.cloned >= seen.far, 'a clone of a character')
            assert.equal(seen.marked, seen.far, 'MarkModified on the mesh of the scripts')
            assert.ok(seen.assigned > 5732 && seen.assigned < 5732 + seen.far, `the assigned mesh draws all of its triangles: ${seen.assigned}`)
            assert.equal(seen.scene, seen.far, 'a character in a new scene')
            assert.equal(seen.unloaded, 0, 'a character of an unloaded scene')
            assert.equal(seen.morph, 40640, 'a model with blend shapes draws a level')
            assert.ok(seen.two > seen.far, `each camera has its level: ${seen.two}`)
            assert.deepEqual(late, early, 'a buffer stays in each frame with two cameras')
            assert.equal(seen.none, 0)
            await page.waitForTimeout(200)
            assert.deepEqual(await page.evaluate(() => window.gpu.errors.slice(0, 3)), [], 'the browser reports a WebGPU error')
            assert.equal(await page.locator('p').textContent(), '')
        }, async page => {
            page.on('console', m => { if (m.text().startsWith('mesh vertices')) { meshes.push(m.text()); console.log(m.text()) } else if (/DBG/.test(m.text())) console.log(m.text()) })
            await hook(page)
            await count(page)
        })
        execFileSync(resolve('tools/native/build'), [app, join(root, 'linux')], { stdio: 'inherit' })
        const player = spawnSync(join(root, 'linux/threeblood-host'), [], {
            env: { ...process.env, XDG_CONFIG_HOME: join(root, 'config'), STRESS_MODE: 'capture', STRESS_FRAMES: '160', STRESS_STEP: '16', STRESS_OUT: join(root, 'last.png') },
            timeout: 120000, encoding: 'utf8',
        })
        const log = player.stdout + player.stderr
        assert.equal(player.status, 0, log)
        assert.doesNotMatch(log, /validation|destroyed|uncaptured/i)
    } finally { rmSync(root, { recursive: true, force: true }) }
}
