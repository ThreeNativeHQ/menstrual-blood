// A speed run gets the graphics card lock although picture runs keep coming, and it runs alone.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const dir = mkdtempSync(join(tmpdir(), 'gpu-lock-')), env = { ...process.env, GPU_LOCK: join(dir, 'gpu.lock') }
const sleep = ms => new Promise(done => setTimeout(done, ms))
let shared = 0, alone, overlap = 0
const run = (seconds, ...mode) => new Promise(done => {
  const child = spawn('tools/gpu-lock', [...mode, 'sh', '-c', `echo in; sleep ${seconds}; echo out`], { env })
  child.stdout.on('data', text => {
    for (const word of String(text).trim().split('\n')) {
      if (mode.length) shared += word === 'in' ? 1 : -1
      else if (word === 'in') { alone = Date.now(); assert.equal(shared, 0, 'a picture run overlaps the speed run') }
      overlap = Math.max(overlap, shared)
    }
  })
  child.on('exit', done)
})
try {
  // Six picture runs of 0.5 s start 0.15 s apart, so more than two are there at a time and there is no gap between them.
  const start = Date.now(), jobs = []
  for (let i = 0; i < 6; i++) { jobs.push(run(0.5, '-s')); if (i === 1) jobs.push(run(0.1)); await sleep(150) }
  await Promise.all(jobs)
  assert.equal(overlap, 2, 'two picture runs share the lock, and no more')
  assert(alone - start < 1300, `the speed run waited ${alone - start} ms`)
  console.log(`the speed run waited ${alone - start - 150} ms with a constant stream of picture runs`)
  // A job that holds the lock starts a program that asks for it again, while a speed run waits in between.
  const nested = spawn('tools/gpu-lock', ['-s', 'sh', '-c', 'sleep 0.3; tools/gpu-lock -s true; exit $?'], { env, detached: true })
  const done = new Promise(end => nested.on('exit', end))
  await sleep(100)
  const waiting = run(0)
  const stuck = setTimeout(() => process.kill(-nested.pid), 3000)
  assert.equal(await done, 0, 'a job inside a locked job waits for its own lock')
  clearTimeout(stuck)
  await waiting
} finally { rmSync(dir, { recursive: true, force: true }) }
