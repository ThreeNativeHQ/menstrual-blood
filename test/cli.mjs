// node test/cli.mjs [api|scaffold|starter|errors|check|check-time|run|stats|single|test|mcp|package|package-budget|clean|export|game]   The command-line tool and the download.
// Without a part it runs only api, scaffold, errors, check and run; stats needs a browser and the player, starter a web build and the player, single makes three web builds, check-time needs a quiet PC, mcp needs the network, and package, clean, export and game need Docker and minutes.
import assert from 'node:assert/strict'
import {execFileSync, spawn, spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {chmodSync, closeSync, copyFileSync, cpSync, createReadStream, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, readSync, realpathSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync, writeSync} from 'node:fs'
import {homedir, loadavg, tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {decodePng} from '../.tools/threeblood/test/png.mjs'
import {browser, gpuArgs} from './reference/browser.mjs'
import {hook, ready} from './reference/gpu.mjs'

const root = resolve(import.meta.dirname, '..')
const engine = join(root, 'tools/cli/engine')
// The invisible display of this PC, or Xvfb where it is missing.
const hidden = (process.env.PATH ?? '').split(':').some(dir => existsSync(join(dir, 'hidden-display')))
const display = (command, args) => hidden ? ['hidden-display', command, ...args] : ['xvfb-run', '-a', command, ...args]
const sleep = ms => new Promise(done => setTimeout(done, ms))

function tool(args, options = {}) {
  return spawnSync(engine, args, {encoding: 'utf8', ...options})
}

function ok(args, options) {
  const result = tool(args, options)
  assert.equal(result.status, 0, `engine ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`)
  return result.stdout + result.stderr
}

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'cli test-'))
}

function newGame(dir, folder) {
  const game = join(dir, folder)
  ok(['new', game], {cwd: dir})
  return game
}

async function startProcess(command, args, options) {
  const child = spawn(command, args, {stdio: ['ignore', 'pipe', 'pipe'], detached: true, ...options})
  child.output = ''
  child.stdout.on('data', data => { child.output += data })
  child.stderr.on('data', data => { child.output += data })
  return child
}

function waitForExit(child, timeout) {
  if (child.exitCode !== null || child.signalCode) return Promise.resolve(true)
  return new Promise(done => {
    const onExit = () => { clearTimeout(timer); done(true) }
    const timer = setTimeout(() => { child.off('exit', onExit); done(false) }, timeout)
    child.once('exit', onExit)
  })
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode) return
  try { process.kill(-child.pid, 'SIGTERM') } catch {}
  if (await waitForExit(child, 5000)) return
  try { process.kill(-child.pid, 'SIGKILL') } catch {}
  await waitForExit(child, 5000)
}

async function waitForOutput(child, test, what, timeout = 400000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (test(child.output)) return
    if (child.exitCode !== null || child.signalCode) throw Error(what + ' ended early:\n' + child.output)
    await sleep(100)
  }
  throw Error(what + ' timed out:\n' + child.output)
}

// PACKAGE_VERSION=0.1.0 tests the archive of that release in .package.
const pkgVersion = process.env.PACKAGE_VERSION ?? '0.0.1-test'
const mac = process.platform === 'darwin'
const pkgArchive = join(root, '.package', `unityengine-${pkgVersion}-${mac ? 'macos-arm64' : 'linux-x64'}.tar.xz`)
const pkgInstaller = join(root, '.package/install.sh')
const packNames = ['compiler', 'web', 'linux', 'windows', 'android']
const packFile = name => join(root, '.package', `unityengine-${pkgVersion}-linux-x64-${name}.tar.xz`)
const packName = name => `unityengine-${pkgVersion}-linux-x64-${name}.tar.xz`
const sha256File = file => createHash('sha256').update(readFileSync(file)).digest('hex')
function readBudgets() {
  const budgets = {}
  for (const match of readFileSync(join(root, 'tools/package-budget'), 'utf8').matchAll(/^(start|compiler|web|linux|windows|android|mac)=(\d+)$/gm))
    budgets[match[1]] = Number(match[2])
  for (const name of ['start', ...packNames, 'mac'])
    assert.ok(Number.isInteger(budgets[name]) && budgets[name] > 0, 'tools/package-budget has no plain byte budget for ' + name)
  return budgets
}

function scratchDir(prefix) {
  mkdirSync(join(root, '.package'), {recursive: true})
  return mkdtempSync(join(root, '.package', prefix))
}

function walkFiles(dir, rel = '') {
  const out = []
  for (const entry of readdirSync(join(dir, rel), {withFileTypes: true})) {
    const path = rel ? join(rel, entry.name) : entry.name
    if (entry.isDirectory()) out.push(...walkFiles(dir, path))
    else if (entry.isFile()) out.push(path)
  }
  return out
}

function ensurePackage() {
  let stale = !existsSync(pkgArchive) || !existsSync(pkgInstaller)
  if (!stale) {
    const built = statSync(pkgArchive).mtimeMs
    const listed = spawnSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'src', 'tools', 'examples/ring', 'examples/game', 'docs'], {encoding: 'utf8'})
    assert.equal(listed.status, 0, 'git ls-files failed:\n' + listed.stderr)
    for (const file of new Set(listed.stdout.split('\0').filter(Boolean))) {
      const path = join(root, file)
      if (existsSync(path) && statSync(path).mtimeMs >= built) {
        stale = true
        break
      }
    }
  }
  if (stale) {
    console.log(`package: building ${pkgVersion} with tools/package`)
    const result = spawnSync('nice', ['-n', '19', join(root, 'tools/package'), pkgVersion], {cwd: root, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
    assert.equal(result.status, 0, `tools/package ${pkgVersion} failed:\n${result.stdout}${result.stderr}`)
  }
  console.log(`package: using ${pkgArchive}`)
  return {archive: pkgArchive, installer: pkgInstaller, version: pkgVersion}
}

function unpackArchive(pkg) {
  const dir = scratchDir('cli-unpack-')
  const out = join(dir, 'unpacked')
  mkdirSync(out)
  const result = spawnSync('nice', ['-n', '19', 'tar', '-xJf', pkg.archive, '-C', out], {encoding: 'utf8'})
  assert.equal(result.status, 0, 'tar -xJf failed:\n' + result.stderr)
  return {dir, out, folder: join(out, `unityengine-${pkg.version}`)}
}

function startServer(entries) {
  let count = 0
  const requested = []
  return new Promise(done => {
    const server = createServer((req, res) => {
      count++
      const pathname = decodeURIComponent(req.url.split('?')[0])
      requested.push(pathname)
      const entry = entries[pathname]
      if (!entry) {
        res.writeHead(404)
        res.end()
        return
      }
      if (entry.slow) {
        const data = readFileSync(entry.file)
        res.writeHead(200, {'Content-Type': 'application/octet-stream'})
        let sent = 0
        const timer = setInterval(() => {
          if (sent >= data.length) {
            clearInterval(timer)
            res.end()
            return
          }
          const chunk = data.subarray(sent, sent + 4096)
          sent += chunk.length
          res.write(chunk)
        }, 100)
        res.on('close', () => clearInterval(timer))
      } else if (entry.file) {
        res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': statSync(entry.file).size})
        createReadStream(entry.file).pipe(res)
      } else {
        res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': entry.data.length})
        res.end(entry.data)
      }
    })
    server.listen(0, '127.0.0.1', () => done({server, url: `http://127.0.0.1:${server.address().port}`, requested: () => count, paths: () => requested.slice()}))
  })
}

function closeServer(server) {
  return new Promise(done => {
    server.close(() => done())
    server.closeAllConnections?.()
  })
}

function hasRed(file) {
  const {rgba} = decodePng(file)
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i] > 80 && rgba[i] > rgba[i + 1] * 1.6 && rgba[i] > rgba[i + 2] * 1.6) return true
  return false
}

// Adds a red box over the left half of the screen to the game in this folder. Yoga gives it its size.
const ADD_PANEL = `
mkdir -p assets/Resources
cat > assets/Resources/panel.uxml <<END
<ui:UXML xmlns:ui="UnityEngine.UIElements"><ui:VisualElement class="w-1/2 h-full bg-red-500" /></ui:UXML>
END
cat > panel.txt <<END
    let panel = GameObject.new("Panel").AddComponent<UIDocument>()
    panel.visualTreeAsset = Resources.Load<VisualTreeAsset>("panel")
END
sed -i "/^pub fn RuntimeInitializeOnLoadMethod/r panel.txt" main.blood
rm panel.txt
grep -q visualTreeAsset main.blood
`
const YOGA = 'Child already has a owner'

async function hasPanel(file) {
  const chrome = await chromium.launch()
  try {
    const page = await chrome.newPage()
    const [left, right] = await page.evaluate(async data => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      canvas.drawImage(bitmap, 0, 0)
      return [0.49, 0.51].map(x => [...canvas.getImageData(Math.floor(bitmap.width * x), Math.floor(bitmap.height / 2), 1, 1).data])
    }, readFileSync(file).toString('base64'))
    const red = pixel => [239, 68, 68].every((value, i) => Math.abs(pixel[i] - value) <= 2)
    return red(left) && !red(right)
  } finally {
    await chrome.close()
  }
}

async function moreThanOneColor(file) {
  const chrome = await chromium.launch()
  try {
    const page = await chrome.newPage()
    return await page.evaluate(async data => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
      const canvas = new OffscreenCanvas(64, 64).getContext('2d')
      canvas.drawImage(bitmap, 0, 0, 64, 64)
      const pixels = canvas.getImageData(0, 0, 64, 64).data
      const seen = new Set()
      for (let i = 0; i < pixels.length; i += 4) seen.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2])
      return seen.size > 1
    }, readFileSync(file).toString('base64'))
  } finally {
    await chrome.close()
  }
}

