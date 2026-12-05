/**
 * classroomTransport.spec.ts — CLASS-RELAY-AUTO: the pure transport
 * helpers' contract. The join-link builder, the localhost→LAN link origin,
 * the auto relay URL derivation and the URL normalizer (the existing
 * relay rules) — all headless, no WebSocket needed.
 */
import { describe, expect, it } from 'vitest'
import {
  autoRelayUrl,
  buildJoinLink,
  joinLinkOrigin,
  normalizeRelayUrl,
  openRoomChannel,
  type RoomTransport,
} from '../src/lib/classroomTransport'

describe('autoRelayUrl', () => {
  it('derives the ws endpoint from the page origin', () => {
    expect(autoRelayUrl('http://localhost:3000')).toBe('ws://localhost:3000/classroom-relay')
    expect(autoRelayUrl('https://anatolab.example.org/')).toBe('wss://anatolab.example.org/classroom-relay')
    expect(autoRelayUrl('http://192.168.1.20:5173/')).toBe('ws://192.168.1.20:5173/classroom-relay')
  })
})

describe('buildJoinLink', () => {
  it('builds a classroom hash route carrying the code', () => {
    const link = buildJoinLink('http://192.168.1.20:3000', 'ab12cd')
    expect(link).toBe('http://192.168.1.20:3000/#/classroom?join=AB12CD')
  })
  it('uppercases and extra-encodes the code and merges extra params', () => {
    const link = buildJoinLink('https://site.example/', 'xy99zz', { lang: 'fr' })
    expect(link).toBe('https://site.example/#/classroom?join=XY99ZZ&lang=fr')
  })
})

describe('joinLinkOrigin', () => {
  it('keeps a non-localhost origin as-is', () => {
    expect(joinLinkOrigin('http://192.168.1.20:3000', '192.168.1.20', ['10.0.0.5'])).toBe('http://192.168.1.20:3000')
    expect(joinLinkOrigin('https://anatolab.example.org', 'anatolab.example.org', [])).toBe('https://anatolab.example.org')
  })
  it('swaps localhost for the host\'s LAN address (scheme + port kept)', () => {
    expect(joinLinkOrigin('http://localhost:3000', 'localhost', ['192.168.1.20', '10.0.0.5'])).toBe('http://192.168.1.20:3000')
    expect(joinLinkOrigin('http://127.0.0.1:3000', '127.0.0.1', ['192.168.1.20'])).toBe('http://192.168.1.20:3000')
  })
  it('falls back to the origin when no usable LAN address exists', () => {
    expect(joinLinkOrigin('http://localhost:3000', 'localhost', [])).toBe('http://localhost:3000')
    // link-local 169.254.* and loopback addresses are not shareable
    expect(joinLinkOrigin('http://localhost:3000', 'localhost', ['169.254.1.9'])).toBe('http://localhost:3000')
  })
})

describe('normalizeRelayUrl (the manual relay rules, unchanged)', () => {
  it('accepts ws:// and wss://, upgrades http(s)://, refuses the rest', () => {
    expect(normalizeRelayUrl('ws://h:8787')).toBe('ws://h:8787')
    expect(normalizeRelayUrl('wss://h:8787/relay')).toBe('wss://h:8787/relay')
    expect(normalizeRelayUrl('http://h:8787')).toBe('ws://h:8787')
    expect(normalizeRelayUrl('https://h:8787')).toBe('wss://h:8787')
    expect(normalizeRelayUrl('  ')).toBe('')
    expect(normalizeRelayUrl('not a url')).toBe('')
  })
})

describe('openRoomChannel (no relay URL = the local transport)', () => {
  it('opens a local BroadcastChannel transport for an empty relay', () => {
    let transport: RoomTransport | null = null
    try {
      transport = openRoomChannel('TESTLC', 'presenter', { relayUrl: '' })
      expect(transport.kind).toBe('local')
      expect(transport.connected).toBe(true)
    } finally {
      transport?.close()
    }
  })
})
