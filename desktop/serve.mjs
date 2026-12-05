#!/usr/bin/env node
/**
 * desktop/serve.mjs — the cross-platform local-server desktop mode.
 *
 * Starts the local origin (desktop/server.mjs — the built dist/ + the
 * zero-config classroom relay on the same port) on a free localhost port
 * and opens the user's default browser — no native toolchain required.
 * Works under both node and bun, on every platform.
 *
 * CLASS-RELAY-AUTO: the server carries the classroom relay at
 * /classroom-relay, so desktop-serve sessions get the same zero-config
 * multi-device rooms the dev/preview servers carry: the presenter opens a
 * room, shares the join link / QR, and every device on the network that
 * can open this address joins through it.
 *
 * Usage: npm run desktop:serve   (after npm run build)
 *   --port <n>    listen on a fixed port (default: a free one)
 *   --token <t>   require a shared token for relay joins
 */
import { spawn } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppServer } from './server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIST = join(HERE, '..', 'dist')

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const port = Number(opt('--port') ?? 0) || 0
const token = opt('--token') ?? null

const { port: actual } = await startAppServer({
  dist: DIST,
  port,
  token,
  log: (line) => console.log(`[anatolab] ${line}`),
})

const url = `http://localhost:${actual}/`
console.log(`[anatolab] open ${url} on any device on this machine,`)
console.log(`[anatolab] or share the classroom join link inside the app over the LAN.`)

// open the default browser — no cross-platform open dependency
const opener =
  process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open'
const openArgs = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
try {
  spawn(opener, openArgs, { stdio: 'ignore', detached: true }).on('error', () => {
    // opening the browser is best-effort — the URL is printed either way
  })
} catch {
  // some minimal environments have no opener at all — the URL is printed
}