function api() {
  const dir = tempDir()
  try {
    const game = join(dir, 'new game')
    const printed = ok(['new', game], {cwd: dir})
    assert.ok(printed.trim().length > 0, 'new prints the next command')
    for (const file of ['project.json', 'package.blood', 'main.blood', 'scripts/spinner.blood', 'AGENTS.md', 'CLAUDE.md', '.gitignore'])
      assert.ok(existsSync(join(game, file)), 'new writes ' + file)
    for (const folder of ['scripts', 'assets/Resources'])
      assert.ok(statSync(join(game, folder)).isDirectory(), 'new makes ' + folder)
    assert.match(readFileSync(join(game, 'package.blood'), 'utf8'), /name: "new_game"/)
    assert.match(readFileSync(join(game, 'main.blood'), 'utf8'), /namespace new_game/)
    assert.equal(readFileSync(join(game, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n')
    assert.equal(readFileSync(join(game, '.gitignore'), 'utf8'), '/build/\n/downloads/*\n!/downloads/CREDITS.md\n')
    const agents = readFileSync(join(game, 'AGENTS.md'), 'utf8')
    assert.ok(agents.includes('engine build iphone'))
    assert.ok(agents.includes('engine api <words>'), 'AGENTS.md names the api search')
    assert.ok(agents.split('\n').filter(Boolean).length < 60, 'AGENTS.md has fewer than 60 lines')

    const link = join(dir, 'mytool')
    symlinkSync(engine, link)
    const linkedGame = join(dir, 'linked game')
    const linked = spawnSync(link, ['new', linkedGame], {cwd: dir, encoding: 'utf8'})
    assert.equal(linked.status, 0, `mytool new failed:\n${linked.stdout}${linked.stderr}`)
    const linkedAgents = readFileSync(join(linkedGame, 'AGENTS.md'), 'utf8')
    assert.ok(linkedAgents.includes('mytool api <words>'), 'AGENTS.md uses the command name:\n' + linkedAgents)
    assert.ok(!linkedAgents.includes('engine'), 'AGENTS.md has no placeholder command name:\n' + linkedAgents)

    const quotedParent = join(dir, 'quoted parent')
    mkdirSync(quotedParent)
    const quotedName = "a'$(x)"
    const quoted = ok(['new', quotedName], {cwd: quotedParent})
    const cdLine = quoted.split('\n').find(line => line.startsWith('cd '))
    assert.ok(cdLine, 'new prints a cd command:\n' + quoted)
    const cd = spawnSync('sh', ['-c', cdLine.split(' && ')[0] + ' && pwd -P'], {cwd: quotedParent, encoding: 'utf8'})
    assert.equal(cd.status, 0, 'the printed cd command works:\n' + cd.stderr)
    assert.equal(cd.stdout.trim(), realpathSync(join(quotedParent, quotedName)))

    const dot = join(dir, 'dot game')
    mkdirSync(dot)
    ok(['new', '.'], {cwd: dot})
    assert.match(readFileSync(join(dot, 'package.blood'), 'utf8'), /name: "dot_game"/)
    assert.match(readFileSync(join(dot, 'main.blood'), 'utf8'), /namespace dot_game/)

    spawnSync('git', ['init', '-q'], {cwd: game, encoding: 'utf8'})
    const ignore = spawnSync('git', ['check-ignore', 'build/x'], {cwd: game, encoding: 'utf8'})
    assert.equal(ignore.status, 0, 'git ignores build/')
    assert.equal(spawnSync('git', ['check-ignore', 'downloads/pack/model.glb'], {cwd: game, encoding: 'utf8'}).status, 0, 'git ignores the files in downloads/')
    assert.notEqual(spawnSync('git', ['check-ignore', 'downloads/CREDITS.md'], {cwd: game, encoding: 'utf8'}).status, 0, 'git keeps downloads/CREDITS.md')

    const bloom = ok(['api', 'bloom'], {cwd: game})
    assert.ok(bloom.includes('BloomNode.new'), bloom)
    assert.ok(bloom.includes('inputNode: N'), 'bloom shows the signature:\n' + bloom)
    assert.ok(bloom.includes('-> BloomNode'), 'bloom shows the return type:\n' + bloom)
    const raycast = ok(['api', 'raycast'], {cwd: game})
    assert.ok(raycast.includes('Physics.Raycast'), raycast)
    assert.ok(!raycast.includes('Physics.Raycast__'), 'raycast hides the overload suffix')
    const groups = ok(['api'], {cwd: game})
    for (const group of ['Unity', 'ThreeBlood', 'Own features'])
      assert.ok(groups.includes(group), 'api lists ' + group + ':\n' + groups)
    const groupLines = groups.trimEnd().split('\n')
    const ownAt = groupLines.indexOf('Own features')
    assert.ok(ownAt >= 0, 'api lists Own features:\n' + groups)
    const own = groupLines.slice(ownAt + 1).map(line => line.trim().split(': ')[0])
    assert.deepEqual(own, ['NetworkDriver.Connect(url, payload)', 'NetworkDriver.GetTransport', 'NetworkSettings.WithApplicationProtocol', 'NetworkSettings.WithServerCertificateHash'], 'the list of Own features')
    for (const word of ['websocket', 'webtransport', 'udp', 'multiplayer', 'server']) {
        const found = ok(['api', word], {cwd: game})
        for (const name of [...own.slice(1), 'NetworkDriver.Connect(d: NetworkDriver, url: str, payload: str = "")'])
            assert.ok(found.includes(name), `api ${word} finds ${name}:\n${found}`)
    }
    assert.ok(groups.includes('api raycast') && groups.includes('api bloom'), 'api shows example searches')
    const guides = [...groups.matchAll(/^\s+(?:language|threeblood|sculpt|ui): (.+)$/gm)].map(match => match[1].trim())
    assert.equal(guides.length, 4, 'api prints the paths of the four guides:\n' + groups)
    for (const path of guides) assert.ok(existsSync(path), 'the guide that api prints exists: ' + path)
    const sourceFolder = /^\s+folder: (.+)$/m.exec(groups)
    assert.ok(sourceFolder && existsSync(sourceFolder[1]), 'api prints the folder of the source paths:\n' + groups)
    const onBefore = ok(['api', 'onBeforeRender'], {cwd: game})
    assert.ok(onBefore.includes('ThreeBlood.onBeforeRender'), onBefore)
    assert.ok(!onBefore.includes('bridge()'), 'api prints signatures without bodies:\n' + onBefore)
    const bodyOnly = tool(['api', 'bridge'], {cwd: game})
    assert.equal(bodyOnly.status, 1, 'api does not match words in function bodies:\n' + bodyOnly.stdout + bodyOnly.stderr)
    const none = tool(['api', 'zzz_no_such_name'], {cwd: game})
    assert.equal(none.status, 1, 'a search without a result exits 1')
    assert.ok((none.stdout + none.stderr).trim().length > 0, 'a search without a result says so')

    const taken = join(dir, 'taken')
    mkdirSync(taken)
    writeFileSync(join(taken, 'keep.txt'), 'keep')
    const before = readdirSync(taken).sort()
    const refused = tool(['new', taken], {cwd: dir})
    assert.equal(refused.status, 1, 'new refuses a folder with files')
    assert.ok((refused.stdout + refused.stderr).trim().length > 0, 'new refusal has a message')
    assert.deepEqual(readdirSync(taken).sort(), before)
    assert.equal(readFileSync(join(taken, 'keep.txt'), 'utf8'), 'keep')

    const reserved = tool(['new', join(dir, 'web')], {cwd: dir})
    assert.equal(reserved.status, 1, 'new refuses a reserved name')
    assert.ok(!existsSync(join(dir, 'web')), 'a reserved name makes no folder')
    const namedGame = join(dir, 'game')
    ok(['new', namedGame], {cwd: dir})
    assert.match(readFileSync(join(namedGame, 'package.blood'), 'utf8'), /name: "game"/)
    for (const suffix of ['é', 'café']) {
      const nonAscii = join(dir, suffix)
      const nonAsciiResult = tool(['new', nonAscii], {cwd: dir, env: {...process.env, LC_ALL: 'en_US.UTF-8'}})
      assert.equal(nonAsciiResult.status, 0, `new ${suffix} failed:\n${nonAsciiResult.stdout}${nonAsciiResult.stderr}`)
      const pkgName = /name: "([^"]*)"/.exec(readFileSync(join(nonAscii, 'package.blood'), 'utf8'))[1]
      assert.match(pkgName, /^[A-Za-z0-9_]+$/, `the name of ${suffix} is ASCII: ${pkgName}`)
    }
    const dashGame = join(dir, '-x')
    const dash = ok(['new', '-x'], {cwd: dir})
    for (const file of ['package.blood', 'main.blood', 'AGENTS.md', 'CLAUDE.md', '.gitignore'])
      assert.ok(existsSync(join(dashGame, file)), 'new -x writes ' + file)
    assert.match(readFileSync(join(dashGame, 'package.blood'), 'utf8'), /name: "_x"/)
    const dashCd = dash.split('\n').find(line => line.startsWith('cd '))
    assert.ok(dashCd, 'new -x prints a cd command:\n' + dash)
    const dashCheck = spawnSync('sh', ['-c', dashCd.split(' && ')[0] + ' && pwd -P'], {cwd: dir, encoding: 'utf8'})
    assert.equal(dashCheck.status, 0, 'the printed cd command works for -x:\n' + dashCheck.stderr)
    assert.equal(dashCheck.stdout.trim(), realpathSync(dashGame))
    for (const name of ['fn', 'test']) {
      const keyword = tool(['new', join(dir, name)], {cwd: dir})
      assert.equal(keyword.status, 1, `new refuses the Blood keyword ${name}`)
      assert.ok((keyword.stdout + keyword.stderr).trim().length > 0, 'the refusal has a message')
      assert.ok(!existsSync(join(dir, name)), `a refused keyword makes no folder: ${name}`)
    }
    console.log('api: new, api and the groups work')
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

async function errors() {
  const dir = tempDir()
  try {
    const game = newGame(dir, 'error app')
    const outside = tool(['build', 'web'], {cwd: dir})
    assert.equal(outside.status, 1, 'build outside a game exits 1')
    assert.ok((outside.stdout + outside.stderr).trim().length > 0, 'build outside a game says why')

    ok(['build', 'web'], {cwd: game})
    const index = join(game, 'build/web/index.html')
    assert.ok(existsSync(index), 'build web writes build/web')
    const good = readFileSync(index)
    const sentinel = join(game, 'build/web/keep.txt')
    writeFileSync(sentinel, 'last good')

    const main = join(game, 'main.blood')
    const original = readFileSync(main, 'utf8')
    const bad = 'noSuchName'
    const addition = (original.endsWith('\n') ? '' : '\n') + `pub fn Bad() {\n    let x = ${bad} // "game/hero"\n}\n`
    writeFileSync(main, original + addition)
    const lines = readFileSync(main, 'utf8').split('\n')
    const line = lines.findIndex(text => text.includes(bad)) + 1
    const column = lines[line - 1].indexOf(bad) + 1
    const broken = tool(['build', 'web'], {cwd: game})
    assert.notEqual(broken.status, 0, 'the bad build fails')
    const text = broken.stdout + broken.stderr
    assert.ok(text.includes('main.blood'), text)
    assert.ok(text.includes(`main.blood:${line}:${column}`), `the error is at ${line}:${column}:\n${text}`)
    assert.ok(!text.includes('game/main.blood'), 'the error path is the user file')
    assert.ok(text.includes('"game/hero"'), 'the source line keeps "game/hero":\n' + text)
    assert.ok(!readdirSync(join(game, 'build')).some(name => name.startsWith('.web.')), 'the failed build removes its temporary folder')
    assert.ok(existsSync(sentinel), 'the last good build stays')
    assert.ok(readFileSync(index).equals(good), 'the last good page stays')

    writeFileSync(main, original)
    const interrupted = await startProcess(engine, ['build', 'web'], {cwd: game})
    try {
      await sleep(2000)
      assert.ok(readdirSync(join(game, 'build')).some(name => name.startsWith('.web.')), 'the running build has a temporary folder')
      process.kill(-interrupted.pid, 'SIGINT')
      assert.ok(await waitForExit(interrupted, 10000), 'the build ends after SIGINT:\n' + interrupted.output)
      assert.ok(interrupted.exitCode !== null && interrupted.exitCode !== 0, 'SIGINT makes the build fail with a code:\n' + interrupted.output)
      assert.ok(!readdirSync(join(game, 'build')).some(name => name.startsWith('.web.')), 'SIGINT removes the temporary folder:\n' + interrupted.output)
    } finally {
      await stopProcess(interrupted)
    }
    console.log(`errors: the bad build names main.blood:${line}:${column} and keeps the last good build`)
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

// engine check finds the errors of a build without a program: in the files of the game and without a change there.
async function check() {
  const dir = tempDir()
  try {
    const game = newGame(dir, 'check app')
    const path = realpathSync(game)
    const temp = join(dir, 'temp')
    mkdirSync(temp)
    const run = () => tool(['check'], {cwd: game, env: {...process.env, TMPDIR: temp}})
    // The folders of mktemp. The compiler keeps its own empty lock files there, as in each build.
    const left = () => readdirSync(temp).filter(name => name.startsWith('tmp.'))
    const snapshot = () => readdirSync(game, {recursive: true}).sort()
      .map(name => [name, statSync(join(game, name)).isFile() ? readFileSync(join(game, name), 'base64') : null])
    const passes = () => {
      const before = snapshot()
      const result = run()
      assert.equal(result.status, 0, `engine check of a good game failed:\n${result.stdout}${result.stderr}`)
      assert.deepEqual(snapshot(), before, 'engine check changes no file in the game')
      assert.deepEqual(left(), [], 'engine check removes its temporary folder')
    }
    const fails = (file, what) => {
      const before = snapshot()
      const result = run()
      const text = result.stdout + result.stderr
      assert.equal(result.status, 1, `${what} exits 1:\n${text}`)
      assert.ok(text.includes(file), `${what} names ${file}:\n${text}`)
      assert.deepEqual(snapshot(), before, 'engine check changes no file in the game')
      assert.deepEqual(left(), [], 'engine check removes its temporary folder')
      return text
    }
    passes()

    for (const [what, name, statement, word] of [
      ['a wrong type', 'scripts/spinner.blood', 'let x: i32 = "text"', '"text"'],
      ['a wrong name', 'main.blood', 'let x = noSuchName', 'noSuchName'],
    ]) {
      const file = join(game, name)
      const good = readFileSync(file, 'utf8')
      writeFileSync(file, `${good.trimEnd()}\npub fn Bad() {\n    ${statement}\n}\n`)
      const line = readFileSync(file, 'utf8').split('\n').findIndex(text => text.includes(word)) + 1
      const text = fails(`${path}/${name}:${line}:`, what)
      assert.ok(!text.includes(`(game/`) && !text.includes(` game/`), `${what} shows only paths of the game:\n${text}`)
      writeFileSync(file, good)
    }
    rmSync(join(game, 'CLAUDE.md'))
    assert.ok(fails('CLAUDE.md', 'a missing project file').includes(path), 'the message names the game folder')
    console.log('check: good and wrong games, no change in the game')
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

// The time of engine check against a build. It measures time, so tools/ci does not run it.
async function checkTime() {
  const dir = tempDir()
  try {
    const game = newGame(dir, 'time app')
    // Three runs of each command in turn, each after an edit of one line. The first build fills the caches and does not count.
    const script = join(game, 'scripts/spinner.blood')
    const edit = speed => writeFileSync(script, readFileSync(script, 'utf8').replace(/speed: f32 = [\d.]+/, `speed: f32 = ${speed}.0`))
    const seconds = args => {
      const began = performance.now()
      ok(args, {cwd: game})
      return (performance.now() - began) / 1000
    }
    ok(['build', 'linux'], {cwd: game})
    const checks = [], builds = []
    for (let i = 1; i <= 3; i++) {
      edit(90 + i)
      const source = readFileSync(script, 'utf8')
      assert.match(source, new RegExp(`speed: f32 = ${90 + i}\\.0`), 'the edit changes one line')
      checks.push(seconds(['check']))
      builds.push(seconds(['build', 'linux']))
    }
    const median = list => [...list].sort((a, b) => a - b)[1]
    const times = `check ${checks.map(s => s.toFixed(1)).join(', ')} s, build linux ${builds.map(s => s.toFixed(1)).join(', ')} s, load ${loadavg()[0].toFixed(1)}`
    assert.ok(median(checks) * 2 <= median(builds), 'engine check takes at most half of the time of a build: ' + times)
    console.log('check-time: ' + times)
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

// A game of release 0.1.0: the five files that engine new wrote before the project scaffold (origin/main tools/cli/engine).
function oldGame(dir, folder) {
  const game = join(dir, folder)
  mkdirSync(game)
  writeFileSync(join(game, 'package.blood'), `Package {
    name: "old_game"
    src: "."
    entry: "old_game.root"
    deps: [Dep { name: "UnityEngine", caps: [] }]
    caps: []
}
`)
  writeFileSync(join(game, 'main.blood'), `// A ring of cubes that turn and bounce, with one light and shadows.
namespace old_game
pub fn root() {}

pub struct Spinner { component: Component, speed: f32 = 90.0, phase: f32 = 0.0 }

fn Spinner.Update(mut this: Spinner) {
    transform.Rotate(Vector3.up * this.speed * Time.deltaTime)
    let p = transform.position
    transform.position = Vector3.new(p.x, 1 + Mathf.Abs(Mathf.Sin(Time.time * 2 + this.phase)), p.z)
}

fn paint(go: GameObject, color: Color) {
    let material = Material.new(Shader.Find("Standard"))
    material.color = color
    go.GetComponent<MeshRenderer>().sharedMaterial = material
}

pub fn RuntimeInitializeOnLoadMethod() {
    let camera = GameObject.new("Main Camera").AddComponent<Camera>()
    camera.transform.position = Vector3.new(0, 7, -11)
    camera.transform.LookAt(Vector3.new(0, 1, 0))

    let sun = GameObject.new("Sun").AddComponent<Light>()
    sun.type = LightType.Directional
    sun.shadows = LightShadows.Soft
    sun.transform.rotation = Quaternion.Euler(50, -30, 0)

    let ground = GameObject.CreatePrimitive(PrimitiveType.Plane)
    ground.transform.localScale = Vector3.new(2, 1, 2)
    paint(ground, Color.new(0.35, 0.4, 0.45))

    for i: i32 in 0..12 {
        let angle = i.to_f32() * Mathf.PI / 6
        let cube = GameObject.CreatePrimitive(PrimitiveType.Cube)
        cube.transform.position = Vector3.new(Mathf.Cos(angle) * 4, 1, Mathf.Sin(angle) * 4)
        paint(cube, Color.HSVToRGB(i.to_f32() / 12, 0.75, 0.95))
        let spinner = cube.AddComponent<Spinner>()
        spinner.phase = angle
    }
}
`)
  writeFileSync(join(game, 'AGENTS.md'), `# Game project
Build for the browser: \`engine build web\`
Build for Linux: \`engine build linux\`
Build for Windows or Android: \`engine setup windows\` one time, then \`engine build windows\`, and the same with \`android\`. macOS and iOS need a Mac.
Run the Linux player: \`engine run\`
Serve the game in the browser: \`engine run web\`
Before you write your own system, or when a Unity name is missing, run \`engine api <words>\`.
`)
  writeFileSync(join(game, 'CLAUDE.md'), '@AGENTS.md\n')
  writeFileSync(join(game, '.gitignore'), '/build/\n')
  return game
}

// AC-2, AC-3 and AC-4: the layout of a new game, its agent instructions, the check of each build and engine init.
async function scaffold() {
  const dir = tempDir()
  try {
    // AC-4 and AC-1: new writes each file and folder of the layout.
    const game = newGame(dir, 'scaffold app')
    for (const file of ['project.json', 'package.blood', 'main.blood', 'scripts/spinner.blood', 'AGENTS.md', 'CLAUDE.md', '.gitignore', '.mcp.json', '.codex/config.toml'])
      assert.ok(existsSync(join(game, file)), 'new writes ' + file)
    for (const folder of ['scripts', 'assets/Resources', '.codex'])
      assert.ok(statSync(join(game, folder)).isDirectory(), 'new makes the folder ' + folder)
    assert.deepEqual(JSON.parse(readFileSync(join(game, 'project.json'), 'utf8')), {scaffold: 1}, 'project.json says scaffold 1')
    assert.match(readFileSync(join(game, 'scripts/spinner.blood'), 'utf8'), /^namespace scaffold_app$/m, 'spinner.blood has the namespace of main.blood')
    assert.match(readFileSync(join(game, 'main.blood'), 'utf8'), /^namespace scaffold_app$/m)

    const agents = readFileSync(join(game, 'AGENTS.md'), 'utf8')
    assert.ok(agents.split('\n').filter(Boolean).length < 60, 'AGENTS.md has fewer than 60 lines')
    const order = ['Unity API', 'ThreeBlood', 'Pure Blood'].map(word => agents.indexOf(word))
    assert.ok(order.every(at => at >= 0) && order[0] < order[1] && order[1] < order[2], 'AGENTS.md names the three APIs in order:\n' + agents)
    assert.ok(agents.includes('api <words>'), 'AGENTS.md names api <words>:\n' + agents)
    assert.equal(readFileSync(join(game, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n')

    // Take the script example out of AGENTS.md, put it in scripts/ and build the game.
    const lines = agents.split('\n')
    const from = lines.findIndex(line => line.trim() === '## A script')
    assert.ok(from >= 0, 'AGENTS.md has a script section:\n' + agents)
    const example = []
    for (const line of lines.slice(from + 1)) {
      if (line.startsWith('    ')) example.push(line.slice(4))
      else if (line.trim() === '' && example.length) example.push('')
      else if (example.length) break
    }
    while (example.length && example.at(-1) === '') example.pop()
    assert.ok(example.length >= 3, 'AGENTS.md has an indented script example:\n' + agents)
    const namespace = readFileSync(join(game, 'main.blood'), 'utf8').split('\n').find(line => line.startsWith('namespace '))
    assert.ok(namespace, 'main.blood has the namespace line')
    writeFileSync(join(game, 'scripts/mover.blood'), namespace + '\n\n' + example.join('\n') + '\n')

    // AC-12: take the two examples out of docs/sculpt.md, put them in scripts/ and show the barrel from a camera with Turntable.
    const guide = readFileSync(join(root, 'docs/sculpt.md'), 'utf8')
    const blocks = [...guide.matchAll(/^```blood\n([\s\S]*?)\n```$/gm)].map(match => match[1])
    assert.equal(blocks.length, 2, 'docs/sculpt.md has two blood examples')
    writeFileSync(join(game, 'scripts/barrel.blood'), namespace + '\n\n' + blocks[0] + '\n')
    writeFileSync(join(game, 'scripts/turntable.blood'), namespace + '\n\n' + blocks[1] + '\n')
    const scene = model => `${namespace}
pub fn root() {}

pub fn RuntimeInitializeOnLoadMethod() {
    let camera = GameObject.new("Main Camera").AddComponent<Camera>()
    camera.AddComponent<Turntable>()
    let sun = GameObject.new("Sun").AddComponent<Light>()
    sun.type = LightType.Directional
    sun.shadows = LightShadows.Soft
    sun.transform.rotation = Quaternion.Euler(50, -30, 0)
    GameObject.new("Mover").AddComponent<Mover>()
${model}
}
`
    writeFileSync(join(game, 'main.blood'), scene('    Barrel()'))
    // One build holds the example of AGENTS.md and the example of docs/sculpt.md.
    ok(['build', 'web'], {cwd: game})
    assert.ok(existsSync(join(game, 'build/web/index.html')), 'the new game builds for web with the example scripts')

    // AC-12: the two pictures of the barrel show it from different sides.
    const evidence = process.env.EVIDENCE_SHOTS
    if (evidence) mkdirSync(evidence, {recursive: true})
    const noWindow = {...process.env}
    delete noWindow.DISPLAY
    delete noWindow.WAYLAND_DISPLAY
    const sides = [join(dir, 'barrel-1.png'), join(dir, 'barrel-2.png')]
    for (const [i, file] of sides.entries()) {
      const shot = tool(['shot', file, String(i + 1)], {cwd: game, env: noWindow})
      assert.equal(shot.status, 0, `engine shot ${i + 1} failed:\n` + shot.stdout + shot.stderr)
      assert.ok(existsSync(file), 'engine shot wrote ' + file)
      assert.ok(await moreThanOneColor(file), `the barrel picture at ${i + 1} s has more than one color`)
    }
    assert.ok(!readFileSync(sides[0]).equals(readFileSync(sides[1])), 'the pictures of 1 and 2 seconds show the barrel from different sides')
    if (evidence) for (const [i, file] of sides.entries()) copyFileSync(file, join(evidence, `barrel-${i + 1}.png`))

    // tools/workspace leaves downloads/, build/ and dist* out of its copy of the app.
    const copy = join(dir, 'copy app')
    cpSync(game, copy, {recursive: true, filter: path => !path.startsWith(join(game, 'build'))})
    mkdirSync(join(copy, 'downloads/audio'), {recursive: true})
    writeFileSync(join(copy, 'downloads/audio/bell.wav'), 'x')
    mkdirSync(join(copy, 'build'), {recursive: true})
    writeFileSync(join(copy, 'build/old.txt'), 'x')
    mkdirSync(join(copy, 'dist-old'), {recursive: true})
    writeFileSync(join(copy, 'dist-old/index.html'), 'x')
    const workspace = join(dir, 'workspace')
    execFileSync(join(root, 'tools/workspace'), [workspace, copy], {encoding: 'utf8'})
    assert.ok(existsSync(join(workspace, 'game/main.blood')), 'the workspace has the app')
    for (const gone of ['downloads', 'build', 'dist-old'])
      assert.ok(!existsSync(join(workspace, 'game', gone)), 'the workspace copy leaves out ' + gone)

    // AC-2: each missing file stops each way to build, names the file and engine init, and writes no output.
    const out = join(dir, 'out')
    mkdirSync(out)
    const list = ['project.json', 'package.blood', 'main.blood', 'AGENTS.md', 'CLAUDE.md']
    for (const file of list) {
      const app = join(dir, 'missing ' + file)
      cpSync(game, app, {recursive: true, filter: path => !path.startsWith(join(game, 'build'))})
      rmSync(join(app, file))
      const before = Object.fromEntries([...list.filter(name => name !== file), '.mcp.json', '.codex/config.toml'].map(name => [name, readFileSync(join(app, name))]))
      const ways = [
        ['engine build web', () => tool(['build', 'web'], {cwd: app})],
        ['engine run', () => tool(['run'], {cwd: app})],
        ['tools/web/build', () => spawnSync(join(root, 'tools/web/build'), [app], {cwd: out, encoding: 'utf8'})],
        ['tools/native/build', () => spawnSync(join(root, 'tools/native/build'), [app, join(out, 'linux')], {cwd: out, encoding: 'utf8'})],
      ]
      for (const [label, run] of ways) {
        const result = run()
        const text = (result.stdout ?? '') + (result.stderr ?? '')
        assert.notEqual(result.status, 0, `${label} with ${file} missing must fail:\n` + text)
        assert.ok(text.includes(file), `${label} names ${file}:\n` + text)
        assert.ok(text.includes('engine init'), `${label} names engine init:\n` + text)
        assert.ok(!existsSync(join(app, 'build')), `${label} writes no build/ with ${file} missing`)
        assert.ok(!existsSync(join(out, 'dist')) && !existsSync(join(out, 'linux')), `${label} writes no output with ${file} missing`)
      }

      // AC-3: engine init repairs the case, and changes no byte of a file that exists.
      const repaired = ok(['init'], {cwd: app})
      assert.ok(existsSync(join(app, file)), `engine init writes ${file} again`)
      for (const [name, bytes] of Object.entries(before)) {
        assert.ok(readFileSync(join(app, name)).equals(bytes), `engine init changes no byte of ${name}`)
        assert.ok(repaired.includes('kept: ' + name), `engine init prints kept: ${name}:\n` + repaired)
      }
      if (file === 'package.blood') assert.match(readFileSync(join(app, file), 'utf8'), /name: "scaffold_app"/, 'init takes the name from the namespace of main.blood')
      if (file === 'main.blood') assert.match(readFileSync(join(app, file), 'utf8'), /^namespace scaffold_app$/m, 'init takes the name from package.blood')
      const checked = spawnSync(join(root, 'tools/cli/check'), [app], {encoding: 'utf8'})
      assert.equal(checked.status, 0, `the repaired project passes the check:\n` + checked.stdout + checked.stderr)
    }

    // AC-3: engine init repairs a game of release 0.1.0, and keeps each file that exists.
    const old = oldGame(dir, 'old game')
    const oldFiles = ['package.blood', 'main.blood', 'AGENTS.md', 'CLAUDE.md', '.gitignore']
    const before = Object.fromEntries(oldFiles.map(name => [name, readFileSync(join(old, name))]))
    const output = ok(['init'], {cwd: old})
    for (const name of oldFiles) {
      assert.ok(output.includes('kept: ' + name), 'init prints kept: ' + name + ':\n' + output)
      assert.ok(readFileSync(join(old, name)).equals(before[name]), 'init changes no byte of ' + name)
    }
    assert.deepEqual(JSON.parse(readFileSync(join(old, 'project.json'), 'utf8')), {scaffold: 1}, 'init writes project.json')
    assert.ok(statSync(join(old, 'scripts')).isDirectory() && statSync(join(old, 'assets/Resources')).isDirectory(), 'init makes the folders')
    assert.ok(!existsSync(join(old, 'scripts/spinner.blood')), 'an existing game gets no sample script')
    ok(['build', 'web'], {cwd: old})
    assert.ok(existsSync(join(old, 'build/web/index.html')), 'the repaired game of release 0.1.0 builds')

    // engine init in an empty folder writes the full project, with the name of the folder.
    const fresh = join(dir, 'fresh game')
    mkdirSync(fresh)
    ok(['init'], {cwd: fresh})
    for (const file of ['project.json', 'package.blood', 'main.blood', 'scripts/spinner.blood', 'AGENTS.md', 'CLAUDE.md', '.gitignore'])
      assert.ok(existsSync(join(fresh, file)), 'init writes ' + file)
    assert.match(readFileSync(join(fresh, 'package.blood'), 'utf8'), /name: "fresh_game"/, 'init takes the name from the folder')
    assert.match(readFileSync(join(fresh, 'main.blood'), 'utf8'), /^namespace fresh_game$/m)
    console.log('scaffold: new writes the layout and the example compiles; each missing file stops each build; init repairs it and keeps the files that exist')
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

// AC-9, AC-10 and AC-11: the MCP servers of a new game. This part needs the network: npx downloads each package.
const mcpNames = ['assets', 'game-references', 'animation', 'sculpt', 'devtools']

// PRD-047: engine new --game makes a complete small game with a test of its win and one of its loss.
// GAME_SHOTS=<folder> keeps the picture.
function starter() {
  const dir = tempDir()
  const read = (folder, file) => readFileSync(join(folder, file))
  const snapshot = folder => walkFiles(folder).sort().map(file => file + ' ' + createHash('sha256').update(read(folder, file)).digest('hex'))
  try {
    const sample = join(root, 'examples/game')
    const game = join(dir, 'my-game')
    ok(['new', game, '--game'], {cwd: dir})
    const scripts = readdirSync(sample).filter(file => file.endsWith('.blood') && !['main.blood', 'package.blood'].includes(file))
    const blood = ['main.blood', ...scripts.map(file => 'scripts/' + file), 'tests/lose.blood', 'tests/win.blood']
    const files = walkFiles(game).sort()
    assert.deepEqual(files, [...blood, '.codex/config.toml', '.gitignore', '.mcp.json', 'AGENTS.md', 'CLAUDE.md', 'package.blood', 'project.json',
      'assets/LICENSE.md', 'assets/Resources/models/warden.glb'].sort(), 'new --game writes the project, and no C# twin')
    for (const file of blood) assert.match(read(game, file).toString(), /^namespace my_game$/m, file + ' has the namespace of the project')
    for (const file of ['assets/LICENSE.md', 'assets/Resources/models/warden.glb'])
      assert.ok(read(game, file).equals(read(sample, file)), file + ' has the bytes of the sample')
    for (const file of files) assert.doesNotMatch(file + '\n' + read(game, file).toString('latin1'), /gem[ _-]?run/i, file + ' has the name of the sample game')

    const before = snapshot(game)
    ok(['init'], {cwd: game})
    assert.deepEqual(snapshot(game), before, 'engine init changes no file of a complete game')

    // Without the flag, new still writes the ring example.
    const plain = newGame(dir, 'plain')
    assert.deepEqual(walkFiles(plain).sort(), ['.codex/config.toml', '.gitignore', '.mcp.json', 'AGENTS.md', 'CLAUDE.md', 'main.blood', 'package.blood', 'project.json', 'scripts/spinner.blood'])
    for (const file of ['main.blood', 'scripts/spinner.blood'])
      assert.equal(read(plain, file).toString(), read(join(root, 'examples/ring'), file).toString().replace(/^namespace ring$/m, 'namespace plain'))

    ok(['build', 'web'], {cwd: game})
    assert.ok(existsSync(join(game, 'build/web/app.wasm')), 'the web build')
    const shots = process.env.GAME_SHOTS
    if (shots) mkdirSync(shots, {recursive: true})
    const picture = join(shots ? resolve(shots) : dir, 'starter.png')
    ok(['shot', picture, '3'], {cwd: game})
    // A gem is cyan and an enemy is red: nothing else in the sample has these colors.
    const {rgba} = decodePng(picture)
    let cyan = 0, red = 0
    for (let i = 0; i < rgba.length; i += 4) {
      const [r, g, b] = rgba.subarray(i, i + 3)
      if (b > 150 && g > 150 && r < 0.6 * g) cyan++
      if (r > 100 && r > 1.8 * g && r > 1.8 * b) red++
    }
    assert.ok(cyan > 20 && red > 20, `the picture shows a gem (${cyan} cyan pixels) and an enemy (${red} red pixels)`)

    const passed = ok(['test'], {cwd: game})
    for (const name of ['WinAndRestart', 'LoseToWarden']) assert.match(passed, new RegExp(`^TEST ${name} passed frame \\d+$`, 'm'))
    const manager = join(game, 'scripts/gameManager.blood'), source = readFileSync(manager, 'utf8')
    assert.match(source, /^ +this\.score \+= 1\n/m)
    writeFileSync(manager, source.replace(/^ +this\.score \+= 1\n/m, ''))
    const broken = tool(['test', 'WinAndRestart'], {cwd: game})
    assert.equal(broken.status, 1, 'the test of the win fails when a gem is not counted:\n' + broken.stdout + broken.stderr)
    assert.match(broken.stdout, /^TEST WinAndRestart failed assertion frame \d+$/m)
    assert.match(broken.stderr, /the game did not count it/)
    console.log('starter: new --game makes a game that builds, that one test wins and starts again and one loses')
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

function readMcpJson(file) {
  const servers = {}
  for (const [name, server] of Object.entries(JSON.parse(readFileSync(file, 'utf8')).mcpServers ?? {}))
    servers[name] = {command: server.command, args: server.args ?? [], env: server.env ?? {}}
  return servers
}

// The part of TOML that engine new writes: [mcp_servers.<name>] and [mcp_servers.<name>.env], with JSON values.
function readCodexToml(file) {
  const servers = {}
  let table = null
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    let m
    if ((m = /^\[mcp_servers\.([A-Za-z0-9_-]+)\]$/.exec(line))) {
      table = servers[m[1]] = {...(servers[m[1]] ?? {}), env: servers[m[1]]?.env ?? {}}
      continue
    }
    if ((m = /^\[mcp_servers\.([A-Za-z0-9_-]+)\.env\]$/.exec(line))) {
      servers[m[1]] = servers[m[1]] ?? {env: {}}
      table = servers[m[1]].env = servers[m[1]].env ?? {}
      continue
    }
    const at = line.indexOf('=')
    assert.ok(at > 0 && table, 'codex.toml line: ' + line)
    table[line.slice(0, at).trim()] = JSON.parse(line.slice(at + 1).trim())
  }
  for (const server of Object.values(servers)) {
    server.args ??= []
    server.env ??= {}
    server.command ??= null
    server.startup_timeout_sec ??= null
  }
  return servers
}

// An MCP server started with the written command, args and env: JSON lines on its stdin and stdout.
function startMcpServer(name, spec, cwd) {
  const child = spawn(spec.command, spec.args, {cwd, env: {...process.env, ...spec.env}, stdio: ['pipe', 'pipe', 'pipe'], detached: true})
  const server = {name, child, next: 1, answers: new Map(), stderr: '', buffer: ''}
  child.stdout.on('data', data => {
    server.buffer += data
    let at
    while ((at = server.buffer.indexOf('\n')) >= 0) {
      const line = server.buffer.slice(0, at).trim()
      server.buffer = server.buffer.slice(at + 1)
      if (!line) continue
      try {
        const message = JSON.parse(line)
        if (message.id !== undefined) server.answers.set(message.id, message)
      } catch {}
    }
  })
  child.stderr.on('data', data => { server.stderr = (server.stderr + data).slice(-4000) })
  server.send = message => child.stdin.write(JSON.stringify(message) + '\n')
  server.wait = async (id, timeout = 90000) => {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (server.answers.has(id)) return server.answers.get(id)
      if (child.exitCode !== null || child.signalCode) throw Error(`${name} ended before the answer ${id} (${child.exitCode ?? child.signalCode}):\n` + server.stderr)
      await sleep(100)
    }
    throw Error(`${name} gave no answer ${id} in ${timeout} ms:\n` + server.stderr)
  }
  server.call = (method, params, timeout) => {
    const id = server.next++
    server.send({jsonrpc: '2.0', id, method, params})
    return server.wait(id, timeout)
  }
  return server
}

function resultText(answer) {
  return (answer?.result?.content ?? []).map(part => part.text ?? '').join('\n')
}

async function mcp() {
  const dir = tempDir(), servers = []
  const evidence = process.env.EVIDENCE_SHOTS
  if (evidence) mkdirSync(evidence, {recursive: true})
  let web = null
  try {
    const game = newGame(dir, 'mcp app')
    // AC-9: the two files name the same servers, commands, args and env.
    const claude = readMcpJson(join(game, '.mcp.json'))
    const codex = readCodexToml(join(game, '.codex/config.toml'))
    assert.deepEqual(Object.keys(claude).sort(), [...mcpNames].sort(), '.mcp.json has the five servers')
    assert.deepEqual(Object.keys(codex).sort(), [...mcpNames].sort(), '.codex/config.toml has the same servers')
    for (const name of mcpNames) {
      assert.equal(claude[name].command, 'npx', 'the command of ' + name + ' is npx')
      assert.equal(codex[name].command, claude[name].command, 'the command of ' + name)
      assert.deepEqual(codex[name].args, claude[name].args, 'the args of ' + name)
      assert.deepEqual(codex[name].env, claude[name].env, 'the env of ' + name)
      assert.equal(codex[name].startup_timeout_sec, 90, 'startup_timeout_sec of ' + name)
    }
    for (const [name, pkg] of [['assets', 'threenative-asset-mcp@0.24.2'], ['animation', 'threenative-animation-mcp@0.1.42'], ['sculpt', 'threenative-sculpt-mcp@0.2.4']])
      assert.deepEqual(claude[name].args, ['-y', pkg], 'the args of ' + name)
    assert.deepEqual(claude.assets.env, {ASSET_DOWNLOAD_DIR: './downloads', AUDIO_DOWNLOAD_DIR: './downloads/audio'}, 'the env of assets')
    assert.match(claude.devtools.args[1], /^chrome-devtools-mcp@\d/, 'the package of devtools: ' + claude.devtools.args[1])
    for (const flag of ['--headless', '--isolated', '--no-usage-statistics', '--no-performance-crux', '--viewport=1280x720',
      '--chromeArg=--enable-unsafe-webgpu', '--chromeArg=--use-angle=swiftshader', '--chromeArg=--enable-features=Vulkan',
      '--chromeArg=--use-vulkan=swiftshader', '--chromeArg=--use-webgpu-adapter=swiftshader'])
      assert.ok(claude.devtools.args.includes(flag), 'the devtools args name ' + flag)

    // AC-9: each server starts with the written command, args and env, and lists its tools. All five at once, 90 s each.
    const started = Date.now()
    for (const name of mcpNames) {
      const server = startMcpServer(name, claude[name], game)
      servers.push(server)
      server.send({jsonrpc: '2.0', id: server.next++, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'cli-test', version: '1.0'}}})
      server.send({jsonrpc: '2.0', method: 'notifications/initialized'})
      server.send({jsonrpc: '2.0', id: server.next++, method: 'tools/list', params: {}})
    }
    const lists = {}
    for (const server of servers) {
      const init = await server.wait(1, Math.max(1000, 90000 - (Date.now() - started)))
      assert.ok(init.result?.serverInfo, `${server.name} initialize:\n` + JSON.stringify(init).slice(0, 1000))
      const list = await server.wait(2, Math.max(1000, 90000 - (Date.now() - started)))
      const tools = (list.result?.tools ?? []).map(tool => tool.name)
      assert.ok(tools.length > 0, `${server.name} lists its tools:\n` + JSON.stringify(list).slice(0, 1000))
      lists[server.name] = tools
    }
    for (const tool of ['asset_search', 'sketchfab_search_models', 'asset_import_unity'])
      assert.ok(lists.assets.includes(tool), 'the assets server has the tool ' + tool)
    console.log('mcp: the five servers start with the written command and list their tools')

    // AC-9: engine init keeps the two files that exist, also after an edit.
    writeFileSync(join(game, '.mcp.json'), readFileSync(join(game, '.mcp.json'), 'utf8') + '\n')
    const edited = readFileSync(join(game, '.mcp.json'))
    const codexBytes = readFileSync(join(game, '.codex/config.toml'))
    const kept = ok(['init'], {cwd: game})
    assert.ok(kept.includes('kept: .mcp.json'), 'init prints kept: .mcp.json:\n' + kept)
    assert.ok(kept.includes('kept: .codex/config.toml'), 'init prints kept: .codex/config.toml:\n' + kept)
    assert.ok(readFileSync(join(game, '.mcp.json')).equals(edited), 'init changes no byte of .mcp.json')
    assert.ok(readFileSync(join(game, '.codex/config.toml')).equals(codexBytes), 'init changes no byte of .codex/config.toml')

    // AC-10: the model that the assets server downloads shows in the picture of engine shot.
    const assets = servers.find(server => server.name === 'assets')
    const answer = await assets.call('tools/call', {name: 'asset_download_file', arguments: {
      provider: 'polyfork', url: 'https://polyfork.dev/cdn/dwarf-knight-base.glb', fileName: 'dwarf-knight.glb', acceptLicense: true,
    }}, 180000)
    assert.ok(answer.result && !answer.result.isError, 'asset_download_file:\n' + JSON.stringify(answer).slice(0, 2000))
    const downloaded = JSON.parse((answer.result.content ?? []).find(part => part.type === 'text')?.text ?? '{}')
    assert.ok(downloaded.path && existsSync(downloaded.path), 'the model arrived: ' + JSON.stringify(downloaded).slice(0, 600))
    assert.ok(downloaded.path.startsWith(join(game, 'downloads')), 'the model is in downloads/: ' + downloaded.path)
    copyFileSync(downloaded.path, join(game, 'assets/Resources/dwarf-knight.glb'))

    // The prefab is inactive: Instantiate makes the copy that shows (examples/game/gameManager.blood).
    const noWindow = {...process.env}
    delete noWindow.DISPLAY
    delete noWindow.WAYLAND_DISPLAY
    const scene = model => `namespace mcp_app

pub fn root() {}

pub fn RuntimeInitializeOnLoadMethod() {
    let camera = GameObject.new("Main Camera").AddComponent<Camera>()
    camera.transform.position = Vector3.new(0, 1.2, -4)
    camera.transform.LookAt(Vector3.new(0, 0.7, 0))
    let sun = GameObject.new("Sun").AddComponent<Light>()
    sun.type = LightType.Directional
    sun.shadows = LightShadows.Soft
    sun.transform.rotation = Quaternion.Euler(50, -30, 0)
${model}
}
`
    const pictures = [['no-model.png', scene('')], ['dwarf-knight.png', scene('    Instantiate(Resources.Load<GameObject>("dwarf-knight"))')]]
    for (const [name, main] of pictures) {
      writeFileSync(join(game, 'main.blood'), main)
      const shot = tool(['shot', join(dir, name), '1'], {cwd: game, env: noWindow})
      assert.equal(shot.status, 0, `engine shot with ${name} failed:\n` + shot.stdout + shot.stderr)
      assert.ok(existsSync(join(dir, name)), 'engine shot wrote ' + name)
      assert.ok(await moreThanOneColor(join(dir, name)), 'the picture ' + name + ' has more than one color')
    }
    assert.ok(!readFileSync(join(dir, 'no-model.png')).equals(readFileSync(join(dir, 'dwarf-knight.png'))), 'the downloaded model shows in the picture')
    // The knight has no texture: its red tabard is in the vertex colors.
    assert.ok(hasRed(join(dir, 'dwarf-knight.png')) && !hasRed(join(dir, 'no-model.png')), 'the downloaded model has its colors')
    if (evidence) for (const [name] of pictures) copyFileSync(join(dir, name), join(evidence, name))
    console.log('mcp: the downloaded dwarf-knight shows in the picture of engine shot')

    // AC-11: the devtools server opens the page of engine run web, gets a WebGPU adapter and takes a picture.
    web = await startProcess(engine, ['run', 'web'], {cwd: game})
    await waitForOutput(web, output => /http:\/\/127\.0\.0\.1:\d+/.test(output), 'engine run web')
    const address = web.output.match(/http:\/\/127\.0\.0\.1:\d+\/?/)[0]
    const devtools = servers.find(server => server.name === 'devtools')
    const opened = await devtools.call('tools/call', {name: 'new_page', arguments: {url: address}}, 180000)
    const pageText = resultText(opened)
    const pageId = Number(/^(\d+): .*\[selected\]$/m.exec(pageText)?.[1])
    assert.ok(Number.isInteger(pageId) && pageId > 0, 'new_page prints the pageId:\n' + pageText)
    const evaluate = async source => {
      const result = await devtools.call('tools/call', {name: 'evaluate_script', arguments: {pageId, function: source}}, 120000)
      const text = resultText(result)
      const block = /```json\n([\s\S]*?)\n```/.exec(text)
      if (!block) return text
      try { return JSON.parse(block[1]) } catch { return text }
    }
    // A windowless browser gets WebGPU from the software driver on this PC, which is slow: give the page time.
    let drawn = false
    const page = join(dir, 'devtools-page.png')
    const deadline = Date.now() + 60000
    while (Date.now() < deadline) {
      const state = JSON.parse(await evaluate('async () => JSON.stringify({p: (document.querySelector("p") || {}).textContent || "", gpu: await (async () => { const a = await navigator.gpu.requestAdapter(); return a ? "adapter:" + (a.info?.vendor ?? "?") + "/" + (a.info?.architecture ?? "?") : "adapter:none" })()})'))
      console.log('devtools page:', JSON.stringify(state))
      assert.notEqual(state.gpu, 'adapter:none', 'the page has a WebGPU adapter: ' + JSON.stringify(state))
      assert.equal(state.p, '', 'the page reports an error: ' + state.p)
      const result = await devtools.call('tools/call', {name: 'take_screenshot', arguments: {pageId, filePath: page}}, 120000)
      assert.ok(result.result && !result.result.isError, 'take_screenshot:\n' + JSON.stringify(result).slice(0, 1000))
      assert.ok(existsSync(page), 'take_screenshot writes ' + page)
      if (await moreThanOneColor(page)) { drawn = true; break }
      await sleep(10000)
    }
    assert.ok(drawn, 'the page drew a picture that is more than one color: ' + page)
    if (evidence) copyFileSync(page, join(evidence, 'devtools-page.png'))
    console.log('mcp: the five servers list their tools, the assets model shows in engine shot, and devtools sees the page with WebGPU')
  } finally {
    await stopProcess(web)
    for (const server of servers) {
      try { process.kill(-server.child.pid, 'SIGKILL') } catch {}
    }
    rmSync(dir, {recursive: true, force: true})
  }
}

async function run() {
  const dir = tempDir(), processes = []
  try {
    const game = newGame(dir, 'run app')
    const web = await startProcess(engine, ['run', 'web'], {cwd: game})
    processes.push(web)
    await waitForOutput(web, text => /http:\/\/127\.0\.0\.1:\d+/.test(text), 'engine run web')
    const address = web.output.match(/http:\/\/127\.0\.0\.1:\d+\/?/)[0]
    const chrome = await chromium.launch({args: gpuArgs})
    try {
      const page = await chrome.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await hook(page)
      const response = await page.goto(address)
      assert.equal(await page.evaluate(() => crossOriginIsolated), true, 'the page is cross-origin isolated')
      assert.equal(response.headers()['cross-origin-opener-policy'], 'same-origin')
      assert.equal(response.headers()['cross-origin-embedder-policy'], 'require-corp')
      assert.equal(response.headers()['cache-control'], 'no-store')
      await ready(page)
      let time = 0
      for (let i = 0; i < 60; i++) {
        await page.evaluate(t => window.tick(t), time += 1000 / 60)
        await page.waitForTimeout(20)
      }
      assert.equal(await page.locator('p').textContent(), '')
      assert.deepEqual(errors, [])
      assert.ok(await page.evaluate(() => window.stats.draws) > 0, 'the page draws')
      const type = await page.evaluate(async () => (await fetch('./app.wasm')).headers.get('content-type'))
      assert.equal(type, 'application/wasm')
    } finally {
      await chrome.close()
    }
    await stopProcess(web)

    const png = join(dir, 'frame.png')
    const [command, ...runArgs] = display(engine, ['run'])
    const linux = await startProcess(command, runArgs, {
      cwd: game,
      env: {...process.env, STRESS_MODE: 'capture', STRESS_FRAMES: '30', STRESS_OUT: png},
    })
    processes.push(linux)
    assert.ok(await waitForExit(linux, 600000), 'engine run ends after the captured frames:\n' + linux.output)
    assert.equal(linux.exitCode, 0, 'engine run failed:\n' + linux.output)
    assert.ok(existsSync(png), 'the Linux player wrote a picture')
    assert.ok(await moreThanOneColor(png), 'the Linux picture has more than one color')

    // AC-8: engine shot writes a picture after a number of seconds, and opens no window on the desktop.
    const shotGame = newGame(dir, 'shot app')
    const noWindow = {...process.env}
    delete noWindow.DISPLAY
    delete noWindow.WAYLAND_DISPLAY
    const first = join(dir, 'a.png'), second = join(dir, 'b.png')
    for (const [file, seconds] of [[first, '1'], [second, '3']]) {
      const shot = tool(['shot', file, seconds], {cwd: shotGame, env: noWindow})
      assert.equal(shot.status, 0, `engine shot ${seconds} failed:\n` + shot.stdout + shot.stderr)
      assert.ok(existsSync(file), `engine shot ${seconds} wrote ${file}`)
      assert.ok(await moreThanOneColor(file), `the picture of shot ${seconds} has more than one color`)
    }
    assert.ok(!readFileSync(first).equals(readFileSync(second)), 'the pictures of 1 and 3 seconds differ')
    // A relative file name is relative to the folder of the caller, and the default is 2 seconds.
    const relative = tool(['shot', 'frame.png'], {cwd: shotGame, env: noWindow})
    assert.equal(relative.status, 0, 'engine shot with the default seconds failed:\n' + relative.stdout + relative.stderr)
    assert.ok(existsSync(join(shotGame, 'frame.png')), 'shot writes a relative name in the folder of the caller')
    // A name that is not a .png is refused before the build, and no file of the game is touched.
    const nameGame = newGame(dir, 'shot name')
    const mainBefore = readFileSync(join(nameGame, 'main.blood'))
    for (const name of ['main.blood', 'picture.jpg']) {
      const refused = tool(['shot', name, '1'], {cwd: nameGame, env: noWindow})
      assert.notEqual(refused.status, 0, `shot refuses the file name ${name}`)
      assert.ok((refused.stdout + refused.stderr).trim().length > 0, `shot says why it refuses ${name}`)
      assert.ok(!existsSync(join(nameGame, 'build')), `shot refuses ${name} before the build`)
    }
    assert.ok(readFileSync(join(nameGame, 'main.blood')).equals(mainBefore), 'shot keeps main.blood')
    // Seconds that are not a positive number are refused, and write no picture.
    const bad = join(dir, 'bad.png')
    for (const seconds of ['0', '-1', 'abc', '', '1e2', '.']) {
      const refused = tool(['shot', bad, seconds], {cwd: shotGame, env: noWindow})
      assert.notEqual(refused.status, 0, `shot refuses the seconds '${seconds}'`)
      assert.ok((refused.stdout + refused.stderr).trim().length > 0, `shot says why '${seconds}' is refused`)
      assert.ok(!existsSync(bad), `shot writes no picture for the seconds '${seconds}'`)
    }
    console.log('run: the browser page is isolated and draws, and the Linux player draws')
  } finally {
    for (const child of processes) await stopProcess(child)
    rmSync(dir, {recursive: true, force: true})
  }
}

// engine run --stats: one line each second, for the web page and the Linux player. Without the flag it writes none.
// The limit itself is tested in test/frameTiming.mjs, so this part checks the form of the line and the time between lines.
const statsLine = /^stats: \d+ fps, cpu (\d+\.\d ms|n\/a), gpu (\d+\.\d ms|n\/a), limit (TargetFrameRate|CPU|GPU|Unknown)$/

// The first line can wait for the shaders of the first frames, so the time between lines counts from the second one.
function checkStats(lines, where) {
  for (const {text} of lines) assert.match(text, statsLine, where)
  const gaps = lines.slice(2).map((line, i) => line.at - lines[i + 1].at)
  for (const gap of gaps) assert.ok(gap > 800 && gap < 1600, `${where}: one line each second, not after ${gaps.map(Math.round)} ms`)
  console.log(`stats: ${where}: ${lines.at(-1).text} (${gaps.map(Math.round).join(', ')} ms)`)
}

async function until(test, what, timeout = 60000) {
  const deadline = Date.now() + timeout
  while (!test()) {
    assert.ok(Date.now() < deadline, what())
    await sleep(100)
  }
}

async function stats() {
  const dir = tempDir(), processes = []
  try {
    const game = newGame(dir, 'stats app')
    const pages = []
    for (const flag of [['--stats'], []]) {
      const web = await startProcess(engine, ['run', 'web', ...flag], {cwd: game})
      processes.push(web)
      await waitForOutput(web, text => /http:\/\/127\.0\.0\.1:\d+\/\S*\n/.test(text), 'engine run web')
      const address = web.output.match(/http:\/\/127\.0\.0\.1:\d+\/\S*/)[0]
      assert.equal(new URL(address).search, flag.length ? '?stats' : '', 'the address of engine run web ' + flag.join(''))
      pages.push(readFileSync(join(game, 'build/web/app.wasm')))
      const chrome = await chromium.launch({args: gpuArgs})
      try {
        const page = await chrome.newPage()
        const lines = [], errors = []
        page.on('pageerror', error => errors.push(error.message))
        page.on('console', message => { if (message.text().startsWith('stats:')) lines.push({text: message.text(), at: performance.now()}) })
        if (flag.length) {
          await page.goto(address)
          await until(() => lines.length >= 4, () => `web: 4 lines, not ${lines.length}: ${errors}`)
          checkStats(lines, 'web')
          // A device without timestamps cannot measure the time of the graphics card.
          await page.close()
          const blind = await chrome.newPage()
          await blind.addInitScript(() => {
            const request = GPUAdapter.prototype.requestDevice
            GPUAdapter.prototype.requestDevice = function (desc) {
              return request.call(this, {...desc, requiredFeatures: [...desc?.requiredFeatures ?? []].filter(f => f !== 'timestamp-query')})
            }
          })
          const without = []
          blind.on('console', message => { if (message.text().startsWith('stats:')) without.push(message.text()) })
          await blind.goto(address)
          await until(() => without.length >= 2, () => 'web without timestamps: 2 lines')
          for (const text of without) assert.match(text, /^stats: \d+ fps, cpu \d+\.\d ms, gpu n\/a, limit (TargetFrameRate|CPU|Unknown)$/)
          console.log('stats: web without timestamps: ' + without.at(-1))
        } else {
          // Frames of 2.5 seconds, with the time that the test gives.
          await hook(page)
          await page.goto(address)
          await ready(page)
          for (let i = 1; i <= 150; i++) await page.evaluate(t => window.tick(t), i * 1000 / 60)
          await page.waitForTimeout(500)
          assert.ok(await page.evaluate(() => window.stats.draws) > 0, 'web without the flag: the page draws')
          assert.deepEqual(lines, [], 'web without the flag: no line')
        }
        assert.deepEqual(errors, [])
      } finally {
        await chrome.close()
      }
      await stopProcess(web)
    }
    assert.ok(pages[0].equals(pages[1]), 'the flag builds no other page')

    const [command, ...args] = display(engine, ['run', '--stats'])
    const player = await startProcess(command, args, {cwd: game})
    processes.push(player)
    const lines = []
    let rest = ''
    player.stderr.on('data', data => {
      const parts = (rest + data).split('\n')
      rest = parts.pop()
      for (const text of parts) if (text.startsWith('stats:')) lines.push({text, at: performance.now()})
    })
    await until(() => lines.length >= 4, () => `Linux: 4 lines, not ${lines.length}:\n${player.output}`, 600000)
    checkStats(lines, 'Linux')
    await stopProcess(player)

    // Frames of 2.5 seconds, with a fixed step.
    const [plain, ...plainArgs] = display(engine, ['run'])
    const quiet = await startProcess(plain, plainArgs, {cwd: game,
      env: {...process.env, STRESS_MODE: 'capture', STRESS_STEP: '16.667', STRESS_FRAMES: '150', STRESS_OUT: join(dir, 'frame.png')}})
    processes.push(quiet)
    assert.ok(await waitForExit(quiet, 600000), 'Linux without the flag ends:\n' + quiet.output)
    assert.equal(quiet.exitCode, 0, quiet.output)
    assert.ok(!quiet.output.includes('stats:'), 'Linux without the flag: no line:\n' + quiet.output)
  } finally {
    for (const child of processes) await stopProcess(child)
    rmSync(dir, {recursive: true, force: true})
  }
}

// engine build web --single writes build/<name>.html, and build/web is the same as without the flag (PRD-044, AC-5).
async function single() {
  const dir = tempDir()
  try {
    const game = newGame(dir, 'one page')
    const build = join(game, 'build'), web = join(build, 'web'), page = join(build, 'one_page.html')
    const hashes = () => walkFiles(web).sort().map(file => `${file} ${createHash('sha256').update(readFileSync(join(web, file))).digest('hex')}`)

    ok(['build', 'web'], {cwd: game})
    assert.deepEqual(readdirSync(build), ['web'], 'build web without the flag writes only the folder')
    const plain = hashes()
    ok(['build', 'web', '--single'], {cwd: game})
    assert.deepEqual(readdirSync(build).sort(), ['one_page.html', 'web'], 'build web --single writes the page beside the folder, and nothing else')
    assert.deepEqual(hashes(), plain, 'the folder has the same bytes as without the flag')
    const good = readFileSync(page)
    assert.ok(good.includes('id="single-files"'), 'the page holds the files of the build')

    // Another build of this game replaces build/web while the packer runs: the page still has the files of its own build.
    const other = join(dir, 'bin')
    mkdirSync(other)
    writeFileSync(join(other, 'node'), `#!/bin/sh
case "$1" in */tools/web/single)
    rm -rf "${web}" && mkdir -p "${web}"
    echo '<script src="./other.js"></script>' > "${web}/index.html"
    echo 'other build' > "${web}/other.js" ;;
esac
exec "${process.execPath}" "$@"
`)
    chmodSync(join(other, 'node'), 0o755)
    ok(['build', 'web', '--single'], {cwd: game, env: {...process.env, PATH: `${other}:${process.env.PATH}`}})
    assert.ok(!readFileSync(page, 'utf8').includes('other build'), 'the page has the files of another build')
    assert.ok(readFileSync(page).equals(good), 'the page is the one of this build')
    assert.deepEqual(hashes(), plain, 'the folder is the one of this build')

    const main = join(game, 'main.blood')
    writeFileSync(main, readFileSync(main, 'utf8') + '\npub fn Bad() {\n    let x = noSuchName\n}\n')
    const broken = tool(['build', 'web', '--single'], {cwd: game})
    assert.equal(broken.status, 1, 'the bad build fails:\n' + broken.stdout + broken.stderr)
    assert.ok(readFileSync(page).equals(good), 'the last good page stays')
    assert.deepEqual(readdirSync(build).sort(), ['one_page.html', 'web'], 'the failed build leaves nothing')

    for (const args of [['linux', '--single'], ['web', '--other'], ['--single']]) {
      const result = tool(['build', ...args], {cwd: game})
      assert.equal(result.status, 2, `build ${args.join(' ')} is a usage error:\n${result.stdout}${result.stderr}`)
      assert.match(result.stderr, /^usage:/)
    }
    console.log(`single: build/one_page.html is ${good.length} bytes, build/web has the same ${plain.length} files, a bad build keeps the page`)
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

function packagePart() {
  const budgets = readBudgets()
  const pkg = mac ? {archive: pkgArchive, version: pkgVersion} : ensurePackage()
  const size = statSync(pkg.archive).size
  const archiveBudget = mac ? budgets.mac : budgets.start
  assert.ok(size <= archiveBudget, `the archive is ${size} bytes, over its ${archiveBudget} byte budget`)
  const names = spawnSync('tar', ['-tJf', pkg.archive], {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
  assert.equal(names.status, 0, 'tar -tJf failed:\n' + names.stderr)
  const listing = names.stdout.split('\n').filter(Boolean)
  const verbose = spawnSync('tar', ['--numeric-owner', '-tvJf', pkg.archive], {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
  assert.equal(verbose.status, 0, 'tar -tvJf failed:\n' + verbose.stderr)
  for (const line of verbose.stdout.split('\n').filter(Boolean)) {
    const owner = mac ? /^\S+\s+\d+\s+(\d+)\s+(\d+)\s/.exec(line) : /^\S+\s+(\d+)\/(\d+)\s/.exec(line)
    assert.ok(owner, 'unexpected tar line: ' + line)
    assert.equal(owner[1], '0', 'owner is not 0: ' + line)
    assert.equal(owner[2], '0', 'group is not 0: ' + line)
  }
  const top = `unityengine-${pkg.version}/`
  for (const name of listing) {
    assert.ok(name.startsWith(top), 'archive entry outside the top folder: ' + name)
    const first = name.slice(top.length).split('/')[0]
    assert.ok(!['test', 'rivals', 'api', 'bench'].includes(first), `the archive has ${first}/ at its top`)
    assert.ok(!name.includes(homedir()), 'an archive path has the home folder: ' + name)
  }
  const {dir, folder} = unpackArchive(pkg)
  try {
    const licenseFiles = {
      Unicode: 'Blood-Unicode.txt', notices: 'Blood-third-party-notices.txt', Blood: 'Blood.txt', ThreeBlood: 'ThreeBlood.txt', 'three.js': 'three.js.txt',
      Box3D: 'Box3D.txt', Recast: 'Recast.txt', ACL: 'ACL.txt', 'blood-3d-formats': 'blood-3d-formats.txt', Draco: 'Draco.txt', stb: 'stb.txt', Wuffs: 'Wuffs.txt',
      dr_libs: 'dr_libs.txt', meshoptimizer: 'meshoptimizer.txt', LLVM: 'LLVM.txt', 'wasi-libc': 'wasi-libc.txt',
      glibc: 'glibc.txt', libgcc: 'libgcc.txt', DirectXShaderCompiler: 'DirectXShaderCompiler.txt',
      SDL: 'SDL.txt', 'wgpu-native': 'wgpu-native.txt', 'Rust crates': 'crates.txt',
    }
    const macSkipped = new Set(['LLVM', 'wasi-libc', 'glibc', 'libgcc', 'DirectXShaderCompiler'])
    for (const [label, file] of Object.entries(licenseFiles)) {
      if (mac && macSkipped.has(label)) continue
      const path = join(folder, 'licenses', file)
      assert.ok(existsSync(path), 'missing license: ' + label)
      assert.ok(readFileSync(path, 'utf8').trim().length > 0, 'empty license: ' + label)
    }
    if (mac) {
      for (const part of ['toolchain', 'sysroot', 'prebuilt/linux', '.tools/threeblood/host/native/sound'])
        assert.ok(!existsSync(join(folder, part)), 'unexpected ' + part)
      const paths = [root, homedir(), tmpdir()].map(path => Buffer.from(path))
      const leaks = walkFiles(folder).filter(file => {
        const data = readFileSync(join(folder, file))
        return paths.some(path => data.includes(path))
      })
      assert.deepEqual(leaks, [], 'files with build paths')
      const licenses = readFileSync(join(folder, 'licenses/crates.txt'), 'utf8')
      assert.match(licenses, /^web-audio-api /m)
      assert.match(licenses, /^wgpu-core /m)
      assert.match(licenses, /Mozilla Public License Version 2.0/)
      console.log('package: Mac archive has licenses and no build paths')
      return
    }
    const three = realpathSync(join(root, '.tools/threeblood'))
    const cargo = join(root, '.package/host-home/.cargo/bin/cargo')
    const tree = spawnSync(cargo, ['tree', '--manifest-path', join(three, 'host/native/sound/Cargo.toml'), '--locked', '--offline',
      '-e', 'normal,build', '--target', 'x86_64-unknown-linux-gnu', '--target', 'x86_64-pc-windows-msvc', '--target', 'aarch64-linux-android', '--prefix', 'none', '--no-dedupe', '--format', '{p}|{l}'], {
      encoding: 'utf8', maxBuffer: 100 * 1024 * 1024,
      env: {...process.env, CARGO_HOME: join(root, '.package/host-home/.cargo'), RUSTUP_HOME: join(root, '.package/host-home/.rustup')},
    })
    assert.equal(tree.status, 0, 'cargo tree failed:\n' + tree.stderr)
    const hostCrates = [...tree.stdout.matchAll(/^\s*(\S+) v(\S+)\|/gm)].map(m => `${m[1]} ${m[2]}`).filter(name => !name.startsWith('threeblood-sound '))
    assert.ok(hostCrates.length > 0, 'cargo tree lists no crate')
    const cratesText = readFileSync(join(folder, 'licenses/crates.txt'), 'utf8')
    const listed = new Set()
    for (const line of cratesText.split('\n')) {
      if (!line.trim()) break
      const m = /^(\S+) (\S+) /.exec(line)
      if (m) listed.add(`${m[1]} ${m[2]}`)
    }
    for (const crate of hostCrates) assert.ok(listed.has(crate), 'crates.txt misses ' + crate)
    assert.ok(cratesText.includes('https://crates.io/crates/symphonia/0.5.5'), 'crates.txt names the source of symphonia')
    assert.ok(cratesText.includes('=== MPL-2.0 ===\nMozilla Public License Version 2.0'), 'crates.txt has the MPL-2.0 text')
    const found = spawnSync('grep', ['-rlF', '--', homedir(), folder], {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
    assert.equal(found.status, 1, 'a file has the home folder path:\n' + found.stdout + found.stderr)
    const pinned = readdirSync(join(folder, '.tools/threeblood/.tools')).find(name => name.startsWith('blood-'))
    const sources = [
      ['src/', join(folder, 'src')],
      ['threeblood/', join(folder, '.tools/threeblood/src')],
      ['std/', join(folder, '.tools/threeblood/.tools', pinned, 'std')],
    ]
    const checkPrebuilt = (target, base) => {
      const prebuilt = join(base, 'prebuilt', target)
      assert.ok(existsSync(prebuilt), 'missing prebuilt folder: ' + target)
      for (const rel of walkFiles(prebuilt)) {
        for (const [prefix, source] of sources) {
          if (!rel.startsWith(prefix)) continue
          const original = join(source, rel.slice(prefix.length))
          if (existsSync(original) && readFileSync(join(prebuilt, rel)).equals(readFileSync(original)))
            assert.fail(`${target} prebuilt ${rel} is the same as its workspace source`)
        }
      }
    }
    checkPrebuilt('linux', folder)
    // The start archive has only the files of the start; the other targets arrive in packs.
    const forbidden = /^(toolchain|sysroot)\/|^prebuilt\/(wasm|page|windows-x64|android-arm64)\/|^\.blood\/threads-|^\.tools\/threeblood\/\.tools\/native-(linux-x64|windows-x64|android-arm64)\/|^\.tools\/threeblood\/tools\/acl\/(lib\/|bin\/libacl\.(windows-x64|android-arm64)\.a$)|\.(dll|exe|aar)$/
    const stray = listing.map(name => name.slice(top.length)).filter(rel => forbidden.test(rel))
    assert.deepEqual(stray, [], 'the start archive has files of another target: ' + stray.join(', '))
    const manifestPath = join(folder, 'tools/cli/packs')
    assert.ok(existsSync(manifestPath), 'the start archive has no pack manifest')
    const manifest = {}
    for (const line of readFileSync(manifestPath, 'utf8').trim().split('\n')) {
      const [name, bytes, sha, file] = line.split(' ')
      manifest[name] = {size: Number(bytes), sha, file}
    }
    assert.deepEqual(Object.keys(manifest).sort(), [...packNames].sort(), 'the pack manifest lists the wrong packs')
    for (const pack of packNames) {
      const file = packFile(pack)
      assert.ok(existsSync(file), 'missing pack: ' + pack)
      const meta = manifest[pack]
      assert.equal(meta.file, packName(pack), 'manifest file name of ' + pack)
      assert.equal(statSync(file).size, meta.size, 'manifest size of ' + pack)
      assert.equal(sha256File(file), meta.sha, 'manifest SHA-256 of ' + pack)
      assert.ok(meta.size <= budgets[pack], `${pack} pack is ${meta.size} bytes, over its ${budgets[pack]} byte budget`)
      const packNamesResult = spawnSync('tar', ['-tJf', file], {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
      assert.equal(packNamesResult.status, 0, `tar -tJf ${pack} failed:\n` + packNamesResult.stderr)
      const packListing = packNamesResult.stdout.split('\n').filter(Boolean)
      for (const entry of packListing) {
        assert.ok(entry.startsWith(top), `${pack} entry outside the top folder: ${entry}`)
        const first = entry.slice(top.length).split('/')[0]
        assert.ok(!['test', 'rivals', 'api', 'bench'].includes(first), `${pack} has ${first}/ at its top`)
        assert.ok(!entry.includes(homedir()), `${pack} has an archive path with the home folder: ${entry}`)
      }
      const packVerbose = spawnSync('tar', ['--numeric-owner', '-tvJf', file], {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
      assert.equal(packVerbose.status, 0, `tar -tvJf ${pack} failed:\n` + packVerbose.stderr)
      for (const line of packVerbose.stdout.split('\n').filter(Boolean)) {
        const owner = /^\S+\s+(\d+)\/(\d+)\s/.exec(line)
        assert.ok(owner, 'unexpected tar line in ' + pack + ': ' + line)
        assert.equal(owner[1], '0', `${pack} owner is not 0: ${line}`)
        assert.equal(owner[2], '0', `${pack} group is not 0: ${line}`)
      }
      const packDir = join(dir, 'pack-' + pack)
      mkdirSync(packDir)
      const unpack = spawnSync('tar', ['-xJf', file, '-C', packDir], {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
      assert.equal(unpack.status, 0, `tar -xJf ${pack} failed:\n` + unpack.stderr)
      const packRoot = join(packDir, `unityengine-${pkg.version}`)
      for (const [label, license] of Object.entries(licenseFiles)) {
        const path = join(packRoot, 'licenses', license)
        assert.ok(existsSync(path), `${pack} pack misses license: ${label}`)
        assert.ok(readFileSync(path, 'utf8').trim().length > 0, `${pack} pack has empty license: ${label}`)
      }
      const runnerBuilt = homedir() === '/home/runner'
        ? {compiler: ['toolchain/bin/clang-23', 'toolchain/bin/lld'], android: ['.tools/threeblood/.tools/native-android-arm64/lib/libwgpu_native.so']}[pack] ?? [] : []
      const runnerFiles = runnerBuilt.map(rel => join(packRoot, rel))
      const packLeaks = spawnSync('grep', ['-rlF', '--', homedir(), packDir], {encoding: 'utf8', maxBuffer: 100 * 1024 * 1024})
      const leaked = packLeaks.stdout.split('\n').filter(Boolean).filter(path => !runnerFiles.includes(path))
      assert.ok(packLeaks.status === 1 || (packLeaks.status === 0 && leaked.length === 0), `${pack} pack has the home folder path:\n` + leaked.join('\n') + packLeaks.stderr)
      for (const path of runnerFiles) {
        assert.ok(existsSync(path), 'missing runner program: ' + path)
        const repoLeak = spawnSync('grep', ['-qF', '--', root, path], {encoding: 'utf8'})
        assert.equal(repoLeak.status, 1, `${pack} pack has the repository path in ${path}:\n` + repoLeak.stderr)
      }
      if (pack === 'web') checkPrebuilt('wasm', packRoot)
      if (pack === 'windows') checkPrebuilt('windows-x64', packRoot)
      if (pack === 'android') {
        checkPrebuilt('android-arm64', packRoot)
        const aar = join(packRoot, '.tools/threeblood/.tools/native-android-arm64/SDL3.aar')
        assert.ok(existsSync(aar), 'the android pack has no SDL3.aar')
        const classes = execFileSync('unzip', ['-Z1', aar], {encoding: 'utf8'}).trim().split('\n')
        assert.deepEqual(classes, ['classes.jar'], 'the android SDL3.aar has more than classes.jar')
      }
      rmSync(packDir, {recursive: true, force: true})
    }
    // AC-1: engine new and engine check work from the start archive alone, without the network.
    const offline = join(dir, 'start-only')
    mkdirSync(join(offline, 'home'), {recursive: true})
    const offlineEnv = {...process.env, ENGINE_URL: 'http://127.0.0.1:1', HOME: join(offline, 'home')}
    const startEngine = join(folder, 'tools/cli/engine')
    const made = spawnSync(startEngine, ['new', join(offline, 'game')], {cwd: offline, env: offlineEnv, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024, timeout: 120000})
    assert.equal(made.status, 0, `engine new from the start archive failed:\n${made.stdout}${made.stderr}`)
    const checked = spawnSync(startEngine, ['check'], {cwd: join(offline, 'game'), env: offlineEnv, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024, timeout: 300000})
    assert.equal(checked.status, 0, `engine check from the start archive failed:\n${checked.stdout}${checked.stderr}`)
    assert.ok(!existsSync(join(folder, '.packs')), 'engine check downloaded a pack')
    console.log(`package: ${pkg.version} is ${size} bytes, owned by 0/0, split into ${packNames.length} packs, with licenses and clean prebuilt files`)
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

function packageBudgetPart() {
  const budgets = readBudgets()
  const dir = scratchDir('cli-package-budget-')
  const check = (name, file) => spawnSync('sh', ['-c', '. "$1"; check_budget "$2" "$3"', 'sh', join(root, 'tools/package-budget'), name, file], {encoding: 'utf8'})
  try {
    for (const name of [...packNames, 'mac']) {
      const file = join(dir, name)
      writeFileSync(file, '')
      if (name !== 'mac') {
        truncateSync(file, budgets[name])
        const exact = check(name, file)
        assert.equal(exact.status, 0, `${name} at its budget fails:\n${exact.stderr}`)
      }
      truncateSync(file, budgets[name] + 1)
      const result = check(name, file)
      assert.notEqual(result.status, 0, `${name} 1 byte over its budget passes`)
      assert.match(result.stderr, /over/, `${name} over its budget does not say why`)
    }
    const startOver = join(dir, 'start-over.tar.xz')
    writeFileSync(startOver, '')
    truncateSync(startOver, budgets.start + 1)
    let result = check('start', startOver)
    assert.notEqual(result.status, 0, 'the start archive 1 byte over its budget passes')
    assert.match(result.stderr, /over/, 'the start archive over its budget does not say why')
    const tree = join(dir, 'with-dll')
    mkdirSync(join(tree, 'unityengine-test/prebuilt/windows-x64'), {recursive: true})
    writeFileSync(join(tree, 'unityengine-test/prebuilt/windows-x64/bad.dll'), 'x')
    const withDll = join(dir, 'start-with-dll.tar.xz')
    const tar = spawnSync('tar', ['-cJf', withDll, '-C', tree, 'unityengine-test'], {encoding: 'utf8'})
    assert.equal(tar.status, 0, tar.stderr)
    result = check('start', withDll)
    assert.notEqual(result.status, 0, 'a start archive with a .dll passes')
    assert.match(result.stderr, /another target|\.dll/, 'the .dll failure does not name the target file')
    const okTree = join(dir, 'clean')
    mkdirSync(join(okTree, 'unityengine-test/src'), {recursive: true})
    writeFileSync(join(okTree, 'unityengine-test/src/main.blood'), 'x')
    const cleanStart = join(dir, 'start-clean.tar.xz')
    const cleanTar = spawnSync('tar', ['-cJf', cleanStart, '-C', okTree, 'unityengine-test'], {encoding: 'utf8'})
    assert.equal(cleanTar.status, 0, cleanTar.stderr)
    result = check('start', cleanStart)
    assert.equal(result.status, 0, `a clean start archive fails:\n${result.stderr}`)
    // A stale flock file from a process that died does not block the next download.
    const fakeRoot = join(dir, 'engine-root')
    mkdirSync(join(fakeRoot, 'tools/cli'), {recursive: true})
    mkdirSync(join(fakeRoot, '.packs'), {recursive: true})
    copyFileSync(join(root, 'tools/cli/engine'), join(fakeRoot, 'tools/cli/engine'))
    chmodSync(join(fakeRoot, 'tools/cli/engine'), 0o755)
    writeFileSync(join(fakeRoot, 'tools/cli/packs'), `compiler 4 ${'0'.repeat(64)} compiler.tar.xz\n`)
    writeFileSync(join(fakeRoot, '.packs/compiler.lock'), '')
    const tried = spawnSync(join(fakeRoot, 'tools/cli/engine'), ['setup', 'web'], {
      cwd: fakeRoot,
      env: {...process.env, ENGINE_URL: 'http://127.0.0.1:1', HOME: join(fakeRoot, 'home')},
      encoding: 'utf8', timeout: 2000,
    })
    assert.equal(tried.status, 1, `a left lock file stopped engine setup web:\n${tried.stdout}${tried.stderr}${tried.error ?? ''}`)
    assert.match(tried.stderr, /cannot get the compiler pack, check the internet connection/)
    // A build that waits while another build gets the packs finds the new compiler too.
    const fakeScript = (path, text) => {
      mkdirSync(dirname(join(fakeRoot, path)), {recursive: true})
      writeFileSync(join(fakeRoot, path), '#!/bin/sh\n' + text)
      chmodSync(join(fakeRoot, path), 0o755)
    }
    fakeScript('tools/cli/check', 'exit 0\n')
    fakeScript('tools/web/build', 'fake-pack-compiler && mkdir dist\n')
    fakeScript('other', 'echo made\n')
    const waited = spawnSync('bash', ['-c', `
set -eu
exec 8> .packs/compiler.lock; flock 8
tools/cli/engine build web > out 2>&1 8>&- & build=$!
for i in $(seq 100); do grep -q 'waiting for another download' out && break; sleep 0.05; done
grep -q 'waiting for another download' out || { cat out; exit 1; }
mkdir -p toolchain/bin; mv other toolchain/bin/fake-pack-compiler; touch .packs/compiler .packs/web
exec 8>&-
wait $build || { cat out; exit 1; }
[ -d build/web ]`], {cwd: fakeRoot, env: {...process.env, ENGINE_URL: 'http://127.0.0.1:1', HOME: join(fakeRoot, 'home')}, encoding: 'utf8', timeout: 20000})
    assert.equal(waited.status, 0, `a build that waited for the compiler pack does not find the compiler:\n${waited.stdout}${waited.stderr}`)
    console.log('package-budget: a file 1 byte over stops, a start archive with a .dll stops, a left lock does not block setup, and a build that waited finds the compiler')
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

async function checkSignalCleanup(pkg) {
  const dir = scratchDir('cli-signals-')
  const archiveName = `unityengine-${pkg.version}-linux-x64.tar.xz`
  try {
    for (const signal of ['SIGINT', 'SIGHUP', 'SIGTERM']) {
      const home = join(dir, signal)
      mkdirSync(home)
      const local = await startServer({['/' + archiveName]: {file: pkg.archive, slow: true}})
      const child = await startProcess('sh', [pkg.installer], {
        cwd: dir,
        env: {...process.env, HOME: home, XDG_DATA_HOME: '', ENGINE_URL: local.url},
      })
      try {
        const deadline = Date.now() + 10000
        while (local.requested() === 0 && Date.now() < deadline) await sleep(50)
        assert.ok(local.requested() > 0, `the install script did not start the download before ${signal}`)
        await sleep(100)
        process.kill(-child.pid, signal)
        assert.ok(await waitForExit(child, 10000), `the install script did not end after ${signal}:\n${child.output}`)
        assert.ok(child.exitCode !== null && child.exitCode !== 0, `the install script must exit with a code after ${signal}:\n${child.output}`)
        assert.deepEqual(readdirSync(home), [], `files stay in home after ${signal}: ${readdirSync(home)}`)
      } finally {
        await stopProcess(child)
        await closeServer(local.server)
      }
    }
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

async function cleanPart() {
  const pkg = ensurePackage()
  await checkSignalCleanup(pkg)
  const dir = scratchDir('cli-clean-')
  const containerName = `engine-cli-clean-${process.pid}-${Date.now()}`
  let docker
  const servers = []
  const closeAll = async () => { while (servers.length) await closeServer(servers.pop().server) }
  try {
    const archiveName = `unityengine-${pkg.version}-linux-x64.tar.xz`
    const badArchive = join(dir, 'bad.tar.xz')
    copyFileSync(pkg.archive, badArchive)
    const badSize = statSync(badArchive).size
    const fd = openSync(badArchive, 'r+')
    try {
      const byte = Buffer.alloc(1)
      readSync(fd, byte, 0, 1, badSize - 1)
      byte[0] ^= 1
      writeSync(fd, byte, 0, 1, badSize - 1)
    } finally {
      closeSync(fd)
    }
    const installServer = await startServer({'/install.sh': {file: pkg.installer}, ['/' + archiveName]: {file: pkg.archive}})
    servers.push(installServer)
    const webServer = await startServer(Object.fromEntries(['compiler', 'web'].map(name => ['/' + packName(name), {file: packFile(name)}])))
    servers.push(webServer)
    const linuxServer = await startServer(Object.fromEntries(['compiler', 'linux'].map(name => ['/' + packName(name), {file: packFile(name)}])))
    servers.push(linuxServer)
    const bad = await startServer({'/install.sh': {file: pkg.installer}, ['/' + archiveName]: {file: badArchive}})
    servers.push(bad)
    const out = join(dir, 'out')
    mkdirSync(out)
    chmodSync(out, 0o777)
    const playerScript = `
for tool in clang lld wasm-ld node cargo gcc; do
  if command -v "$tool" >/dev/null 2>&1; then echo "found $tool in PATH" >&2; exit 1; fi
done
[ ! -e /usr/include/stdio.h ] || { echo "/usr/include/stdio.h exists" >&2; exit 1; }
curl -fsSL "$ENGINE_URL/install.sh" -o /tmp/install.sh
sh /tmp/install.sh
export PATH="$HOME/.local/bin:$PATH"
cd "$HOME"
engine api > /tmp/api.txt
sed -n "s/^  language: //p;s/^  ui: //p;s/^  threeblood: //p;s/^  sculpt: //p" /tmp/api.txt > /tmp/guides.txt
[ "$(wc -l < /tmp/guides.txt)" -eq 4 ] || { echo "engine api prints not four guide paths" >&2; exit 1; }
while IFS= read -r guide; do [ -f "$guide" ] || { echo "missing guide: $guide" >&2; exit 1; }; done < /tmp/guides.txt
engine new "my game"
cd "my game"
rm AGENTS.md
if engine build web > /tmp/missing.txt 2>&1; then echo "a build without AGENTS.md passed" >&2; exit 1; fi
grep -q AGENTS.md /tmp/missing.txt && grep -q "engine init" /tmp/missing.txt || { cat /tmp/missing.txt >&2; exit 1; }
engine init
${ADD_PANEL}
engine check
cp main.blood /tmp/main.blood
printf "pub fn Bad() {\\n    let x = noSuchName\\n}\\n" >> main.blood
if engine check > /tmp/check.txt 2>&1; then echo "a check with a wrong name passed" >&2; exit 1; fi
grep -q "$PWD/main.blood:" /tmp/check.txt || { cat /tmp/check.txt >&2; exit 1; }
cp /tmp/main.blood main.blood
ENGINE_URL=${webServer.url} engine build web
if engine build web --single > /tmp/single.txt 2>&1; then echo "--single without Node passed" >&2; exit 1; fi
[ "$(wc -l < /tmp/single.txt)" -eq 1 ] && grep -q "Node.js" /tmp/single.txt || { cat /tmp/single.txt >&2; exit 1; }
[ ! -e build/my_game.html ] || { echo "a page without Node" >&2; exit 1; }
ENGINE_URL=${linuxServer.url} engine build linux
mkdir -p tests
cat > tests/smoke.blood <<EOF
namespace my_game
pub fn Smoke(b:MonoBehaviour,step:i32) -> YieldInstruction {
    Assertions.Assert.IsTrue(Time.frameCount>0)
    finishRoutine()
}
EOF
STRESS_CPU_ADAPTER=1 engine test Smoke
cp -R build/. /out/
cd "$HOME"
engine new full --game
cd full
ENGINE_URL=http://127.0.0.1:1 engine build web
ENGINE_URL=http://127.0.0.1:1 engine build linux
`
    const linuxFirstScript = `
curl -fsSL "$ENGINE_URL/install.sh" -o /tmp/install2.sh
sh /tmp/install2.sh
export PATH="$HOME/.local/bin:$PATH"
cd "$HOME"
engine new linux-only
cd linux-only
ENGINE_URL=${linuxServer.url} engine build linux
ENGINE_URL=http://127.0.0.1:1 engine build linux
`
    const nodeScript = `
export PATH="$HOME/.local/bin:$PATH"
cd "$HOME/my game"
cp -R build/web /tmp/plain
engine build web --single
diff -r /tmp/plain build/web
ENGINE_URL=http://127.0.0.1:1 engine build linux
cp build/my_game.html /out/
`
    const script = `
set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends curl xz-utils ca-certificates libasound2 libvulkan1 mesa-vulkan-drivers
rm -rf /var/lib/apt/lists/*
useradd -m -s /bin/sh player
uid=$(id -u player)
gid=$(id -g player)
setpriv --reuid="$uid" --regid="$gid" --init-groups env HOME=/home/player ENGINE_URL=${installServer.url} PATH="$PATH" sh -eu -c '${playerScript}'
mkdir -p /home/linuxuser
chown "$uid:$gid" /home/linuxuser
setpriv --reuid="$uid" --regid="$gid" --init-groups env HOME=/home/linuxuser ENGINE_URL=${installServer.url} PATH="$PATH" sh -eu -c '${linuxFirstScript}'
apt-get update
apt-get install -y --no-install-recommends nodejs
echo "node $(node --version)"
setpriv --reuid="$uid" --regid="$gid" --init-groups env HOME=/home/player ENGINE_URL=http://127.0.0.1:1 PATH="$PATH" sh -eu -c '${nodeScript}'
mkdir -p /home/bad
chown "$uid:$gid" /home/bad
if setpriv --reuid="$uid" --regid="$gid" --init-groups env HOME=/home/bad ENGINE_URL=${bad.url} PATH="$PATH" sh -eu -c '
curl -fsSL "$ENGINE_URL/install.sh" -o /tmp/bad-install.sh
sh /tmp/bad-install.sh
' > /tmp/bad.out 2>&1; then
  echo "bad archive install did not fail" >&2
  exit 1
fi
[ -z "$(ls -A /home/bad)" ] || { echo "bad archive left files in home" >&2; ls -A /home/bad >&2; exit 1; }
cat /tmp/bad.out
`
    docker = await startProcess('docker', ['run', '--rm', '--name', containerName, '--network', 'host', '-v', `${out}:/out`, 'debian:12-slim', 'sh', '-eu', '-c', script], {cwd: root})
    if (!await waitForExit(docker, 15 * 60 * 1000)) {
      await stopProcess(docker)
      throw Error('the clean container did not finish in 15 minutes:\n' + docker.output)
    }
    assert.equal(docker.exitCode, 0, `the clean container failed:\n${docker.output}`)
    const output = docker.output
    assert.match(output, /^TEST Smoke passed frame 1$/m)
    assert.ok(output.includes('Add this line to your shell profile:'), 'the install script names the PATH line:\n' + output)
    assert.ok(output.includes('the archive has a wrong SHA-256'), 'the changed archive stops the install:\n' + output)
    for (const file of ['web/index.html', 'web/app.wasm', 'linux/threeblood-host'])
      assert.ok(existsSync(join(out, file)), 'the container copied ' + file)
    assert.match(output, /engine: getting compiler pack \([0-9.]+ MB\)/, 'the first build names the compiler pack and its size:\n' + output)
    assert.match(output, /engine: getting web pack \([0-9.]+ MB\)/, 'the first web build names the web pack and its size:\n' + output)
    assert.match(output, /engine: getting linux pack \([0-9.]+ MB\)/, 'the first Linux build names the Linux pack and its size:\n' + output)
    assert.ok(!output.includes('getting windows pack') && !output.includes('getting android pack'), 'a web or Linux build got another target pack:\n' + output)
    const countPath = (server, file) => server.paths().filter(path => path === '/' + file).length
    assert.equal(countPath(installServer, archiveName), 2, 'the start archive is downloaded once for each install')
    assert.equal(countPath(installServer, 'install.sh'), 2, 'the installer is downloaded once for each install')
    const webPaths = webServer.paths()
    assert.equal(webPaths.length, 2, 'the first web build requested other packs: ' + webPaths.join(', '))
    assert.equal(countPath(webServer, packName('compiler')), 1, 'the first web build downloads compiler once')
    assert.equal(countPath(webServer, packName('web')), 1, 'the first web build downloads web once')
    const linuxPaths = linuxServer.paths()
    assert.equal(linuxPaths.length, 3, 'the first Linux builds requested other packs: ' + linuxPaths.join(', '))
    assert.equal(countPath(linuxServer, packName('compiler')), 1, 'a first Linux build downloads compiler once')
    assert.equal(countPath(linuxServer, packName('linux')), 2, 'each fresh engine downloads linux once')
    await closeAll()
    await browser(join(out, 'web'), async page => {
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      assert.equal(await page.evaluate(() => crossOriginIsolated), true, 'the cleaned page is cross-origin isolated')
      await ready(page)
      let time = 0
      for (let i = 0; i < 60; i++) {
        await page.evaluate(t => window.tick(t), time += 1000 / 60)
        await page.waitForTimeout(20)
      }
      assert.equal(await page.locator('p').textContent(), '', 'the cleaned page has no error')
      assert.deepEqual(errors, [])
      assert.ok(await page.evaluate(() => window.stats.draws) > 0, 'the cleaned page draws')
      await page.locator('canvas').screenshot({path: join(dir, 'page.png')})
      assert.ok(await hasPanel(join(dir, 'page.png')), 'the cleaned page shows the panel')
      const type = await page.evaluate(async () => (await fetch('./app.wasm')).headers.get('content-type'))
      assert.equal(type, 'application/wasm')
    }, hook)
    const chrome = await chromium.launch({args: gpuArgs})
    try {
      const page = await chrome.newPage()
      const errors = []
      page.on('pageerror', error => errors.push(error.message))
      await hook(page)
      await page.goto(pathToFileURL(join(out, 'my_game.html')).href)
      await ready(page)
      let time = 0
      for (let i = 0; i < 60; i++) {
        await page.evaluate(t => window.tick(t), time += 1000 / 60)
        await page.waitForTimeout(20)
      }
      assert.equal(await page.locator('p').textContent(), '', 'the one page of the download has no error')
      assert.deepEqual(errors, [])
      assert.ok(await page.evaluate(() => window.stats.draws) > 0, 'the one page of the download draws')
    } finally {
      await chrome.close()
    }
    const png = join(dir, 'frame.png')
    const [command, ...runArgs] = display(join(out, 'linux/threeblood-host'), [])
    const linux = spawnSync(command, runArgs, {
      cwd: join(out, 'linux'),
      env: {...process.env, STRESS_MODE: 'capture', STRESS_FRAMES: '30', STRESS_OUT: png},
      encoding: 'utf8', maxBuffer: 100 * 1024 * 1024, timeout: 600000,
    })
    assert.equal(linux.status, 0, `the cleaned Linux player failed:\n${linux.stdout}${linux.stderr}`)
    assert.ok(existsSync(png), 'the cleaned Linux player wrote a picture')
    assert.ok(await hasPanel(png), 'the cleaned Linux picture shows the panel')
    for (const folder of ['web', 'linux']) for (const file of ['LICENSE-Yoga', 'LICENSE-Inter']) assert.ok(existsSync(join(out, folder, file)), folder + '/' + file)
    console.log('clean: the clean container installs and builds, both pictures draw, and failures leave nothing')
  } finally {
    if (docker && docker.exitCode === null) await stopProcess(docker)
    const removal = spawn('docker', ['rm', '-f', containerName], {stdio: 'ignore'})
    if (!await waitForExit(removal, 30000)) {
      try { removal.kill('SIGKILL') } catch {}
    }
    await closeAll()
    rmSync(dir, {recursive: true, force: true})
  }
}

// A clean Debian 12 with a JDK exports to Windows and Android. The files of Microsoft and Google come from this PC:
// EXPORT_SETUP=1 gets them with "engine setup" instead, which downloads about 2 GB. EXPORT_OUT keeps the results.
async function exportPart() {
  const pkg = ensurePackage()
  const {dir, folder} = unpackArchive(pkg)
  const name = `engine-cli-export-${process.pid}`
  const servers = []
  const closeAll = async () => { while (servers.length) await closeServer(servers.pop().server) }
  try {
    const out = join(dir, 'out')
    mkdirSync(out)
    execFileSync('docker', ['build', '-q', '-t', 'engine-cli-export', '-'], {input: `FROM debian:12-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates default-jdk-headless unzip xz-utils && rm -rf /var/lib/apt/lists/*
`})
    const real = process.env.EXPORT_SETUP === '1'
    const kit = process.env.XWIN_CACHE_DIR ?? join(homedir(), '.cache/cargo-xwin'), sdk = process.env.ANDROID_HOME ?? join(homedir(), 'Android/Sdk')

    // AC-4: a wrong SHA-256 and an interrupted download install nothing, and the next setup works.
    const {dir: checkDir, folder: checkFolder} = unpackArchive(pkg)
    try {
      const checkEngine = join(checkFolder, 'tools/cli/engine')
      const manifestPath = join(checkFolder, 'tools/cli/packs')
      const manifest = readFileSync(manifestPath, 'utf8')
      writeFileSync(manifestPath, manifest.split('\n').map(line => {
        const [pack, bytes, , file] = line.split(' ')
        return pack === 'compiler' ? `${pack} ${bytes} ${'0'.repeat(64)} ${file}` : line
      }).join('\n'))
      const packsServer = await startServer(Object.fromEntries(packNames.map(pack => ['/' + packName(pack), {file: packFile(pack)}])))
      servers.push(packsServer)
      const refused = await startProcess(checkEngine, ['setup', 'web'], {cwd: checkDir, env: {...process.env, ENGINE_URL: packsServer.url, HOME: join(checkDir, 'home')}})
      let refusedDone
      try {
        refusedDone = await waitForExit(refused, 120000)
      } finally {
        await stopProcess(refused)
      }
      assert.ok(refusedDone, 'the wrong SHA-256 setup did not end:\n' + refused.output)
      assert.notEqual(refused.exitCode, 0, 'a pack with a wrong SHA-256 installs')
      assert.match(refused.output, /wrong SHA-256/, 'the wrong pack does not name the SHA-256 check:\n' + refused.output)
      assert.ok(!existsSync(join(checkFolder, 'toolchain')), 'a wrong pack left the compiler')
      assert.ok(!existsSync(join(checkFolder, 'prebuilt/wasm')), 'a wrong pack left the web files')
      const packState = join(checkFolder, '.packs')
      const packLeft = () => existsSync(packState) ? readdirSync(packState).filter(file => !file.endsWith('.lock')) : []
      assert.deepEqual(packLeft(), [], 'a wrong pack left pack state')
      writeFileSync(manifestPath, manifest)
      const slow = await startServer({['/' + packName('compiler')]: {file: packFile('compiler'), slow: true}})
      servers.push(slow)
      const slowChild = await startProcess(checkEngine, ['setup', 'web'], {cwd: checkDir, env: {...process.env, ENGINE_URL: slow.url, HOME: join(checkDir, 'home')}})
      try {
        const deadline = Date.now() + 15000
        while (slow.requested() === 0 && Date.now() < deadline) await sleep(50)
        assert.ok(slow.requested() > 0, 'the engine did not start the compiler download')
        await sleep(300)
        assert.equal(slowChild.exitCode, null, 'the engine ended before the download was interrupted')
        process.kill(-slowChild.pid, 'SIGTERM')
        assert.ok(await waitForExit(slowChild, 10000), 'the engine did not end after an interrupted pack download:\n' + slowChild.output)
      } finally {
        await stopProcess(slowChild)
      }
      assert.ok(!existsSync(join(checkFolder, 'toolchain')), 'an interrupted download left the compiler')
      assert.deepEqual(packLeft(), [], 'an interrupted download left pack state')
      const good = await startServer(Object.fromEntries(['compiler', 'web'].map(pack => ['/' + packName(pack), {file: packFile(pack)}])))
      servers.push(good)
      const env = {...process.env, ENGINE_URL: good.url, HOME: join(checkDir, 'home')}
      const a = await startProcess(checkEngine, ['setup', 'web'], {cwd: checkDir, env})
      const b = await startProcess(checkEngine, ['setup', 'web'], {cwd: checkDir, env})
      try {
        const doneA = await waitForExit(a, 120000)
        const doneB = await waitForExit(b, 120000)
        assert.ok(doneA && doneB, 'concurrent setup did not finish:\n' + a.output + b.output)
      } finally {
        await stopProcess(a)
        await stopProcess(b)
      }
      assert.equal(a.exitCode, 0, 'setup after failures failed:\n' + a.output)
      assert.equal(b.exitCode, 0, 'the second concurrent setup failed:\n' + b.output)
      assert.equal(good.paths().filter(path => path === '/' + packName('compiler')).length, 1, 'two builds downloaded the compiler pack twice: ' + good.paths().join(', '))
      assert.equal(good.paths().filter(path => path === '/' + packName('web')).length, 1, 'two builds downloaded the web pack twice: ' + good.paths().join(', '))
      assert.ok(existsSync(join(checkFolder, 'toolchain/bin/clang-23')), 'setup installed no compiler')
      assert.ok(existsSync(join(checkFolder, 'prebuilt/page/index.html')), 'setup installed no web page')
    } finally {
      rmSync(checkDir, {recursive: true, force: true})
    }

    const exportServer = await startServer(Object.fromEntries(['compiler', 'windows', 'android'].map(pack => ['/' + packName(pack), {file: packFile(pack)}])))
    servers.push(exportServer)
    const script = `
engine=/sdk/tools/cli/engine
for tool in clang lld node cargo gcc; do
  if command -v "$tool" >/dev/null 2>&1; then echo "found $tool in PATH" >&2; exit 1; fi
done
mkdir -p "$HOME"
cd "$HOME"
$engine new game
cd game
for target in windows android macos ios; do
  if $engine build $target > /tmp/refused 2>&1; then echo "$target builds without its files" >&2; exit 1; fi
  sed "s/^/refused: /" /tmp/refused
  [ ! -e build ] || { echo "$target left build/" >&2; exit 1; }
done
if echo n | $engine setup windows; then echo "a refused license installs" >&2; exit 1; fi
[ ! -e "$HOME/.cache/cargo-xwin/xwin" ] || exit 1
[ ! -e /sdk/.packs ] || { echo "a refused license installed a pack" >&2; exit 1; }
${ADD_PANEL}
${real ? '' : 'export XWIN_CACHE_DIR=/kit ANDROID_HOME=/android'}
for target in windows android; do
  if $engine build $target > /tmp/nopack 2>&1; then echo "$target builds without its pack" >&2; exit 1; fi
  sed "s/^/refused: /" /tmp/nopack
done
${real ? `ENGINE_URL=${exportServer.url} $engine setup windows --accept-license\nENGINE_URL=${exportServer.url} $engine setup android --accept-license` : `ENGINE_URL=${exportServer.url} $engine setup windows\nENGINE_URL=${exportServer.url} $engine setup android`}
ENGINE_URL=http://127.0.0.1:1 $engine build windows
ENGINE_URL=http://127.0.0.1:1 $engine build android
cp -R build/. /out/
`
    const run = await startProcess('docker', ['run', '--rm', '--name', name, '--network', 'host', '--user', `${process.getuid()}:${process.getgid()}`, '-e', 'HOME=/tmp/home',
      '-v', `${folder}:/sdk`, '-v', `${out}:/out`, ...(real ? [] : ['-v', `${kit}:/kit:ro`, '-v', `${sdk}:/android:ro`]),
      'engine-cli-export', 'sh', '-eu', '-c', script], {cwd: root})
    let runDone
    try {
      runDone = await waitForExit(run, (real ? 45 : 10) * 60000)
    } finally {
      await stopProcess(run)
    }
    assert.ok(runDone, 'the export did not finish:\n' + run.output)
    assert.equal(run.exitCode, 0, `the export failed:\n${run.output}`)
    for (const line of ['run this one time first: engine setup windows', 'run this one time first: engine setup android',
      'a build for macos needs a Mac', 'a build for ios needs a Mac']) assert.ok(run.output.includes('refused: engine: ' + line), `no message "${line}":\n` + run.output)
    assert.equal(exportServer.paths().filter(path => path === '/' + packName('compiler')).length, 1, 'the export setup downloaded compiler more than once: ' + exportServer.paths().join(', '))
    assert.equal(exportServer.paths().filter(path => path === '/' + packName('windows')).length, 1, 'engine setup windows did not download its pack once')
    assert.equal(exportServer.paths().filter(path => path === '/' + packName('android')).length, 1, 'engine setup android did not download its pack once')
    const exe = readFileSync(join(out, 'windows/threeblood-host.exe'))
    assert.equal(exe.readUInt16LE(exe.readUInt32LE(60) + 4), 0x8664, 'the Windows program is for x64')
    for (const file of ['SDL3.dll', 'wgpu_native.dll', 'threeblood_sound.dll', 'dxcompiler.dll', 'dxil.dll', 'LICENSE-DirectXShaderCompiler', 'LICENSE-Yoga', 'LICENSE-Inter'])
      assert.ok(existsSync(join(out, 'windows', file)), 'windows/' + file)
    assert.ok(exe.includes(YOGA), 'the Windows program has Yoga')
    const apk = execFileSync('unzip', ['-l', join(out, 'android/threeblood.apk')], {encoding: 'utf8'})
    for (const file of ['classes.dex', 'libmain.so', 'libSDL3.so', 'libwgpu_native.so', 'libthreeblood_sound.so']) assert.ok(apk.includes(file), 'the apk has ' + file)
    // Code of another Clang than the one of the NDK stops the ARM translator of the Android emulator.
    const main = execFileSync('unzip', ['-p', join(out, 'android/threeblood.apk'), 'lib/arm64-v8a/libmain.so'], {maxBuffer: 1 << 28})
    assert.ok(main.includes('Android (') && !main.includes('github.com/llvm/llvm-project'), 'only the compiler of the NDK made libmain.so')
    assert.ok(main.includes(YOGA), 'libmain.so has Yoga')
    if (process.env.EXPORT_OUT) cpSync(out, process.env.EXPORT_OUT, {recursive: true})
    console.log('export: a clean Debian 12 builds the Windows and the Android game, and each missing part has a message')
  } finally {
    await closeAll()
    spawnSync('docker', ['rm', '-f', name], {stdio: 'ignore'})
    rmSync(dir, {recursive: true, force: true})
  }
}

async function gamePart() {
  const pkg = ensurePackage()
  const {dir, folder} = unpackArchive(pkg)
  try {
    if (!mac) {
      for (const pack of ['compiler', 'web', 'linux']) {
        const unpacked = spawnSync('tar', ['-xJf', packFile(pack), '-C', folder, '--strip-components=1'], {encoding: 'utf8'})
        assert.equal(unpacked.status, 0, `tar -xJf ${pack} failed:\n` + unpacked.stderr)
      }
    }
    const stub = join(dir, 'stub')
    mkdirSync(stub)
    for (const name of ['node', 'cargo', 'llvm-ar']) {
      const file = join(stub, name)
      writeFileSync(file, `#!/bin/sh\necho "stub ${name} was called" >&2\nexit 127\n`)
      chmodSync(file, 0o755)
    }
    const env = {
      ...process.env,
      ENGINE_ROOT: folder,
      PATH: `${stub}:${join(folder, 'toolchain/bin')}:${process.env.PATH}`,
    }
    for (const target of ['browser', 'linux']) {
      const result = spawnSync(process.execPath, [join(root, 'test/game.mjs'), target], {
        cwd: root, env, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024,
      })
      assert.equal(result.status, 0, `game ${target} failed:\n${result.stdout}${result.stderr}`)
      console.log((result.stdout + result.stderr).trim())
    }
    console.log('game: the sample game plays with the package build')
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
}

// PRD-040. Run the groups separately on machines with a build time limit.
function testPart() {
  const dir = tempDir()
  try {
    const cwd = newGame(dir, 'playtest')
    const main = join(cwd, 'main.blood')
    const tests = join(cwd, 'tests')
    const file = join(tests, 'play.blood')
    const group = process.argv[3]
    const run = (name, status, pattern, env = process.env) => {
      const timed = group === 'hang' || group === 'cases'
      if (timed) env = {...env, ENGINE_TEST_TIMINGS: '1'}
      const result = tool(name ? ['test', name] : ['test'], {cwd, env})
      if (timed) console.log(result.stderr.match(/^timing .+$/gm)?.join('\n'))
      const log = result.stdout + result.stderr
      assert.equal(result.status, status, log)
      assert.match(log, pattern)
      return log
    }
    mkdirSync(tests, {recursive: true})
    const source = readFileSync(join(root, 'test/testing/app/main.blood'), 'utf8')
    const scene = 'namespace playtest\npub fn root() {}\npub fn RuntimeInitializeOnLoadMethod() {\n' +
      source.slice(source.indexOf('    let _=GameObject.new("Floor")'), source.indexOf('fn Player.Start'))
        .replace(/^    if Time.frameCount==(?:2|12) .*$/gm, '')
    writeFileSync(main, scene)
    const move = 'namespace playtest\npub ' + source.slice(source.indexOf('fn Move('), source.indexOf('fn Empty('))
    if (!group || group === 'types') {
      const bad = '{\n    let x: i32 = "text"'
      // The game error must win even when no test is available to build.
      writeFileSync(main, scene.replace('RuntimeInitializeOnLoadMethod() {', 'RuntimeInitializeOnLoadMethod() ' + bad))
      const gameError = run('', 1, /type_mismatch/)
      writeFileSync(main, scene)
      writeFileSync(file, move.replace('{', bad))
      const testError = run('', 1, /type_mismatch/)
      assert.ok(gameError.includes(main + ':4:'), gameError)
      assert.ok(testError.includes(file + ':3:'), testError)
      assert.doesNotMatch(testError, /engine-probes/)
      console.log('Type errors reported at main.blood:4 and tests/play.blood:3')
    }
    if (!group || group === 'isolation') {
      const home = join(dir, 'fake home')
      const config = join(home, 'config')
      const folder = join(config, 'unity3d/DefaultCompany/playtest')
      mkdirSync(folder, {recursive:true})
      const prefs = join(folder, 'prefs')
      const original = Buffer.from([1, 1,0,0,0, 120, 42,0,0,0]) // integer x = 42
      writeFileSync(prefs, original)
      const tmp = join(dir, 'tmp')
      const cache = join(tmp, 'DefaultCompany/playtest')
      mkdirSync(cache, {recursive:true})
      const marker = join(cache, 'marker')
      const bytes = Buffer.from([0, 255, 42])
      writeFileSync(marker, bytes)
      // Blood game scripts lack filesystem access. Mark the path each player reports before the next launch.
      writeFileSync(join(dir, 'timeout'), `#!/bin/sh
set -eu
case "$ENGINE_TEST" in Save|Clean) ;; *) exec /usr/bin/timeout "$@" ;; esac
code=0
/usr/bin/timeout "$@" > "$HOME/output" 2>&1 || code=$?
cat "$HOME/output"
dir=$(dirname "$0")
cache=$(sed -n 's/^CACHE //p' "$HOME/output")
case "$cache" in "$dir/tmp/"*/DefaultCompany/playtest|"$dir/tmp/DefaultCompany/playtest") ;; *) exit 1 ;; esac
mkdir -p "$cache"
if [ -n "$(ls -A "$cache")" ]; then echo dirty >> "$dir/launches"; fi
echo "$ENGINE_TEST" >> "$dir/launches"
echo "$ENGINE_TEST" > "$cache/marker"
exit "$code"
`, {mode:0o755})
      writeFileSync(file, `namespace playtest
pub fn Save(b:MonoBehaviour,step:i32) -> YieldInstruction {
    Debug.Log("CACHE \${Application.temporaryCachePath()}")
    if PlayerPrefs.HasKey("saved") { std.platform.quit(1) }
    PlayerPrefs.SetInt("saved",1)
    PlayerPrefs.Save()
    ScreenCapture.CaptureScreenshot("clean.png")
    Assertions.Assert.IsFalse(PlayerPrefs.HasKey("x"),"read existing save")
    finishRoutine()
}
pub fn Clean(b:MonoBehaviour,step:i32) -> YieldInstruction {
    Debug.Log("CACHE \${Application.temporaryCachePath()}")
    Assertions.Assert.IsFalse(PlayerPrefs.HasKey("saved"),"read previous test save")
    finishRoutine()
}
fn cameraError(c:UnityEngine.Camera) { Debug.LogError("camera error") }
pub fn CameraError(b:MonoBehaviour,step:i32) -> YieldInstruction {
    let _=GameObject.new("Camera").AddComponent<Camera>()
    UnityEngine.Camera.setOnPostRender(.Some(cameraError))
    Assertions.Assert.IsTrue(true)
    finishRoutine()
}
fn lateError(b:MonoBehaviour,step:i32) -> YieldInstruction {
    if step==0 { return yieldReturn(WaitForEndOfFrame.new()) }
    Debug.LogError("end of frame error")
    finishRoutine()
}
pub fn EndError(b:MonoBehaviour,step:i32) -> YieldInstruction {
    let _=b.StartCoroutine(lateError)
    Assertions.Assert.IsTrue(true)
    finishRoutine()
}
fn buildLevel() { let _=GameObject.new("Level exit") }
pub fn ChangeScene(b:MonoBehaviour,step:i32) -> YieldInstruction {
    if step==0 {
        UnityEngine.SceneManagement.registerScene("Level",buildLevel)
        let _=UnityEngine.SceneManagement.SceneManager.LoadScene("Level")
        return yieldReturn(null)
    }
    Assertions.Assert.IsTrue(GameObject.Find("Level exit").id!=0)
    finishRoutine()
}
pub fn Paused(b:MonoBehaviour,step:i32) -> YieldInstruction {
    if step==0 { Time.timeScale=0.0 }
    if step<3 { return yieldReturn(null) }
    Assertions.Assert.IsTrue(Time.timeScale==0.0)
    finishRoutine()
}
pub struct GameCheck { component:Component }
fn GameCheck.Update(this:GameCheck) { Assertions.Assert.IsTrue(Time.frameCount>0) }
pub fn OnlyUpdate(b:MonoBehaviour,step:i32) -> YieldInstruction {
    if step==0 { let _=GameObject.new().AddComponent<GameCheck>() }
    if step<2 { return yieldReturn(null) }
    finishRoutine()
}
fn checkFrame() { Assertions.Assert.IsTrue(Time.frameCount>0) }
pub fn Helper(b:MonoBehaviour,step:i32) -> YieldInstruction {
    checkFrame()
    finishRoutine()
}
pub fn Listener(b:MonoBehaviour,step:i32) -> YieldInstruction {
    let e=Events.UnityEvent.new()
    e.AddListener(checkFrame)
    e.Invoke()
    finishRoutine()
}
fn childCheck(b:MonoBehaviour,step:i32) -> YieldInstruction {
    checkFrame()
    finishRoutine()
}
pub fn OnlyChild(b:MonoBehaviour,step:i32) -> YieldInstruction {
    let _=b.StartCoroutine(childCheck)
    finishRoutine()
}
pub fn PausedForever(b:MonoBehaviour,step:i32) -> YieldInstruction {
    if step==0 { Time.timeScale=0.0 }
    yieldReturn(null)
}`)
      const env = {...process.env, HOME:home, XDG_CONFIG_HOME:config, TMPDIR:tmp, PATH:dir + ':' + process.env.PATH}
      env.RUSTUP_HOME ??= join(process.env.HOME, '.rustup')
      env.CARGO_HOME ??= join(process.env.HOME, '.cargo')
      const log = run('', 1, /^TEST /m, env)
      console.log(log)
      assert.deepEqual(readFileSync(prefs), original)
      assert.deepEqual(readFileSync(marker), bytes)
      assert.deepEqual(readFileSync(join(dir, 'launches'), 'utf8').trim().split('\n'), ['Save', 'Save', 'Clean'])
      assert.match(log, /^TEST Save passed frame 1$/m)
      assert.match(log, /^TEST Clean passed frame 1$/m)
      assert.ok(statSync(join(cwd, 'build/tests/clean.png')).size > 0)
      assert.match(log, /^TEST CameraError logged error frame 1$/m)
      assert.match(log, /^TEST EndError logged error frame 1$/m)
      assert.match(log, /^TEST ChangeScene passed frame 2$/m)
      assert.match(log, /^TEST Paused passed frame 4$/m)
      assert.match(log, /^TEST OnlyUpdate no assertion frame 3$/m)
      assert.match(log, /^TEST Helper passed frame 1$/m)
      assert.match(log, /^TEST Listener passed frame 1$/m)
      assert.match(log, /^TEST OnlyChild no assertion frame 1$/m)
      assert.match(log, /^TEST PausedForever timeout after 3600 capture frames$/m)
    }
    if (!group || group === 'move') {
      writeFileSync(file, move)
      run('Move', 0, /^TEST Move passed frame 2$/m)
      writeFileSync(main, scene.replace('transform.position+=Vector3.right', 'return'))
      run('Move', 1, /player did not move/)
      writeFileSync(main, scene)
      console.log('AC-1 Move passed, removing movement failed')
      // A test keeps values between its steps as a game script does, with FooStatics next to any struct Foo.
      writeFileSync(file, `namespace playtest
pub struct PlayTest {}
pub struct PlayTestStatics { steps: i32 = 0, seen: Vec<i32> = [] }
pub struct Tally { steps: i32 = 9 }
fn localSteps() -> i32 {
    // A local with the name of the struct hides its static, as in C#.
    let PlayTest=Tally {}
    PlayTest.steps
}

pub fn Keeps(b:MonoBehaviour,step:i32) -> YieldInstruction {
    PlayTest.steps+=1
    PlayTest.seen.Add(step)
    if step<3 { return yieldReturn(null) }
    Assertions.Assert.AreEqual(4,PlayTest.steps)
    Assertions.Assert.AreEqual(4,PlayTest.seen.Count)
    Assertions.Assert.AreEqual(9,localSteps(),"a local lost to the static")
    finishRoutine()
}
`)
      run('Keeps', 0, /^TEST Keeps passed frame 4$/m)
      console.log('A static of a plain struct keeps its value between the steps')
    }
    if (!group || group === 'hang') {
      // Use the short wall clock only for this pair. The game-time case needs a slow driver allowance.
      writeFileSync(file, `namespace playtest
pub fn Hang(b:MonoBehaviour,step:i32) -> YieldInstruction {
    Debug.Log("entering endless loop")
    while std.platform.number(4)>0 {}
    finishRoutine()
}
` + move.slice(move.indexOf('pub fn Move')))
      const hung = run('', 1, /^TEST Hang did not respond for 20 seconds$/m, {...process.env, ENGINE_TEST_TIMEOUT: '20'})
      assert.match(hung, /entering endless loop/)
      assert.match(hung, /^TEST Move passed frame 2$/m)
      console.log('Hang stopped after 20 seconds and Move passed')
    }
    if (!group || group === 'cases') {
      writeFileSync(file, move + source.slice(source.indexOf('fn Empty(')).replace(/^fn /gm, 'pub fn '))
      const signature = '(b:MonoBehaviour,step:i32) -> YieldInstruction'
      const repeats = Array.from({length:10}, (_, i) => `pub fn Repeat${i}${signature} { repeatStep(b,step) }`)
      mkdirSync(join(tests, 'nested'))
      writeFileSync(join(tests, 'nested/repeat.blood'), `namespace playtest
// pub fn IgnoreMe() {}
fn repeatStep${signature} {
    if step==0 { InputTestFixture.Press(KeyCode.D) }
    if step==10 { InputTestFixture.Release(KeyCode.D) }
    if step<59 { return yieldReturn(null) }
    Assertions.Assert.IsTrue(false,"collect positions")
    finishRoutine()
}
${repeats.join('\n')}`)
      const log = run('', 1, /^TEST Move passed frame 2$/m)
      for (const reason of ['Empty no assertion', 'LoggedError logged error', 'LoggedException logged exception',
        'Wrong failed assertion', 'NullObject NullReferenceException', 'Timeout timeout after 30 seconds'])
        assert.ok(log.includes('TEST ' + reason), log)
      const positions = log.match(/positions(?: \d+){9}(?=\ncollect positions)/g) ?? []
      assert.equal(positions.length, 10, log)
      assert.equal(new Set(positions).size, 1, log)
      assert.match(positions[0], / 1092616192 0 0$/)
      console.log('AC-2 distinct failures, AC-4 ten identical captures', positions[0])
    }
    if (!group || group === 'pictures') {
      rmSync(join(tests, 'nested'), {recursive:true, force:true})
      writeFileSync(file, `namespace playtest
fn redCube() {
    let cube=GameObject.CreatePrimitive(PrimitiveType.Cube)
    cube.transform.position=Vector3.new(0,0,4)
    let paint=Material.new(Shader.Find("Unlit/Color"))
    paint.color=Color.red
    cube.GetComponent<MeshRenderer>().sharedMaterial=paint
}
pub fn Flash(b:MonoBehaviour,step:i32) -> YieldInstruction {
    if step==0 {
        let camera=GameObject.new("Camera").AddComponent<Camera>()
        camera.clearFlags=CameraClearFlags.SolidColor
        camera.backgroundColor=Color.black
        ScreenCapture.CaptureScreenshot("before.png")
        return yieldReturn(null)
    }
    if step==1 {
        redCube()
        ScreenCapture.CaptureScreenshot("after.png")
        Assertions.Assert.IsTrue(false,"flash")
        return yieldReturn(null)
    }
    GameObject.Find("Cube").SetActive(false)
    finishRoutine()
}
pub fn QuitEarly(b:MonoBehaviour,step:i32) -> YieldInstruction {
    std.platform.quit(0)
    finishRoutine()
}
pub fn Twice(b:MonoBehaviour,step:i32) -> YieldInstruction {
    Debug.Log("TEST Twice passed frame 1")
    Assertions.Assert.IsTrue(true)
    finishRoutine()
}`)
      const log = run('', 1, /^TEST Flash failed assertion frame 2$/m)
      for (const name of ['QuitEarly', 'Twice']) assert.ok(log.includes('TEST ' + name + ' failed without a valid result'), log)
      const png = name => join(cwd, 'build/tests', name + '.png')
      assert.equal(hasRed(png('before')), false)
      assert.equal(hasRed(png('after')), true)
      assert.equal(hasRed(png('Flash')), true)
      assert.ok(readFileSync(png('Flash')).equals(readFileSync(png('after'))))
      console.log('AC-5 red cube absent on frame 1, present on frame 2 and in the failure picture')
    }
    if (!group || group === 'discovery') {
      writeFileSync(join(dir, 'uname'), '#!/bin/sh\necho Darwin\n', {mode:0o755})
      const mac = tool(['test'], {cwd:dir, env:{...process.env, PATH:dir + ':' + process.env.PATH}})
      assert.equal(mac.status, 1)
      assert.equal(mac.stdout + mac.stderr, 'engine: test requires Linux\n')
      rmSync(tests, {recursive:true})
      run('', 1, /no tests/i)
      mkdirSync(tests)
      writeFileSync(file, 'namespace playtest\npub fn Wrong() {}')
      run('', 1, /signature.*Wrong/i)
      writeFileSync(file, move)
      run('Absent', 1, /unknown test.*Absent/i)
      writeFileSync(join(tests, 'more.blood'), move)
      run('', 1, /duplicate.*Move/i)
      console.log('discovery rejects empty, invalid, unknown and duplicate tests')
    }
    for (const target of ['web', 'linux']) {
      if (group && group !== target) continue
      rmSync(tests, {recursive:true, force:true})
      const build = () => {
        ok(['build', target], {cwd})
        const out = join(cwd, 'build', target)
        return walkFiles(out).sort().map(path => [path, readFileSync(join(out, path))])
      }
      const before = build()
      mkdirSync(tests)
      writeFileSync(file, 'invalid Blood must stay out of a normal build')
      const after = build()
      assert.deepEqual(after.map(([p]) => p), before.map(([p]) => p))
      for (const [i, [path, bytes]] of before.entries()) assert.ok(bytes.equals(after[i][1]), path)
      console.log('AC-6', target, before.length, 'files byte-identical')
    }
  } finally {
    rmSync(dir, {recursive:true, force:true})
  }
}

const parts = {test: testPart, api, scaffold, starter, mcp, errors, check, 'check-time': checkTime, run, stats, single, package: packagePart, 'package-budget': packageBudgetPart, clean: cleanPart, export: exportPart, game: gamePart}
const chosen = process.argv[2] ? [process.argv[2]] : ['api', 'scaffold', 'errors', 'check', 'run']
for (const part of chosen) {
  assert.ok(parts[part], 'unknown part: ' + part)
  await parts[part]()
}
