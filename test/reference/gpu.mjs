import assert from 'node:assert/strict'

export async function ready(page) {
  await page.waitForFunction(() => !!window.tick || document.querySelector('p').textContent, null, {polling:50, timeout:30000})
  assert.equal(await page.locator('p').textContent(), '')
}

export function hook(page) { return page.addInitScript(() => {
  window.stats = {calls:0, buffers:0, uploadBytes:0, draws:0, imports:0, textures:0, texturesDestroyed:0, pipelines:0}
  window.contexts = []
  const raf = window.requestAnimationFrame
  window.requestAnimationFrame = callback => {
    if (callback.name === 'tick') { window.tick = callback; return 1 }
    return raf.call(window, callback)
  }
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    window.contexts.push(type)
    return getContext.call(this, type, ...rest)
  }
  const instantiate = WebAssembly.instantiate
  WebAssembly.instantiate = async (module, ...rest) => {
    window.stats.imports += WebAssembly.Module.imports(module).length
    const instance = await instantiate(module, ...rest)
    window.wasm = instance.exports
    const counted = {...instance.exports}
    for (const key of ['start', 'frame', 'resize']) {
      counted[key] = (...args) => { window.stats.calls++; return instance.exports[key](...args) }
    }
    return {exports: counted}
  }
  if (!window.GPUDevice) return
  for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) {
    const make = GPUDevice.prototype[name]
    if (make) GPUDevice.prototype[name] = function (...args) { window.stats.pipelines++; return make.apply(this, args) }
  }
  const {createBuffer, createTexture} = GPUDevice.prototype, {writeBuffer, writeTexture} = GPUQueue.prototype
  GPUDevice.prototype.createBuffer = function (...args) { window.stats.buffers++; return createBuffer.apply(this, args) }
  GPUDevice.prototype.createTexture = function (...args) { window.stats.textures++; return createTexture.apply(this, args) }
  if (window.GPUTexture) {
    const destroyTexture = GPUTexture.prototype.destroy
    GPUTexture.prototype.destroy = function (...args) { window.stats.texturesDestroyed++; return destroyTexture.apply(this, args) }
  }
  GPUQueue.prototype.writeBuffer = function (...args) { window.stats.uploadBytes += args[4]; return writeBuffer.apply(this, args) }
  // Texture uploads count too: the data is a view of the app's memory, so its length is the bytes uploaded.
  GPUQueue.prototype.writeTexture = function (...args) { window.stats.uploadBytes += args[1].byteLength; return writeTexture.apply(this, args) }
  // One draw can hold several objects.
  window.objects = 0
  for (const name of ['draw', 'drawIndexed']) {
    const draw = GPURenderPassEncoder.prototype[name]
    GPURenderPassEncoder.prototype[name] = function (...args) { window.stats.draws++; window.objects += args[1] ?? 1; return draw.apply(this, args) }
  }
}) }
