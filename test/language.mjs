import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync, cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const golden = JSON.parse(readFileSync('test/golden/language/values.json'))
const work = mkdtempSync(join(tmpdir(), 'ua002-'))
try {
  // A picture app keeps its sky when the path to the repository has a link in it, as after a rename of the folder.
  symlinkSync(process.cwd(), join(work, 'link'))
  execFileSync('./tools/workspace', [join(work, 'sky'), 'test/objects/cubes'], { cwd: join(work, 'link'), env: { ...process.env, PWD: join(work, 'link') } })
  assert.match(readFileSync(join(work, 'sky/tools/entry/entry.blood'), 'utf8'), /setSkybox/)
  rmSync(join(work, 'link')); rmSync(join(work, 'sky'), { recursive: true })
  execFileSync('tools/workspace', [work, 'test/language/game'])
  // Keep the stand-ins isolated when parallel engine lanes merge.
  for (const file of readdirSync(join(work,'src'))) {
    if (!['state.blood','package.blood'].includes(file)) rmSync(join(work,'src',file), {recursive:true})
  }
  cpSync('test/language/engine.blood', join(work, 'src/engine.blood'))
  // The host entry needs the real player, and these builds have none.
  const list = join(work, 'workspace.blood')
  writeFileSync(list, readFileSync(list, 'utf8').replace(', "tools/entry"', ''))
  const build = [work, 'game', 'game.root', '--release', '--emit', 'cdylib', '--target', 'wasm32-unknown-unknown', '-o', 'game.wasm']
  function compile() {
    execFileSync('tools/lower/build', build, {stdio:'inherit'})
    const module = new WebAssembly.Module(readFileSync(join(work, 'game.wasm')))
    assert.deepEqual(WebAssembly.Module.imports(module), [])
    const e = new WebAssembly.Instance(module).exports
    e.__wasm_call_ctors()
    return e
  }
  const e = compile()
  for (const [i, key] of 'x equal name enabled cast clone flags duration lambda overload body speed step destroyed'.split(' ').entries()) {
    const actual = e.run(i, golden.dt)
    const expected = Number(golden[key])
    assert.ok(Math.abs(expected - actual) <= 1e-6 + Math.abs(expected)*1e-5, key + ' ' + actual + ' != ' + expected)
  }
  console.log('14 Unity values match')
  const tutorial = JSON.parse(readFileSync('test/golden/language/tutorial/values.json'))
  const docs = readFileSync('docs/language.md','utf8')
  const rows = docs.split('\n## ', 1)[0].split('\n').filter(row => row.startsWith('| ')).slice(1)
  assert.equal(rows.length,43)
  for (const row of rows) {
    for (const proof of row.split('|').at(-2).trim().split(', ')) {
      assert.ok(Object.hasOwn(golden, proof) || Object.hasOwn(tutorial, proof) || ['bad0','steps','listeners','unity','memory'].includes(proof), row)
    }
  }
  const output = readFileSync(join(work,'game/main.blood'),'utf8')
  const update = output.slice(output.indexOf('fn Mover.Update'),output.indexOf('fn Mover.Body'))
  assert.ok(update.includes('{ let receiver_1 = this.component.transform(); receiver_1.setPosition(UnityEngine.Vector3.op_Addition(receiver_1.position(), UnityEngine.Vector3.op_Multiply__Single(UnityEngine.Vector3.op_Multiply__Single(UnityEngine.Vector3.up(), this.speed()), UnityEngine.Time.deltaTime()))) }'))
  assert.doesNotMatch(update, /clone|alloc|copy/)
  const bytes = e.memory.buffer.byteLength
  for (let i = 0; i < 10000; i++) assert.equal(e.run(12,golden.dt), Math.fround(golden.dt*8))
  assert.equal(e.memory.buffer.byteLength, bytes)

  const bad = [
    ['rb.transform.position.x = 1', 'x'],
    ['rb.transform = rb.transform', 'transform'],
    ['rb.transform.positon', 'positon'],
    ['Vector3.new(1,2)', 'new'],
    ['Vector3.new(1,2,"3")', 'new'],
    ['Vector3.down', 'down'],
    ['rb.gameObject.transform = rb.transform', 'transform'],
    ['rb.gameObject.AddComponent<Vector3>()', 'AddComponent'],
    ['rb.GetComponent<Quaternion>()', 'GetComponent'],
    ['rb.transform.position.Missing()', 'Missing']
  ]
  const files = bad.map(([expr],i) => {
    const path = 'game/bad'+i+'.blood'
    writeFileSync(join(work,path), 'namespace game\nfn bad'+i+'(rb: Rigidbody) {\n    '+expr+'\n}\n')
    return path
  })
  const hash = createHash('sha256')
  for (const file of readdirSync('tools/lower').filter(name => name.endsWith('.blood')).sort()) hash.update(readFileSync('tools/lower/'+file))
  hash.update(readFileSync('src/ui/tailwind.blood'))
  hash.update(readFileSync('tools/lower/build'))
  const lower = resolve('.blood/lower-'+hash.digest('hex').slice(0,12))
  const failure = spawnSync(lower,['rewrite','src/engine.blood','--',...files],{cwd:work,encoding:'utf8'})
  assert.notEqual(failure.status,0)
  for (const [i,[expr,member]] of bad.entries()) {
    const pos = files[i]+':3:'+(5+expr.indexOf(member))
    assert.ok(failure.stdout.split('\n').some(line => line.includes(member) && line.endsWith(' at '+pos)), pos+' '+failure.stdout)
  }
  for (const path of files) rmSync(join(work,path))
  console.log('10 source positions and member names match')
  execFileSync('tools/gpu-lock',[process.execPath,'bench/language/run.mjs',work,lower],{stdio:'inherit'})
  execFileSync(resolve('.tools/threeblood/.tools/blood'), ['check','--db','.store','game.root'], {cwd:work,stdio:'inherit'})
  const game = join(work,'game')
  cpSync('test/language/tutorial/game',game,{recursive:true})
  const demo = compile()
  const keys = 'jump defaults hp chase follow score text last count first path total'.split(' ')
  for (const [i,key] of keys.entries()) assert.equal(demo.run(i),Number(tutorial[key]),key)
  const warm = demo.memory.buffer.byteLength
  for (let i = 0; i < 10000; i++) assert.equal(demo.run(11),tutorial.total)
  assert.equal(demo.memory.buffer.byteLength,warm,'owned fields leaked across destruction')
  console.log('12 tutorial results match, 10,000 destruction cycles without memory growth')

  // A multiline expression loses lines during lowering. Check the compiler's
  // location and the source excerpt after it, plus a lowerer error in the same file.
  const original = readFileSync('test/language/tutorial/game/scripts.blood','utf8')
    .replace('Vector3.new(axis * Speed, 0, 0)', 'Vector3.new(\n        axis * Speed,\n        0, 0)')
  for (const [line,reason] of [['let wrong: bool = this.title','type_mismatch'],['transform.positon = Vector3.up','positon']]) {
    cpSync('test/language/tutorial/game/main.blood',join(game,'main.blood'))
    const source = original.replace('this.last = .Some(points)',line)
    const number = source.split('\n').findIndex(l => l.trim() === line)+1
    writeFileSync(join(game,'scripts.blood'),source)
    const result = spawnSync('tools/lower/build',build,{encoding:'utf8'})
    const log = result.stderr
    assert.ok(result.status !== 0 && log.includes(reason) && log.includes('game/scripts.blood:'+number+':'), log)
    assert.ok(log.split('\n').some(l => l.trim() === number+' |     '+line),log)
  }
  console.log('Tutorial diagnostics point to original lines and text')
} finally { rmSync(work, {recursive:true, force:true}) }
