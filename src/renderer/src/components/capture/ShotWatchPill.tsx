/**
 * Capture's "is the app watching for the shot?" light (Dec 3 2026, Brendan:
 * it should be easy to tell when the system is looking for new data). Left
 * side of Capture's footer. Reads the launch-monitor statuses only.
 *
 *  green, pulsing   watching (screen reading / GSPro / R10 …) for the next shot
 *  gold, pulsing    a strike was just heard: reading the sim for its numbers
 *  green, solid     a shot's numbers just arrived
 *  amber            paused (Sendaswing in front of the sim) or a problem
 *  grey             no launch monitor switched on → opens Settings
 */
import React, { useEffect, useState } from 'react'
import { ArtIcon } from '../common/ArtIcon'
import { importScan } from '../common/artIcons'
import { cn } from '../../lib/utils/cn'
import { useLaunchMonitorStore } from '../../store/launchMonitorStore'
import { useUiStore } from '../../store/uiStore'
import type { ConnectorId, ConnectorStatus } from '../../../../shared/launchMonitor'

const NAMES: Record<ConnectorId, string> = {
  screen: 'the sim screen',
  openConnect: 'GSPro',
  garmin: 'Garmin R10',
  http: 'web inbox',
  folder: 'export folder',
  file: 'CSV'
}

/** How long after a strike / a shot the light shows it */
const STRIKE_MS = 15000
const SHOT_MS = 4000

export function ShotWatchPill() {
  const statuses = useLaunchMonitorStore((s) => s.statuses)
  const recent = useLaunchMonitorStore((s) => s.recent)
  const setRoute = useUiStore((s) => s.setRoute)
  const [strikeAt, setStrikeAt] = useState(0)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    const onStrike = (): void => setStrikeAt(Date.now())
    window.addEventListener('sas:strike', onStrike)
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => { window.removeEventListener('sas:strike', onStrike); clearInterval(t) }
  }, [])

  // One-off CSV import isn't something that "watches"
  const on = (Object.values(statuses) as ConnectorStatus[]).filter((s) => s.state !== 'off' && s.id !== 'file')
  const last = recent.find((r) => !r.test)
  const lastAt = last ? Date.parse(last.at) : 0
  const screen = statuses['screen']
  const paused = screen?.state === 'listening' && /^Paused/.test(screen.detail)
  const problem = on.find((s) => s.state === 'error')

  let tone: 'grey' | 'green' | 'gold' | 'amber' = 'green'
  let pulse = true
  let text: string
  let title: string | undefined

  if (!on.length) {
    tone = 'grey'
    pulse = false
    text = 'No launch monitor on'
    title = 'Switch one on in Settings → Launch Monitors (read the sim screen, GSPro, Garmin R10…)'
  } else if (lastAt && now - lastAt < SHOT_MS) {
    pulse = false
    const carry = last?.metrics.carry
    text = `Shot read ✓${carry !== undefined ? ` ${Math.round(carry)} yd` : ''}`
  } else if (problem) {
    tone = 'amber'
    pulse = false
    text = problem.detail || 'Launch monitor problem'
    title = `${NAMES[problem.id]}: ${problem.detail}`
  } else if (paused) {
    tone = 'amber'
    pulse = false
    text = 'Paused: move Sendaswing off the sim\'s numbers'
    title = screen?.detail
  } else if (now - strikeAt < STRIKE_MS) {
    tone = 'gold'
    text = 'Strike heard · reading the shot…'
  } else {
    const names = [...new Set(on.map((s) => NAMES[s.id]))]
    text = `Watching ${names.join(' + ')} for the next shot`
    title = on.map((s) => `${NAMES[s.id]}: ${s.detail}`).join('\n')
  }

  const dot = { grey: 'bg-white/25', green: 'bg-emerald-400', gold: 'bg-gold-400', amber: 'bg-amber-400' }[tone]
  const txt = { grey: 'text-white/40', green: 'text-emerald-200/90', gold: 'text-gold-200', amber: 'text-amber-200' }[tone]

  return (
    <button
      onClick={() => setRoute('settings')}
      title={title ?? 'Launch monitor settings'}
      className="flex items-center gap-2 h-8 px-3 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] min-w-0 max-w-full"
    >
      {tone === 'grey' ? (
        <ArtIcon src={importScan} size={15} className="text-white/30" />
      ) : (
        <span className="relative flex w-2.5 h-2.5 shrink-0">
          {pulse && <span className={cn('absolute inline-flex w-full h-full rounded-full opacity-60 animate-ping', dot)} />}
          <span className={cn('relative inline-flex w-2.5 h-2.5 rounded-full', dot)} />
        </span>
      )}
      <span className={cn('text-[11px] truncate', txt)}>{text}</span>
    </button>
  )
}
