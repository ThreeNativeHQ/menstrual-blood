// Writes the four imported models of scene A (bench/cases/main.blood, case 10) as .glb files into
// bench/cases/models. (bench/cases/levels.mjs copies them into the assets/Resources folder of its app.) They are generated here, so no licensed asset is needed: a conifer, a
// broadleaf tree and two rocks of 5,000 to 20,000 triangles, one submesh each, smooth normals, no textures.
//   node bench/cases/models.mjs [out dir]
// The quarter models (tree0_q, ...) are made from these by bench/cases/simplify.mjs.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const out = process.argv[2] ?? join(root, 'bench/cases/models')

// A surface of revolution around Y. profile: [radius, y] from bottom to top; radius 0 is one apex vertex.
// The faces point outward (glTF winding), and the ring closes onto shared vertices.
function lathe(profile, radial) {
  const positions = [], indices = [], rings = []
  for (const [r, y] of profile) {
    if (r === 0) {
      rings.push({ start: positions.length / 3, count: 1 })
      positions.push(0, y, 0)
    } else {
      rings.push({ start: positions.length / 3, count: radial })
      for (let i = 0; i < radial; i++) {
        const a = (i / radial) * Math.PI * 2
        positions.push(Math.cos(a) * r, y, Math.sin(a) * r)
      }
    }
  }
  for (let k = 0; k + 1 < rings.length; k++) {
    const a = rings[k], b = rings[k + 1]
    for (let i = 0; i < radial; i++) {
      const i1 = (i + 1) % radial
      if (a.count === 1 && b.count === 1) continue
      if (b.count === 1) indices.push(a.start + i, b.start, a.start + i1)
      else if (a.count === 1) indices.push(a.start, b.start + i, b.start + i1)
      else indices.push(a.start + i, b.start + i, a.start + i1, a.start + i1, b.start + i, b.start + i1)
    }
  }
  return { positions, indices }
}

function append(to, part, offset) {
  for (const v of part.positions) to.positions.push(v)
  for (const i of part.indices) to.indices.push(i + offset)
  return offset + part.positions.length / 3
}

// A sphere-like lobe with its own radial count.
function lobe(radius, radial, rings, options = {}) {
  const profile = [[0, -radius * (options.squash ?? 1)]]
  for (let k = 1; k <= rings; k++) {
    const a = (Math.PI * k) / (rings + 1)
    profile.push([Math.sin(a) * radius, -Math.cos(a) * radius * (options.squash ?? 1)])
  }
  profile.push([0, radius * (options.squash ?? 1)])
  const shape = lathe(profile, radial)
  if (options.noise) {
    for (let v = 0; v < shape.positions.length; v += 3) {
      const x = shape.positions[v], y = shape.positions[v + 1], z = shape.positions[v + 2]
      // A smooth, seeded wobble: the shape keeps its shared vertices.
      const wobble = 1 + options.noise * Math.sin(x * 1.7 + options.seed) * Math.cos(z * 1.3 - options.seed * 0.5) * Math.sin(y * 1.1 + options.seed * 2.0)
      shape.positions[v] = x * wobble
      shape.positions[v + 1] = y * wobble
      shape.positions[v + 2] = z * wobble
    }
  }
  if (options.sy) { for (let v = 1; v < shape.positions.length; v += 3) shape.positions[v] *= options.sy }
  return shape
}

// A cone: base ring and `rings` rings above it, the last a point, all upward along Y.
function cone(radius, height, radial, rings, y0 = 0) {
  const profile = []
  for (let k = 0; k < rings; k++) {
    const t = k / rings
    profile.push([radius * (1 - t) * (1 - 0.15 * Math.sin(t * Math.PI)), y0 + height * t])
  }
  profile.push([0, y0 + height])
  return lathe(profile, radial)
}

// A cylinder from y0 to y1 with a taper from r0 to r1.
function trunk(r0, r1, y0, y1, radial, rings = 2) {
  const profile = []
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1)
    profile.push([r0 + (r1 - r0) * t, y0 + (y1 - y0) * t])
  }
  return lathe(profile, radial)
}

function smoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length)
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const at of [a, b, c]) { normals[at] += nx; normals[at + 1] += ny; normals[at + 2] += nz }
  }
  for (let v = 0; v < normals.length; v += 3) {
    const length = Math.hypot(normals[v], normals[v + 1], normals[v + 2]) || 1
    normals[v] /= length; normals[v + 1] /= length; normals[v + 2] /= length
  }
  return normals
}

