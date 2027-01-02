// Makes the quarter model of one .glb with meshoptimizer's simplifyWithAttributes, with normals.
//   node bench/cases/simplify.mjs <meshopt_simplifier.js> <in.glb> <out.glb> [fraction]
// The meshoptimizer npm package is not a dependency of this repository: install it in a folder of its own and name
// its meshopt_simplifier.js here (see docs/performance/learnings.md). Every attribute of the model stays on the
// vertices that remain, so a skinned model keeps its joints and skin weights, and the skin, clips and nodes of the
// file stay as they are. Only the vertex and index data of the mesh is rebuilt.
import { readFileSync, writeFileSync } from 'node:fs'

const [modulePath, input, output, fractionText = '0.25'] = process.argv.slice(2)
if (!modulePath || !input || !output) {
  console.error('usage: node bench/cases/simplify.mjs <meshopt_simplifier.js> <in.glb> <out.glb> [fraction]')
  process.exit(2)
}
const { MeshoptSimplifier } = await import(modulePath)
await MeshoptSimplifier.ready
const fraction = Number(fractionText)

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const align4 = n => n + ((4 - (n % 4)) % 4)

function readGlb(path) {
  const file = readFileSync(path)
  if (file.readUInt32LE(0) !== 0x46546c67) throw Error(`${path}: not a glb`)
  const jsonLength = file.readUInt32LE(12)
  const json = JSON.parse(file.subarray(20, 20 + jsonLength))
  const at = 20 + jsonLength
  const bin = file.subarray(at + 8, at + 8 + file.readUInt32LE(at))
  return { json, bin }
}

function writeGlb(path, json, bin) {
  const pad = n => (4 - (n % 4)) % 4
  const text = Buffer.from(JSON.stringify(json))
  const jsonChunk = Buffer.concat([text, Buffer.alloc(pad(text.length), 0x20)])
  const binChunk = Buffer.concat([bin, Buffer.alloc(pad(bin.length))])
  const head = Buffer.alloc(12)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4)
  head.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8)
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonChunk.length, 0); jh.writeUInt32LE(0x4e4f534a, 4)
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binChunk.length, 0); bh.writeUInt32LE(0x004e4942, 4)
  writeFileSync(path, Buffer.concat([head, jh, jsonChunk, bh, binChunk]))
}

const { json, bin } = readGlb(input)
const views = json.bufferViews
function layout(accessorIndex) {
  const a = json.accessors[accessorIndex]
  const view = views[a.bufferView]
  const element = COMPONENTS[a.type] * BYTES[a.componentType]
  const stride = view.byteStride ?? element
  const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
  return { a, element, stride, base, count: a.count }
}
function readFloats(accessorIndex) {
  const l = layout(accessorIndex)
  if (l.a.componentType !== 5126) throw Error('a position or normal is not float32')
  const width = COMPONENTS[l.a.type]
  const out = new Float32Array(l.count * width)
  for (let v = 0; v < l.count; v++) {
    const at = l.base + v * l.stride
    for (let k = 0; k < width; k++) out[v * width + k] = bin.readFloatLE(at + k * 4)
  }
  return out
}
function readIndices(accessorIndex) {
  const l = layout(accessorIndex)
  const out = new Uint32Array(l.count)
  for (let i = 0; i < l.count; i++) {
    const at = l.base + i * l.stride
    out[i] = l.a.componentType === 5123 ? bin.readUInt16LE(at) : bin.readUInt32LE(at)
  }
  return out
}

const oldAccessors = new Set(), oldViews = new Set()
for (const mesh of json.meshes ?? []) {
  for (const primitive of mesh.primitives) {
    for (const index of Object.values(primitive.attributes)) { oldAccessors.add(index); oldViews.add(json.accessors[index].bufferView) }
    oldAccessors.add(primitive.indices); oldViews.add(json.accessors[primitive.indices].bufferView)
  }
}

