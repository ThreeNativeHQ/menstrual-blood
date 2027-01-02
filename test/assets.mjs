// Resources, JSON and saved data against values that Unity wrote (PRD-015).
import {test as declare} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,readdirSync,statSync,cpSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {inflateSync} from 'node:zlib'
import {resolve} from 'node:path'
import {browser} from './reference/browser.mjs'
import {hook,ready} from './reference/gpu.mjs'

// Three parts, so that each stays below the time limit of one run. Without an argument all run.
//   node test/assets.mjs                 all three parts
//   node test/assets.mjs game|web|ktx2   one part: the tests in Node and the restart on Linux, the restart in the
//                                        browser, or the KTX2 and vertex color pictures
const part=process.argv[2]
assert.ok(part===undefined || ['game','web','ktx2'].includes(part),'unknown part: '+part)
const runs=name=>part===undefined || part===name
// The part of the tests that follow. A test of another part is not declared.
let group='game'
const test=(...args)=>{ if(runs(group)) declare(...args) }

const golden=JSON.parse(readFileSync('test/golden/assets/values.json'))
// The files of Resources are next to the Unity case. A build takes a copy of an app with them: Blood takes no links.
const resources='test/assets/unity/Resources'
// A rigged model with clips, from the examples of ThreeBlood.
const rig='.tools/threeblood/examples/stress/assets/mannequin.glb'
// A rig whose meshes hang under its bones, the warden of the sample game.
const warden='examples/game/assets/Resources/models/warden.glb'
// Three compressed models, built from the fixtures of ThreeBlood so that the test adds no asset with a license.
function glb(json,bin) {
    const text=Buffer.from(JSON.stringify(json)), jpad=(4-text.length%4)%4, bpad=(4-bin.length%4)%4
    const jchunk=Buffer.concat([text,Buffer.alloc(jpad,0x20)]), bchunk=Buffer.concat([bin,Buffer.alloc(bpad)])
    const out=Buffer.alloc(20+jchunk.length+8+bchunk.length)
    out.writeUInt32LE(0x46546c67,0); out.writeUInt32LE(2,4); out.writeUInt32LE(out.length,8)
    out.writeUInt32LE(jchunk.length,12); out.writeUInt32LE(0x4e4f534a,16); jchunk.copy(out,20)
    const at=20+jchunk.length
    out.writeUInt32LE(bchunk.length,at); out.writeUInt32LE(0x004e4942,at+4); bchunk.copy(out,at+8)
    return out
}
function compressedBytes() {
    // KHR_draco_mesh_compression: the 9 vertices and 8 triangles of the ThreeBlood cube fixture.
    const drc=readFileSync('.tools/threeblood/test/decoders/fixtures/cube_sequential.drc')
    const draco=glb({
        asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0,name:'Draco'}],
        meshes:[{name:'Draco',primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},material:0,
            extensions:{KHR_draco_mesh_compression:{bufferView:0,attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2}}}}]}],
        materials:[{pbrMetallicRoughness:{baseColorFactor:[1,0.5,0.25,1],metallicFactor:0,roughnessFactor:1}}],
        accessors:[{componentType:5126,count:9,type:'VEC3',min:[-0.5,-0.5,-0.5],max:[0.5,0.5,0.5]},
            {componentType:5126,count:9,type:'VEC3'},{componentType:5126,count:9,type:'VEC2'}],
        bufferViews:[{buffer:0,byteOffset:0,byteLength:drc.length}], buffers:[{byteLength:drc.length}],
        extensionsUsed:['KHR_draco_mesh_compression'], extensionsRequired:['KHR_draco_mesh_compression']
    },drc)
    // EXT_meshopt_compression: 17 positions in the file and the 17 vertices of the meshopt fixture for the uv.
    const streams=JSON.parse(readFileSync('.tools/threeblood/test/gltf/meshopt.json','utf8'))
    const stream=streams.find(c=>c.name==='vertices 17x8 v0 level 0'), packed=Buffer.from(stream.data,'base64')
    const positions=new Float32Array(17*3)
    for(let i=0;i<17;i++) { positions[i*3]=i%5-2; positions[i*3+1]=Math.floor(i/5)-1; positions[i*3+2]=0 }
    const posBytes=Buffer.from(positions.buffer), uvBytes=Buffer.alloc(17*8), indexBytes=Buffer.from(new Uint16Array([0,1,2,3,4,5]).buffer)
    const bin=Buffer.concat([posBytes,uvBytes,indexBytes])
    const meshopt=glb({
        asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0,name:'Meshopt'}],
        meshes:[{name:'Meshopt',primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
        materials:[{pbrMetallicRoughness:{baseColorFactor:[0.25,0.5,1,1],metallicFactor:0,roughnessFactor:1}}],
        accessors:[{bufferView:0,componentType:5126,count:17,type:'VEC3',min:[-2,-1,0],max:[2,2,0]},
            {bufferView:1,componentType:5126,count:17,type:'VEC2'},
            {bufferView:2,componentType:5123,count:6,type:'SCALAR'}],
        bufferViews:[{buffer:0,byteOffset:0,byteLength:posBytes.length},
            {buffer:0,byteOffset:posBytes.length,byteLength:uvBytes.length,byteStride:8,target:34962,
                extensions:{EXT_meshopt_compression:{buffer:1,byteOffset:0,byteLength:packed.length,byteStride:8,count:17,mode:'ATTRIBUTES',filter:'NONE'}}},
            {buffer:0,byteOffset:posBytes.length+uvBytes.length,byteLength:indexBytes.length,target:34963}],
        buffers:[{byteLength:bin.length},{byteLength:packed.length,uri:'data:application/octet-stream;base64,'+packed.toString('base64')}],
        extensionsUsed:['EXT_meshopt_compression'], extensionsRequired:['EXT_meshopt_compression']
    },bin)
    // KHR_texture_basisu: a quad with the red texture of the ThreeBlood KTX2 fixtures.
    const ktx2File=readFileSync('.tools/threeblood/test/decoders/fixtures/ktx2/red_etc1s.ktx2')
    const quadPos=Buffer.from(Float32Array.from([-1,-1,0,1,-1,0,1,1,0,-1,1,0]).buffer)
    // The front of the quad faces the camera: -z in the model, toward a camera at the origin that looks along +z.
    const quadNormal=Buffer.from(Float32Array.from([0,0,-1,0,0,-1,0,0,-1,0,0,-1]).buffer)
    const quadUv=Buffer.from(Float32Array.from([0,0,1,0,1,1,0,1]).buffer)
    const quadIndex=Buffer.from(Uint16Array.from([0,2,1,0,3,2]).buffer)
    const kbin=Buffer.concat([quadPos,quadNormal,quadUv,quadIndex,ktx2File])
    const ktx2=glb({
        asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0,name:'Ktx2'}],
        meshes:[{name:'Ktx2',primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0}]}],
        materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1}}],
        accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-1,-1,0],max:[1,1,0]},
            {bufferView:1,componentType:5126,count:4,type:'VEC3'},{bufferView:2,componentType:5126,count:4,type:'VEC2'},
            {bufferView:3,componentType:5123,count:6,type:'SCALAR'}],
        bufferViews:[{buffer:0,byteOffset:0,byteLength:48,target:34962},{buffer:0,byteOffset:48,byteLength:48,target:34962},
            {buffer:0,byteOffset:96,byteLength:32,target:34962},{buffer:0,byteOffset:128,byteLength:12,target:34963},
            {buffer:0,byteOffset:140,byteLength:ktx2File.length}],
        buffers:[{byteLength:kbin.length}], images:[{bufferView:4,mimeType:'image/ktx2'}],
        textures:[{extensions:{KHR_texture_basisu:{source:0}}}],
        extensionsUsed:['KHR_texture_basisu'], extensionsRequired:['KHR_texture_basisu']
    },kbin)
    return {draco,meshopt,ktx2}
}
const compressed=compressedBytes()
// A white quad whose color is only in COLOR_0, as in most low-poly models. With a skin it loads as a rig.
function coloredQuad(color,rig) {
    const floats=(...v)=>Buffer.from(Float32Array.from(v).buffer), four=v=>[v,v,v,v].flat()
    const parts=[floats(-1,-1,0,1,-1,0,1,1,0,-1,1,0),floats(...four([0,0,-1])),
        rig?Buffer.from(four(color.map(c=>c*255).concat(255))):floats(...four(color)),
        Buffer.from(Uint16Array.from([0,2,1,0,3,2]).buffer),Buffer.alloc(16),floats(...four([1,0,0,0]))]
    let at=0
    const bufferViews=parts.map(b=>{ const v={buffer:0,byteOffset:at,byteLength:b.length}; at+=b.length; return v })
    const accessors=[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-1,-1,0],max:[1,1,0]},{bufferView:1,componentType:5126,count:4,type:'VEC3'},
        rig?{bufferView:2,componentType:5121,normalized:true,count:4,type:'VEC4'}:{bufferView:2,componentType:5126,count:4,type:'VEC3'},
        {bufferView:3,componentType:5123,count:6,type:'SCALAR'},{bufferView:4,componentType:5121,count:4,type:'VEC4'},{bufferView:5,componentType:5126,count:4,type:'VEC4'}]
    return glb({asset:{version:'2.0'},scene:0,scenes:[{nodes:rig?[0,1]:[0]}],nodes:rig?[{mesh:0,skin:0,name:'Quad'},{name:'Bone'}]:[{mesh:0,name:'Quad'}],
        ...rig?{skins:[{joints:[1]}]}:{},
        meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,COLOR_0:2,...rig?{JOINTS_0:4,WEIGHTS_0:5}:{}},indices:3,material:0}]}],
        materials:[{pbrMetallicRoughness:{metallicFactor:0,roughnessFactor:1}}],accessors,bufferViews,buffers:[{byteLength:at}]},Buffer.concat(parts))
}
function app(name,into) {
    const dir=join(into,name)
    cpSync(join('test/assets',name),dir,{recursive:true})
    // The copy is outside the repository, so the builds need the files of the project.
    execFileSync(resolve('tools/cli/engine'),['init'],{cwd:dir,stdio:'inherit'})
    cpSync(resources,join(dir,'assets/Resources'),{recursive:true})
    cpSync(rig,join(dir,'assets/Resources/models/mannequin.glb'))
    cpSync(warden,join(dir,'assets/Resources/models/warden.glb'))
    mkdirSync(join(dir,'assets/Resources/models'),{recursive:true})
    for(const [name,bytes] of Object.entries(compressed)) writeFileSync(join(dir,`assets/Resources/models/compressed_${name}.glb`),bytes)
    return dir
}
// Only the tests in Node use this build.
function headless() {
    const dir=mkdtempSync(join(tmpdir(),'ua015-'))
    try {
        const file=join(dir,'assets.wasm')
        execFileSync('tools/runtime/build',[app('app',dir),'assetcase.root',file],{stdio:'inherit'})
        return new WebAssembly.Module(readFileSync(file))
    } finally { rmSync(dir,{recursive:true,force:true}) }
}
const wasm=runs('game') ? headless() : undefined
// One instance is one run of the game.
function game() {
    const e=new WebAssembly.Instance(wasm).exports
    const word=at=>Number(new DataView(e.memory.buffer).getBigUint64(at,true))
    return {e,
        values(name) {
            const at=Number(e[name]()), length=new DataView(e.memory.buffer).getUint32(at,true)
            return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer,at+4,length)))
        },
        saved() {
            const block=Number(e.saved())
            return Buffer.from(new Uint8Array(e.memory.buffer,word(block+8),word(block+16)))
        },
        load(bytes) {
            const at=e.cells(BigInt(bytes.length))
            new Uint8Array(e.memory.buffer).set(bytes,Number(at))
            e.load(at,BigInt(bytes.length))
        }
    }
}
// The golden file is one flat object, so a key in two sections would lose one of its values.
const keys=readFileSync('test/golden/assets/values.json','utf8').match(/^"[^"]*":/gm)
assert.equal(new Set(keys).size,keys.length,'the golden file has a key twice')
// The keys of one section of the golden file, such as #prefs.
function section(name) {
    const out={}
    let on=false
    for(const [key,value] of Object.entries(golden)) {
        if(key.startsWith('#')) on=key===name
        else if(on) out[key]=value
    }
    return out
}
function equal(want,got) {
    assert.ok(Object.keys(want).length>0)
    for(const [key,value] of Object.entries(want)) assert.deepEqual(got[key],value,key)
}

