#!/usr/bin/env node
/**
 * desktop/dev.mjs — run AnatoLab in a native desktop window (dev mode).
 *
 * Chain: vite dev server (hot reloads, port 3000) → Electron window pointed
 * at it (ANATOLAB_DEV_URL). The dev server carries the classroom relay
 * itself (tools/viteClassroom.mjs), so dev windows get the same
 * zero-config multi-device rooms the packaged app gets.
 *
 * Usage: npm run desktop:dev   (electron ships as a devDependency)
 */
import { spawn } from 'node:child_process'

const children = []
const stop = () => {
  for (const child of children) child.kill('SIGTERM')
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

// 1 — the dev server
const vite = spawn('npx', ['vite', '--port', '3000', '--strictPort'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
})
children.push(vite)

// 2 — wait for it to answer before opening the window
const waitFor = async (url, tries = 80) => {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    } catch {
      // not up yet — retry on the next tick
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  return false
}

const up = await waitFor('http://localhost:3000/')
if (!up) {
  console.error('[desktop] the vite dev server never answered on :3000 — stopping.')
  stop()
}

// 3 — the native window on the dev server
console.log('\n[desktop] opening the Electron window on http://localhost:3000/ …')
const electron = spawn('npx', ['electron', '.'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, ANATOLAB_DEV_URL: 'http://localhost:3000/' },
})
children.push(electron)
electron.on('exit', stop)