// The new vertex and index data of each primitive, and the accessors without their bufferView.
const newViews = []
const plans = []
for (const mesh of json.meshes ?? []) {
  for (const primitive of mesh.primitives) {
    const position = readFloats(primitive.attributes.POSITION)
    const normal = readFloats(primitive.attributes.NORMAL)
    const count = position.length / 3
    const indices = readIndices(primitive.indices)
    const target = Math.floor((fraction * indices.length) / 3) * 3
    let result, error
    for (const limit of [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0]) {
      result = MeshoptSimplifier.simplifyWithAttributes(indices, position, 3, normal, 3, [1, 1, 1], null, target, limit)
      error = result[1]
      if (result[0].length <= target) break
    }
    const [simplified] = result
    const kept = new Int32Array(count).fill(-1)
    const used = []
    for (const vertex of simplified) {
      if (kept[vertex] < 0) { kept[vertex] = used.length; used.push(vertex) }
    }
    const attributes = []
    for (const [name, index] of Object.entries(primitive.attributes)) {
      const l = layout(index)
      const bytes = Buffer.alloc(used.length * l.element)
      for (let v = 0; v < used.length; v++) bin.copy(bytes, v * l.element, l.base + used[v] * l.stride, l.base + used[v] * l.stride + l.element)
      const accessor = { componentType: l.a.componentType, count: used.length, type: l.a.type }
      if (l.a.normalized) accessor.normalized = true
      if (name === 'POSITION') {
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
        for (let v = 0; v < used.length; v++) for (let k = 0; k < 3; k++) {
          const value = bytes.readFloatLE((v * l.element) + k * 4)
          min[k] = Math.min(min[k], value); max[k] = Math.max(max[k], value)
        }
        accessor.min = min; accessor.max = max
      }
      newViews.push({ bytes, target: 34962 })
      attributes.push({ name, view: newViews.length - 1, accessor })
    }
    const wide = used.length > 65535
    const indexBytes = Buffer.alloc(simplified.length * (wide ? 4 : 2))
    for (let i = 0; i < simplified.length; i++) {
      const value = kept[simplified[i]]
      if (wide) indexBytes.writeUInt32LE(value, i * 4); else indexBytes.writeUInt16LE(value, i * 2)
    }
    newViews.push({ bytes: indexBytes, target: 34963 })
    const indexAccessor = { componentType: wide ? 5125 : 5123, count: simplified.length, type: 'SCALAR' }
    plans.push({ primitive, attributes, indexView: newViews.length - 1, indexAccessor })
    console.log(`${input}: primitive ${primitive.material ?? 0}: ${indices.length / 3} -> ${simplified.length / 3} triangles (${(100 * simplified.length / indices.length).toFixed(1)}%), ${count} -> ${used.length} vertices, error ${error.toFixed(5)}`)
  }
}

// The old views that stay (animations, skin) come first, then the new data. Old views of the mesh go.
const keptViews = []
const viewMap = new Map()
views.forEach((view, i) => { if (!oldViews.has(i)) { viewMap.set(i, keptViews.length); keptViews.push(view) } })
const keptAccessors = []
const accessorMap = new Map()
json.accessors.forEach((accessor, i) => {
  if (oldAccessors.has(i)) return
  accessorMap.set(i, keptAccessors.length)
  const copy = { ...accessor }
  if (copy.bufferView !== undefined) copy.bufferView = viewMap.get(copy.bufferView)
  keptAccessors.push(copy)
})
for (const animation of json.animations ?? []) {
  for (const sampler of animation.samplers) {
    sampler.input = accessorMap.get(sampler.input)
    sampler.output = accessorMap.get(sampler.output)
  }
}
for (const skin of json.skins ?? []) if (skin.inverseBindMatrices !== undefined) skin.inverseBindMatrices = accessorMap.get(skin.inverseBindMatrices)

const finalViews = keptViews.map(view => ({ ...view }))
const chunks = []
let cursor = 0
function place(bytes) {
  const at = cursor
  chunks.push(bytes, Buffer.alloc(align4(bytes.length) - bytes.length))
  cursor = at + align4(bytes.length)
  return at
}
for (const view of finalViews) { view.byteOffset = place(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)) }
for (const { bytes, target } of newViews) finalViews.push({ buffer: 0, byteOffset: place(bytes), byteLength: bytes.length, target })

const newAccessors = []
const base = keptViews.length
for (const plan of plans) {
  for (const { name, view, accessor } of plan.attributes) {
    plan.primitive.attributes[name] = keptAccessors.length + newAccessors.length
    newAccessors.push({ bufferView: base + view, ...accessor })
  }
  plan.primitive.indices = keptAccessors.length + newAccessors.length
  newAccessors.push({ bufferView: base + plan.indexView, ...plan.indexAccessor })
}
json.accessors = keptAccessors.concat(newAccessors)
json.bufferViews = finalViews
json.buffers = [{ byteLength: cursor }]
writeGlb(output, json, Buffer.concat(chunks))
console.log(`${output}: ${readFileSync(output).length} bytes`)