// Unity reads the files of Resources from the build. The host of a test in Node gives them to the game.
function files(run) {
    run.e.preload()
    const root=resources
    const give=bytes=>{ const at=run.e.cells(BigInt(bytes.length)); new Uint8Array(run.e.memory.buffer).set(bytes,Number(at)); return [at,BigInt(bytes.length)] }
    for(const name of readdirSync(root,{recursive:true})) if(statSync(join(root,name)).isFile()) {
        run.e.give(...give(Buffer.from('Resources/'+name)),...give(readFileSync(join(root,name))))
    }
    run.e.give(...give(Buffer.from('Resources/models/mannequin.glb')),...give(readFileSync(rig)))
    run.e.give(...give(Buffer.from('Resources/models/warden.glb')),...give(readFileSync(warden)))
    for(const [name,bytes] of Object.entries(compressed)) run.e.give(...give(Buffer.from(`Resources/models/compressed_${name}.glb`)),...give(bytes))
    return run
}
// The text that the loader without decoders gives for each compressed model.
function loaderErrors(run,models) {
    const out={}
    for(const [name,bytes] of Object.entries(models)) {
        const at=run.e.cells(BigInt(bytes.length))
        new Uint8Array(run.e.memory.buffer).set(bytes,Number(at))
        const packed=Number(run.e.loaderError(at,BigInt(bytes.length))), length=new DataView(run.e.memory.buffer).getUint32(packed,true)
        out[name]=new TextDecoder().decode(new Uint8Array(run.e.memory.buffer,packed+4,length))
    }
    return out
}
test('Resources loads compressed models',()=>{
    const run=files(game())
    const got=run.values('compressed')
    assert.deepEqual(got,{draco:[true,9,1],meshopt:[true,17,1],ktx2:[true,4,1]},
        'compressed models: '+JSON.stringify(loaderErrors(run,compressed)))
})
test('Resources equals Unity',()=>{
    const want=section('#resources')
    // This engine has no GetType: an Object is its name.
    const bare=v=>Array.isArray(v)?v.map(bare):typeof v==='string'?v.replace(/^(TextAsset|Texture2D|GameObject|AudioClip) /,''):v
    // Unity writes the sizes of its meshes with more digits than a float holds.
    const short=v=>Array.isArray(v)?v.map(short):typeof v==='number'?Math.round(v*1e5)/1e5:v
    for(const key of Object.keys(want)) want[key]=short(bare(want[key]))
    assert.ok(Object.keys(want).length>0,'the golden file has no Resources values: run tools/oracle/run')
    // Unity throws an ArgumentNullException for the asset of a request that no call made. This engine gives null.
    want['request.new']='null'
    const got=files(game()).values('resources')
    for(const key of Object.keys(got)) got[key]=short(got[key])
    equal(want,got)
})
test('a glTF character is a prefab and 100 clones share its meshes and materials',()=>{
    const got=files(game()).values('prefab')
    const near=(a,b,key)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-4,key+' '+JSON.stringify(a)+' != '+JSON.stringify(b)))
    assert.deepEqual(got.loaded,[true,'hero',false,true])
    // Four meshes in each clone, and in all of them together two geometries and two materials.
    assert.deepEqual(got.shared,[400,2,2,true,'hero(Clone)',false])
    near(got.body[0],[0,1,0],'body'); assert.equal(got.body[1],3)
    // x changes its sign, as in the glTF import of Unity.
    near(got.arms[0],[-1,0,0],'left'); near(got.arms[1],[1,0,0],'right'); near(got.arms[2],[0.25,0.75,0.25],'scale')
    near(got.head[0],[0,1,0.25],'head'); near(got.head[1],[0,315,0],'turn'); near(got.head[2],[0,2,0.25],'world')
    assert.deepEqual(got.mesh.slice(0,2),[24,36]); near(got.mesh[2],[1,1,1],'bounds')
    assert.equal(got.winding,true)
    assert.deepEqual(got.rig,[false,true,'mannequin(Clone)',true,true,true])
    // The clone takes the place and the rotation of the call, as in Unity.
    near(got['rig.place'][0],[1,0,0],'rig place'); near(got['rig.place'][1],[0,0,0],'rig turn'); near(got['rig.place'][2],[0,0,0],'prefab turn')
    assert.deepEqual(got['rig.pose'],[true,true,true])
    // PRD-031 review 1: a mesh under a bone shares the material of the prefab with its clone and draws it.
    assert.deepEqual(got['rig.sigil'],[true,true,true,true])
    // The gem of the right shoulder: at the clone, after a frame with speed 0, and after Update(0).
    for(const at of got['rig.gem'])assert.ok(at[0]>0.2&&at[1]>1&&at[2]>0,'the gem is on the right shoulder in front, not at '+at)
    // A player with speed 0 draws the gem where its Transform is.
    for(const [name,[seen,at]] of Object.entries(files(game()).values('gem')))near(seen,at,name)
    assert.equal(files(game()).e.drawn(),16,'a player draws a rig beside a texture')
})
test('a copy keeps a disabled renderer disabled',()=>{
    const got=files(game()).values('disabled')
    for(const kind of ['character','skin','mesh'])
        assert.deepEqual(got[kind],[true,0,0,true,0],kind+': the original draws, its copy draws nothing, has no enabled renderer, draws all when enabled; the original stays disabled')
})