// The four models: a set of parts, their triangles summed. Each one submesh and one material.
function tree0() {
  const parts = [trunk(0.42, 0.2, 0, 6, 52, 2)]
  for (let k = 0; k < 5; k++) parts.push(cone(2.6 - k * 0.42, 2.6, 63, 32, 1.6 + k * 1.9))
  return parts
}
function tree1() {
  const parts = [
    trunk(0.38, 0.22, 0, 4.4, 16, 2),
    lobe(2.6, 72, 32, { noise: 0.12, seed: 1.3, squash: 0.85, sy: 1 }),
    lobe(1.9, 48, 20, { noise: 0.14, seed: 4.1, squash: 0.9 }),
    lobe(1.5, 40, 16, { noise: 0.1, seed: 7.7, squash: 0.9 }),
  ]
  // Lift the lobes onto the crown.
  const raise = (part, x, y, z) => { for (let v = 0; v < part.positions.length; v += 3) { part.positions[v] += x; part.positions[v + 1] += y; part.positions[v + 2] += z } }
  raise(parts[1], 0, 5.3, 0)
  raise(parts[2], 1.5, 4.5, 0.6)
  raise(parts[3], -1.4, 4.8, -0.7)
  return parts
}
function rock0() {
  return [lobe(1.0, 84, 38, { noise: 0.22, seed: 2.2, squash: 0.62, sy: 1.3 }), lobe(0.62, 40, 8, { noise: 0.18, seed: 5.5, squash: 0.7 })]
}
function rock1() {
  return [lobe(1.0, 64, 40, { noise: 0.26, seed: 3.4, squash: 0.75, sy: 1.1 })]
}

function model(name, parts, color, roughness) {
  const merged = { positions: [], indices: [] }
  let offset = 0
  for (const part of parts) offset = append(merged, part, offset)
  const positions = new Float32Array(merged.positions)
  const normals = smoothNormals(positions, merged.indices)
  const triangles = merged.indices.length / 3
  // One buffer: positions, normals and 16-bit indices, each 4-byte aligned.
  const indexBytes = merged.indices.length * 2
  const bin = Buffer.alloc(positions.byteLength + normals.byteLength + indexBytes)
  Buffer.from(positions.buffer).copy(bin, 0)
  Buffer.from(normals.buffer).copy(bin, positions.byteLength)
  for (let i = 0; i < merged.indices.length; i++) bin.writeUInt16LE(merged.indices[i], positions.byteLength + normals.byteLength + i * 2)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let v = 0; v < positions.length; v += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], positions[v + k]); max[k] = Math.max(max[k], positions[v + k]) }
  const gltf = {
    asset: { generator: 'bench/cases/models.mjs', version: '2.0' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0, mode: 4 }] }],
    materials: [{ name, pbrMetallicRoughness: { baseColorFactor: color, roughnessFactor: roughness, metallicFactor: 0 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: normals.byteLength, target: 34962 },
      { buffer: 0, byteOffset: positions.byteLength + normals.byteLength, byteLength: indexBytes, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count: normals.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: merged.indices.length, type: 'SCALAR' },
    ],
  }
  const json = Buffer.from(JSON.stringify(gltf))
  const pad = (n) => (4 - (n % 4)) % 4
  const jsonPadded = Buffer.concat([json, Buffer.alloc(pad(json.length), 0x20)])
  const binPadded = Buffer.concat([bin, Buffer.alloc(pad(bin.length))])
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonPadded.length + 8 + binPadded.length, 8)
  const jsonHead = Buffer.alloc(8); jsonHead.writeUInt32LE(jsonPadded.length, 0); jsonHead.writeUInt32LE(0x4e4f534a, 4)
  const binHead = Buffer.alloc(8); binHead.writeUInt32LE(binPadded.length, 0); binHead.writeUInt32LE(0x004e4942, 4)
  const file = Buffer.concat([header, jsonHead, jsonPadded, binHead, binPadded])
  writeFileSync(join(out, name + '.glb'), file)
  console.log(`${name}: ${triangles} triangles, ${positions.length / 3} vertices, ${file.length} bytes, ${(file.length / 1024).toFixed(0)} KiB`)
  return triangles
}

mkdirSync(out, { recursive: true })
const total = model('tree0', tree0(), [0.16, 0.30, 0.13, 1], 0.85) + model('tree1', tree1(), [0.22, 0.42, 0.16, 1], 0.85)
  + model('rock0', rock0(), [0.48, 0.46, 0.43, 1], 0.9) + model('rock1', rock1(), [0.55, 0.53, 0.5, 1], 0.9)
console.log(`four models: ${total} triangles`)
