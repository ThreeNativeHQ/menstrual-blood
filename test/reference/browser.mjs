import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { once } from 'node:events'

// A machine without a graphics card, such as the CI runner, draws with SwiftShader.
// The compositor also draws with SwiftShader: a software Vulkan driver such as lavapipe cannot present the canvas.
const soft = !!process.env.STRESS_CPU_ADAPTER
export const gpuArgs = ['--enable-unsafe-webgpu','--use-angle=' + (soft ? 'swiftshader' : 'vulkan'),'--enable-features=Vulkan',
  ...soft ? ['--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader'] : []]

export async function browser(root, run, before, phone, watch) {
  const server = createServer(async (req, res) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin")
    res.setHeader("Cross-Origin-Embedder-Policy", "require-corp")
    if (req.url === '/') return res.writeHead(200, {'Content-Type':'text/html'}).end('<!doctype html>')
    const file = resolve(root, '.' + req.url.split('?')[0])
    try {
      if (!file.startsWith(resolve(root) + sep)) throw Error()
      const data = await readFile(file)
      res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' :
        file.endsWith('.html') ? 'text/html' : 'text/javascript')
      res.end(data)
    } catch {
      res.writeHead(404).end()
    }
  }).listen(Number(process.env.WEB_PORT ?? 0), '127.0.0.1')
  await once(server, 'listening')
  let chrome
  try {
    chrome = await chromium.launch({args: gpuArgs})
    const page = await chrome.newPage(phone)
    page.on("pageerror", e => console.error(e))
    page.on("console", m => { if (m.type() === "error") console.error(m.text()) })
    await before?.(page)
    await watch?.(page)
    await page.goto('http://127.0.0.1:' + server.address().port + (before || watch ? '/index.html' : '/'))
    await run(page)
  } finally {
    await chrome?.close()
    server.close()
  }
}