// What Unity 6000.7 does with a clone: test/copies/unity, measured with tools/oracle/run.
const copies=()=>JSON.parse(readFileSync(new URL('golden/copies/values.json',import.meta.url)))
test('a copy shares materials, and no property block, tint or material instance',()=>{
    const got=files(game()).values('materials'),unity=copies()
    for(const kind of ['mesh','skin','character']) {
        assert.deepEqual(got[kind+'.copy'],[unity.block[1],true,'shared'],kind+': the copy has no block and draws the shared asset')
        assert.deepEqual(got[kind+'.original'],[true,true,true,'tinted',true],kind+': the original keeps its blocks and its color')
        assert.deepEqual(got[kind+'.changed'],[true,true,'tinted'],kind+': the copy has its own color')
    }
    assert.deepEqual(got.instance,[unity.shared[1],...unity.instance,unity.color[0]==='255,0,0'],'Renderer.material of the copy')
    assert.deepEqual(got.list,[true,true],'two materials')
    assert.deepEqual(got.text,[true,true,true],'TextMesh: same text, own text and own mesh')
})

test('a copy of a collider or a camera has its own values',()=>{
    const got=files(game()).values('others'),unity=copies()
    assert.deepEqual(got.surface,[...unity.surface,true],'Collider.material of the copy')
    assert.deepEqual(got.camera,[unity.camera[0]===0,unity.camera[1]===0],'the copy has no cull distances and no command buffers')
    assert.deepEqual(got.cameraAfter,[unity.cameraAfter[0]===7,unity.cameraAfter[1]===1],'the original keeps its own')
    assert.deepEqual(got.lod,[true,true,true],'the LODGroup of the copy has its own levels and renderers')
})

