/**
 * What every launch monitor connection gets from the hub (index.ts). Kept
 * free of Electron imports so the connections can be tested with plain Node
 * (src/main/ipc/launchMonitor/checks.ts).
 */
import { networkInterfaces } from 'os'
import type { ConnectorId, ConnectorStatus, LmShot } from '../../../shared/launchMonitor'

export interface ConnectorHost {
  /** A shot arrived: send it to the renderer (Scorecard) */
  shot: (shot: LmShot) => void
  /** Update this connection's status line */
  status: (id: ConnectorId, patch: Partial<ConnectorStatus>) => void
  /** Club picked in Sendaswing + handedness, for monitors that want to know (GSPro "player" message) */
  player: () => { club: string; handed: 'RH' | 'LH' }
  log: (msg: string, err?: unknown) => void
}

/** IPv4 addresses other devices on the network can reach this PC on (phone → R10 link). */
export function lanAddresses(): string[] {
  const out: string[] = []
  for (const list of Object.values(networkInterfaces())) {
    for (const n of list ?? []) {
      if (n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.')) out.push(n.address)
    }
  }
  return out
}

/** Friendly words for socket errors. */
export function socketError(err: unknown, port: number): string {
  const code = (err as { code?: string })?.code
  if (code === 'EADDRINUSE') return `Port ${port} is already in use by another program`
  if (code === 'EACCES') return `Windows won't let Sendaswing use port ${port}`
  if (code === 'ECONNREFUSED') return 'Nothing is listening there'
  return err instanceof Error ? err.message : String(err)
}
