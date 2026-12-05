/**
 * classroomRelayCore.d.mts — the classroom relay core's type surface (the
 * module itself is plain .mjs; the specs and the Vite plugin import it).
 */
export declare const RELAY_PATH: '/classroom-relay'

export interface RelayInfo {
  ok: boolean
  app: 'anatolab-classroom'
  path: string
  addresses: string[]
}

export declare function lanAddresses(): string[]
export declare function relayInfo(): RelayInfo
export declare function createClassroomRelay(opts?: {
  token?: string | null
  log?: (line: string) => void
  acceptRoot?: boolean
}): {
  handleUpgrade: (req: unknown, socket: unknown, head?: unknown) => boolean
  handleRequest: (req: unknown, res: unknown) => boolean
  rooms: Map<string, Set<unknown>>
}