test('a copy of a realtime probe renders its own cube',()=>{
    assert.deepEqual(files(game()).values('probe').probe,[true,true,true])
})

test('a copy of a character in the scene draws, has its own bones and plays',()=>{
    assert.deepEqual(files(game()).values('flag'),{drawn:[2,4],own:[true,true]},'a skin that a script made')
    const got=files(game()).values('copies')
    for(const name of ['mannequin','warden']) {
        const [one]=got[name+'.drawn']
        assert.ok(one>0,name+': the character of the prefab draws nothing')
        assert.deepEqual(got[name+'.drawn'],[one,2*one,3*one],name+': triangles of the character, its copy and the copy of the copy')
        assert.deepEqual(got[name+'.bones'],[true,true,true,true],name+': own bones')
        assert.deepEqual(got[name+'.plays'],[true,true,2*one],name+': the copy plays after the original is destroyed')
        assert.deepEqual(got[name+'.inactive'],[false,one,2*one,true,true],name+': the copy of an inactive character')
        assert.equal(got[name+'.gone'],0,name+': a destroyed copy stays in the picture')
    }
})
// A run of `count` copies, and the memory that it holds: its size less what it can still give out, in 4 KiB blocks.
function spawned(kind,count) {
    const run=kind<2||kind===6 ? files(game()) : game()
    const at=Number(run.e.spawn(kind,count)), length=new DataView(run.e.memory.buffer).getUint32(at,true)
    const got=JSON.parse(new TextDecoder().decode(new Uint8Array(run.e.memory.buffer,at+4,length)))
    const size=run.e.memory.buffer.byteLength
    let free=0
    while(run.e.memory.buffer.byteLength===size) { run.e.cells(4096n); free+=4096 }
    return {...got,used:size-free}
}
test('a destroyed copy keeps no memory, and the other copies still draw',()=>{
    const names=['a character in the scene','a character from a prefab','two materials','an LODGroup','a property block','a camera','a skin that left its rig']
    const wrong=[]
    for(const [kind,name] of names.entries()) {
        const few=spawned(kind,20), many=spawned(kind,200)
        // 32 KiB for the free blocks that do not fit: the smallest leak that this found was 52 KiB for 180 copies.
        if(many.used-few.used>32*1024) wrong.push(`${name}: ${many.used-few.used} bytes stay after 180 more copies`)
        assert.deepEqual(many.memory,few.memory,name+': geometries and programs')
        const n=few.drawn[kind===1?1:2]
        assert.ok(n>0,name+' draws nothing')
        for(const got of [few,many]) {
            assert.deepEqual(got.drawn,kind===1?[2*n,n,0]:[3*n,2*n,n],name+': triangles of the original and two copies, as they go')
            assert.equal(got.plays[0]??got.plays,true,name+': the last copy plays')
        }
    }
    assert.deepEqual(wrong,[])
})
const heldBy=kind=>{
    const run=files(game()), at=Number(run.e.held(kind)), length=new DataView(run.e.memory.buffer).getUint32(at,true)
    return JSON.parse(new TextDecoder().decode(new Uint8Array(run.e.memory.buffer,at+4,length)))
}
test('a game keeps its own meshes and the handles that it got, after Destroy',()=>{
    for(const [kind,where] of ['Renderer.object3D()','a bone'].entries()) {
        const got=heldBy(kind)
        assert.deepEqual([got.gone,got.moved],[0,12],`a box under ${where}: gone with its owner, and drawn under another`)
    }
    assert.deepEqual(heldBy(2).kept,[true,true,true,true,true],'Renderer.object3D() and Camera.object3D() after Destroy')
})
test('a game keeps its own camera after CopyFrom, when the source is destroyed',()=>{
    const [left]=copies().copyFrom
    assert.deepEqual(heldBy(3).copied,[left,left+1,true])
})
test('a game keeps its own frame when a callback destroys the camera that draws',()=>{
    assert.deepEqual(heldBy(4).drawn,[12,1])
})
test('a game keeps its own picture when only the MeshRenderer is destroyed',()=>{
    const [before,after]=copies().rendererDestroyed, got=heldBy(5)
    assert.deepEqual([before,after],['255,255,255','0,0,0'],'Unity')
    assert.deepEqual([got.with,got.without,got.again],[12,0,[12,true]])
})
test('a shared material list stays when one of its meshes goes or changes',()=>{
    assert.deepEqual(heldBy(6).list,[true,36])
})
test('a character lives on after one of its skin renderers is destroyed',()=>{
    // The game goes on. (The skin of a destroyed renderer still draws, as on main.)
    assert.equal(heldBy(7).lives[0],true)
})
test('Camera.current is no camera after the one that draws is destroyed',()=>{
    assert.deepEqual(heldBy(8).current,[true,0])
})
test('a camera can be destroyed in onPreCull, onPreRender and onPostRender',()=>{
    for(const which of [14,15,16,17]) assert.deepEqual(heldBy(which).callback,[true,0],'case '+which)
})
test('a destroyed tinted skin renderer is not drawn, and leaves the shared material on its node',()=>{
    // The material is the shared one, the skin's triangles are gone, and the new cube adds its 12.
    assert.deepEqual(heldBy(18).skin,[true,true,true,12])
})
test('a tinted skin whose GameObject is destroyed is not drawn, also not in a copy of its rig',()=>{
    assert.deepEqual(heldBy(21).skin,[true,true,12,true,true])
})
test('a copy of a character with a destroyed skin renderer does not draw that skin',()=>{
    assert.deepEqual(heldBy(22).skin,[true,true,12,true,true])
})
test('a tinted skin that was moved under another character is not drawn after that character is destroyed',()=>{
    assert.deepEqual(heldBy(23).skin,[true,true,12])
})
test('a copy of an object without its MeshRenderer draws nothing, and both take a new one',()=>{
    assert.deepEqual(heldBy(19).mesh,[0,24])
})
test('a skin that a script built goes with its renderer, also in a copy',()=>{
    assert.deepEqual(heldBy(20).made,[2,0,0])
})
test('a copy of a character has none of the meshes that the game added to it',()=>{
    assert.deepEqual(heldBy(9).copy,[13756,13744])
})
test('one skin object of a character can be copied alone',()=>{
    assert.deepEqual(heldBy(10).alone,true)
})
test('one skin object that left its character can be copied',()=>{
    assert.deepEqual(heldBy(12).left,true)
})
test('a skin that left its character stays usable after the character is destroyed',()=>{
    assert.equal(typeof heldBy(13).orphan,'number')
})
// Life and death (life() in app/clone.blood): 300 random steps of spawns, changes and destroys, a frame after each.
// The probe takes small blocks, so that the holes of a used heap count as free. With large blocks they read as a leak.
function lived(seed,rounds,older) {
    const run=files(game()); run.e.life(seed,rounds,older)
    const size=run.e.memory.buffer.byteLength
    let free=0
    while(run.e.memory.buffer.byteLength===size) { run.e.cells(47n); free+=48 }
    return size-free
}
test('life and death: random steps stop nothing, and a second run of the same steps keeps no memory',()=>{
    const seed=1
    // Every step.
    lived(seed,1,1)
    // Without the steps that hit older faults which keep memory.
    const one=lived(seed,1,0), two=lived(seed,2,0)
    // A second run measured 8 KiB. The rest of a used heap, not a leak of one object: a character is over 50 KiB.
    assert.ok(two-one<32*1024,`${two-one} bytes more after a second run`)
})
const run=runs('game') ? game() : undefined
const json=run?.values('json'), prefs=run?.values('prefs'), texts=run?.values('text')
// Unity imports each file again (Vorbis, quality 100), so its samples are close to the file, not equal.
test('Resources gives the AudioClips of Unity',()=>{
    const want=section('#audio')
    assert.ok(Object.keys(want).length>0,'the golden file has no audio values: run tools/oracle/run')
    const got=files(game()).values('audio')
    for(const [key,value] of Object.entries(want)) {
        if(!key.endsWith('.data')) {
            const bare=v=>Array.isArray(v)?v.map(bare):typeof v==='string'?v.replace(/^AudioClip /,''):typeof v==='number'?Math.round(v*1e5)/1e5:v
            assert.deepEqual(bare(got[key]),bare(value),key)
            continue
        }
        // Peak and root mean square: a shift of one sample fails both or the second.
        const errors=value.map((v,i)=>Math.abs(v-got[key][i])), peak=Math.max(...errors)
        const rms=Math.hypot(...errors)/Math.sqrt(errors.length)
        assert.ok(peak<0.04 && rms<0.01,key+' differs: peak '+peak+', rms '+rms)
        assert.ok(Math.max(...got[key].map(Math.abs))>0.2,key+' is silent')
    }
})

