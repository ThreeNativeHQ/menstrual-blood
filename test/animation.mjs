import {threaded} from './reference/threaded.mjs'
import {levels, steps, pictures} from './animation/levels.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
process.chdir(new URL('..',import.meta.url).pathname)
// node test/animation.mjs golden|steps|pictures|levels: one part (PRD-042); no argument runs all.
async function animation({glb,wardenGlb,order,golden},a) {
  a ??= await globalThis.create()
  a.__wasm_call_ctors?.()
  const seq=Number(a.order())
  const n=BigInt(glb.length),ptr=a.allocate(n)
  new Uint8Array(a.memory.buffer,Number(ptr),glb.length).set(glb)
  assert.equal(a.character(ptr,n),0)
  console.log("imported rig OK", [...new Int32Array(a.memory.buffer,seq,4)])
  assert.deepEqual([...new Int32Array(a.memory.buffer,seq,4)],[...order.orderFalse,...order.orderTrue].map(Number))
  // PRD-031 AC-6: the meshes under the bones of a rig are MeshRenderers with a material a script changes.
  const wn=BigInt(wardenGlb.length),wp=a.allocate(wn)
  new Uint8Array(a.memory.buffer,Number(wp),wardenGlb.length).set(wardenGlb)
  assert.equal(a.warden(wp,wn),0)
  console.log('sigil MeshRenderer OK')
  const at=Number(a.poses())
  let i=0
  const result=new Float64Array(a.memory.buffer,at)
  for(const [key,values] of Object.entries(golden)){
    for(const [j,value] of [values].flat(Infinity).entries()){
      const got=result[i++]
      const tolerance=key==='poses'?1e-4:key==='states'||typeof value==='boolean'||Math.abs(value)>100000?0:1e-6+1e-5*Math.abs(value)
      assert(Math.abs(got-Number(value))<=tolerance,`${key}[${j}] got ${got}, Unity ${value}`)
    }
    console.log(key,[values].flat(Infinity).length,'OK')
  }
}
const glb=readFileSync(".tools/threeblood/examples/stress/assets/mannequin.glb")
const wardenGlb=readFileSync("examples/game/assets/Resources/models/warden.glb")
const order=JSON.parse(readFileSync("test/golden/animation/visual/values.json"))
const golden=JSON.parse(readFileSync('test/golden/animation/values.json'))
async function gold() {
  const dir=mkdtempSync(join(tmpdir(),'ua011-'))
  try {
    const file=join(dir,'poses.wasm')
    execFileSync('tools/runtime/build',['test/animation/app','game.root',file],{stdio:'inherit'})
    const {instance:{exports:a}}=await WebAssembly.instantiate(readFileSync(file))
    await animation({glb,wardenGlb,order,golden},a)
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
if(process.argv.includes('--threads')) {
  await threaded('animation',animation,{glb:[...glb],wardenGlb:[...wardenGlb],order,golden})
} else {
  const part=process.argv[2]
  const parts={golden:gold,steps,pictures,levels}
  if(part===undefined) { await gold(); await levels() }
  else {
    assert.ok(parts[part],'unknown part: '+part)
    await parts[part]()
  }
}