test('JsonUtility writes and reads the text of Unity',()=>{
    const want=section('#json')
    for(const [key,value] of Object.entries(want)) if(String(value).startsWith('throws ')) {
        // Unity throws an ArgumentException. This engine logs it and keeps the default values.
        want[key]=key==='from.bigint'?want.t1:want['from.empty']
    }
    // Unity gives null for an empty text, and memory that it did not clear for a null struct in a list.
    want['from.blank']=want['from.empty']
    // A C# enum holds any number. An enum of this engine keeps its value for a number with no name.
    want['from.enums']=want['from.enums'].replace('"b":77','"b":0')
    assert.match(want['from.elements'],/"points":\[/)
    for(const side of [want,json]) side['from.elements']=side['from.elements'].replace(/"points":\[.*?\],"none"/,'"none"')
    equal(want,json)
})
test('PlayerPrefs equals Unity',()=>equal(section('#prefs'),prefs))
test('TextAsset equals Unity',()=>{
    const want=section('#text')
    // Unity throws for a size that is not a multiple of the type. This engine traps.
    delete want['data.odd']
    equal(want,texts)
})

// The color at a place of a PNG, as parts of its width and height.
function picture(file) { return pixels(readFileSync(file)) }
function pixels(d) {
    const width=d.readUInt32BE(16), height=d.readUInt32BE(20), n=d[25]===6?4:3, line=width*n, data=[]
    for(let at=8;at<d.length;at+=12+d.readUInt32BE(at)) if(d.toString('ascii',at+4,at+8)==='IDAT') data.push(d.subarray(at+8,at+8+d.readUInt32BE(at)))
    const raw=inflateSync(Buffer.concat(data)), rows=Buffer.alloc(line*height)
    for(let y=0;y<height;y++) for(let x=0;x<line;x++) {
        const a=x>=n?rows[y*line+x-n]:0, b=y?rows[(y-1)*line+x]:0, c=x>=n&&y?rows[(y-1)*line+x-n]:0, p=a+b-c
        const paeth=Math.abs(p-a)<=Math.abs(p-b)&&Math.abs(p-a)<=Math.abs(p-c)?a:Math.abs(p-b)<=Math.abs(p-c)?b:c
        rows[y*line+x]=raw[y*(line+1)+1+x]+[0,a,b,(a+b)>>1,paeth][raw[y*(line+1)]]
    }
    return (x,y)=>[...rows.subarray((Math.floor(y*height)*width+Math.floor(x*width))*n).subarray(0,3)]
}
// The PlayerPrefs bytes: a kind, a key with its length, and four bytes of an int.
function ints(data) {
    const out={}
    for(let at=0;at<data.length;) {
        const length=data.readUInt32LE(at+1), key=data.toString('utf8',at+5,at+5+length)
        assert.equal(data[at],1,key)
        out[key]=data.readInt32LE(at+5+length)
        at+=9+length
    }
    return out
}
// What the game found in Resources at its start: the bytes of a text, the width of a picture, the parts of a model
// and the samples of all AudioClips, as Unity counts them.
const sound=['pcm16','pcm8','float','aiff','flac','vorbis','mpeg'].reduce((sum,name)=>sum+(section('#audio')['audio.'+name]?.[1]??0),0)
const loaded={text:12,width:8,parts:3,sound}
// One run is one start of the game. The values are those of the run before, so each start adds one.
function restart(name,build,check) {
    test(name,{timeout:900000},async()=>{
        const root=mkdtempSync(join(tmpdir(),'ua015-restart-'))
        try { build(app('restart',root),root); await check(root) } finally { rmSync(root,{recursive:true,force:true}) }
    })
}
group='web'
restart('PlayerPrefs survives a restart in the browser',
    (source,root)=>execFileSync(resolve('tools/web/build'),[source],{cwd:root,stdio:'inherit'}),
    root=>browser(join(root,'dist'),async page=>{
        const read=async()=>ints(Buffer.from((await page.evaluate(()=>Object.values(localStorage)))[0],'base64'))
        // "saved" is the key of the Save call in the start of the game.
        const runs=count=>page.waitForFunction(count=>{
            const text=Object.values(localStorage)[0]
            return text && atob(text).includes('saved'+String.fromCharCode(count))
        },count)
        await runs(1)
        await page.reload()
        await runs(2)
        assert.deepEqual(await read(),{...loaded,saved:2,quit:1},'the page close of run 1 saved its last value')
    },async()=>{}))
group='game'
restart('PlayerPrefs survives a restart on Linux',
    (source,root)=>execFileSync('tools/native/build',[source,join(root,'linux')],{stdio:'inherit'}),
    root=>{
        const config=join(root,'config'), file=join(config,'unity3d/DefaultCompany/restart/prefs')
        const env={...process.env,XDG_CONFIG_HOME:config,STRESS_MODE:'capture',STRESS_FRAMES:'2',STRESS_OUT:join(root,'frame.png')}
        for(const run of [1,2]) {
            execFileSync(join(root,'linux/threeblood-host'), [],{env,timeout:60000,stdio:'inherit'})
            assert.deepEqual(ints(readFileSync(file)),{...loaded,saved:run,quit:run})
        }
        // The camera is at the origin and looks along z with a field of view of 60 degrees at 16:9.
        const at=picture(env.STRESS_OUT)
        const red=([r,g,b],where)=>assert.ok(r>60 && r>g*2 && r>b*2,where+' is not the red coat: '+[r,g,b])
        red(at(0.5,0.5),'the body'); red(at(0.403,0.5),'one arm'); red(at(0.597,0.5),'the other arm')
        const [r,g,b]=at(0.5,0.327)
        assert.ok(r>60 && g>r*0.45 && g<r && b<g,'the head is not skin: '+[r,g,b])
        // The chest of each rig is light gray (base color 0.8) in the light of the scene, not black.
        for(const [x,name] of [[0.07,'the ImportRig prefab'],[0.806,'the clone']]) {
            const [r,g,b]=at(x,0.444)
            assert.ok(r>60 && g>60 && b>60 && Math.abs(r-b)<50,name+' is not lit gray: '+[r,g,b])
        }
        const sky=at(0.5,0.05)
        assert.ok(sky[2]>sky[0]+15 && sky[0]>60,'no sky above the character: '+sky)
        const middle=at(0.256,0.5)
        assert.ok(Math.abs(middle[0]-112)<40 && Math.abs(middle[1]-96)<50 && Math.abs(middle[2]-200)<20,'the quad does not show the texture: '+middle)
    })
group='ktx2'
// The KTX2 model draws its red picture in the browser and on Linux, not only the shape of its quad.
test('the KTX2 model shows its texture, and two models their vertex colors, in the browser and on Linux',{timeout:900000},async()=>{
    const root=mkdtempSync(join(tmpdir(),'ua015-compressed-'))
    try {
        const source=app('compressed',root)
        writeFileSync(join(source,'assets/Resources/models/colored.glb'),coloredQuad([0,1,0],false))
        writeFileSync(join(source,'assets/Resources/models/colored_rig.glb'),coloredQuad([0,0,1],true))
        execFileSync(resolve('tools/web/build'),[source],{cwd:root,stdio:'inherit'})
        execFileSync('tools/native/build',[source,join(root,'linux')],{stdio:'inherit'})
        const shots=process.env.ASSETS_SHOTS
        if(shots) mkdirSync(shots,{recursive:true})
        const red=(at,where)=>{
            const [r,g,b]=at(0.5,0.5)
            assert.ok(r>60 && r>g*2 && r>b*2,where+' is not the red texture: '+[r,g,b])
            const left=at(0.15,0.5), right=at(0.85,0.5)
            assert.ok(left[1]>60 && left[1]>left[0]*2 && left[1]>left[2]*2,where+' has no green vertex colors on the model: '+left)
            assert.ok(right[2]>60 && right[2]>right[0]*2 && right[2]>right[1]*2,where+' has no blue vertex colors on the rig: '+right)
        }
        const png=join(root,'linux.png')
        const env={...process.env,XDG_CONFIG_HOME:join(root,'config'),STRESS_MODE:'capture',STRESS_FRAMES:'2',STRESS_OUT:png}
        execFileSync(join(root,'linux/threeblood-host'),[],{env,timeout:60000,stdio:'inherit'})
        if(shots) cpSync(png,join(shots,'compressed-linux.png'))
        red(picture(png),'the Linux picture')
        await browser(join(root,'dist'),async page=>{
            await page.setViewportSize({width:1280,height:720})
            await ready(page)
            let shot
            for(let i=0;i<60;i++) {
                await page.evaluate(async time=>{ await window.tick(time) },16*(i+1))
                shot=await page.locator('canvas').screenshot()
                const [r,g,b]=pixels(shot)(0.5,0.5)
                if(r>60 && r>g*2 && r>b*2) break
                await page.waitForTimeout(50)
            }
            assert.equal(await page.locator('p').textContent(),'')
            if(shots) writeFileSync(join(shots,'compressed-browser.png'),shot)
            red(pixels(shot),'the browser picture')
        },async page=>{ await hook(page) })
    } finally { rmSync(root,{recursive:true,force:true}) }
})
