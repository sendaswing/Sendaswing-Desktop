/**
 * Profile tab: what the app knows about a golfer without anyone typing it in
 * (Nov 29 2026, replaces most of the old fill-in fields).
 *
 *  - Scorecard: their personal <DB>/<Player>/scorecard.json (scorecard:load):
 *    sessions, shots, grades, and per club their usual numbers + tendency
 *    (shot shape from spin axis, miss direction from offline).
 *  - Swings: their clips in the Swing Database index (club tags, angles,
 *    captures vs imports, favorites).
 *  - Earlier notes: fields typed in before Nov 29 (ball flight, usual miss,
 *    goals, drills, equipment, numbers). Still saved in players.json, shown
 *    read-only so nothing disappears.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { Target, Film, Star, ChevronDown, ChevronRight, ExternalLink } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { Metric } from '../home/ActivityCard'
import { sameName, type PlayerProfile } from '../../store/playerStore'
import { useScorecardStore } from '../../store/scorecardStore'
import { useSwingDbStore } from '../../store/swingDbStore'
import { useUiStore } from '../../store/uiStore'
import { ClubBadge } from '../common/ClubBadge'
import { clubLabel, sortClubs } from '../../../../shared/clubs'
import { gradeColor } from '../../lib/scorecard/useScorecard'
import {
  CALIBRATED_SHOTS, clubShotCount, fmtNum, savedAggs, type Agg, type ScorecardProfile
} from '../../lib/scorecard/profile'
import { shortDate } from '../../lib/home/stats'

const api = (): any => (window as any).electronAPI

function Card({ icon, title, sub, children, action }: {
  icon: React.ReactNode; title: string; sub?: string; children: React.ReactNode; action?: React.ReactNode
}) {
  return (
    <section className="p-4 rounded-2xl bg-forest-850 border border-white/[0.07] flex flex-col gap-3 min-w-0">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">{title}</h2>
        {sub && <span className="text-xs text-white/35 truncate">{sub}</span>}
        <span className="flex-1" />
        {action}
      </div>
      {children}
    </section>
  )
}

/** Shot shape + miss direction for one club, from their learned numbers. */
function tendency(m: Record<string, Agg> | undefined, hand: PlayerProfile['handedness'] | undefined): string {
  if (!m) return ''
  const parts: string[] = []
  const ax = m.spinAxis
  if (ax && ax.n >= CALIBRATED_SHOTS && Math.abs(ax.mean) >= 2) {
    const right = ax.mean > 0 // + = curves right
    parts.push(hand === 'Right' ? (right ? 'Fade' : 'Draw') : hand === 'Left' ? (right ? 'Draw' : 'Fade') : right ? 'Curves right' : 'Curves left')
  }
  const off = m.offline
  if (off && off.n >= CALIBRATED_SHOTS) {
    parts.push(Math.abs(off.mean) < 4 ? 'On line' : `Misses ${off.mean > 0 ? 'right' : 'left'} ${Math.round(Math.abs(off.mean))} yd`)
  }
  return parts.join(' · ')
}

function cell(a: Agg | undefined, unit: string): React.ReactNode {
  return a && a.n ? fmtNum(a.mean, unit) : <span className="text-white/20">—</span>
}

export function ScorecardCard({ name, profile }: { name: string; profile?: PlayerProfile }) {
  const setRoute = useUiStore((s) => s.setRoute)
  const [fetched, setFetched] = useState<ScorecardProfile | null>(null)
  const [path, setPath] = useState('')
  // When this golfer is the one scoring right now, follow the live store
  const live = useScorecardStore((s) => (sameName(s.player, name) ? s.profile : null))

  useEffect(() => {
    let cancelled = false
    setFetched(null)
    void api()?.scorecard?.load(name).then((r: any) => {
      if (cancelled || !r) return
      setFetched((r.profile as ScorecardProfile) ?? null)
      setPath(r.profilePath ?? '')
    }).catch(() => {})
    return () => { cancelled = true }
  }, [name])

  const sc: ScorecardProfile | null = live ?? fetched
  const learned = useMemo(() => savedAggs(sc, ''), [sc])
  const sessions = useMemo(
    () => Object.entries(sc?.sessions ?? {}).filter(([, s]) => s.shots > 0).sort(([a], [b]) => b.localeCompare(a)),
    [sc]
  )
  // Every club with shots, longest first
  const clubs = useMemo(() => sortClubs(Object.keys(learned).filter((c) => clubShotCount(learned, c) > 0)), [learned])

  const shots = sessions.reduce((n, [, s]) => n + s.shots, 0)
  const graded = sessions.filter(([, s]) => typeof s.overall === 'number')
  const latest = graded[0]?.[1].overall
  const best = graded.reduce<number | undefined>((m, [, s]) => (m === undefined || s.overall! > m ? s.overall : m), undefined)
  const known = clubs.filter((c) => clubShotCount(learned, c) >= CALIBRATED_SHOTS).length

  return (
    <Card
      icon={<Target size={15} className="text-gold-500" />}
      title="Scorecard"
      sub="Learned from every session"
      action={
        <button onClick={() => setRoute('scorecard')} className="flex items-center gap-1 text-[11px] text-white/45 hover:text-white">
          Open Scorecard <ExternalLink size={11} />
        </button>
      }
    >
      {sessions.length === 0 ? (
        <p className="text-xs text-white/40">
          No Scorecard shots yet. With {name} as the active player, shots hit on the Scorecard tab fill in their numbers here.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Metric label="Sessions" value={sessions.length} sub={`last ${shortDate(sessions[0][0])}`} />
            <Metric label="Shots" value={shots} />
            <Metric label="Latest grade" value={latest !== undefined ? Math.round(latest) : '—'} sub={best !== undefined ? `best ${Math.round(best)}` : undefined} />
            <Metric label="Clubs known" value={`${known}/${clubs.length}`} sub={`${CALIBRATED_SHOTS}+ shots each`} />
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-forest-950/40 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-white/35">
                  <th className="text-left font-medium px-3 py-2">Club</th>
                  <th className="text-right font-medium px-3 py-2">Carry</th>
                  <th className="text-right font-medium px-3 py-2">Ball speed</th>
                  <th className="text-right font-medium px-3 py-2">Launch</th>
                  <th className="text-right font-medium px-3 py-2">Spin</th>
                  <th className="text-left font-medium px-3 py-2">Tendency</th>
                </tr>
              </thead>
              <tbody>
                {clubs.map((c) => {
                  const m = learned[c]
                  const n = clubShotCount(learned, c)
                  return (
                    <tr key={c} className="border-t border-white/5">
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-2 align-middle"><ClubBadge club={c} size={22} /><span className="text-white/85 font-medium">{clubLabel(c)}</span></span>
                        <span className={cn('ml-2 text-[10px]', n >= CALIBRATED_SHOTS ? 'text-emerald-300/70' : 'text-amber-300/70')}>
                          {n >= CALIBRATED_SHOTS ? `${n} shots` : `learning ${n}/${CALIBRATED_SHOTS}`}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right text-white/75 whitespace-nowrap">{cell(m.carry, 'yd')}</td>
                      <td className="px-3 py-2 text-right text-white/75 whitespace-nowrap">{cell(m.ballSpeed, 'mph')}</td>
                      <td className="px-3 py-2 text-right text-white/75 whitespace-nowrap">{cell(m.launchAngle, '°')}</td>
                      <td className="px-3 py-2 text-right text-white/75 whitespace-nowrap">{cell(m.spinRate, 'rpm')}</td>
                      <td className="px-3 py-2 text-white/60 whitespace-nowrap">{tendency(m, profile?.handedness) || <span className="text-white/20">—</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-white/35">Recent sessions</span>
            <div className="flex flex-wrap gap-2">
              {sessions.slice(0, 8).map(([date, s]) => (
                <span key={date} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-forest-950/60 border border-white/[0.07] text-xs">
                  <span className="text-white/55">{shortDate(date)}</span>
                  <span className="text-white/35">{s.shots} shots</span>
                  <span className={cn('font-semibold', gradeColor(s.overall))}>{typeof s.overall === 'number' ? Math.round(s.overall) : '—'}</span>
                </span>
              ))}
            </div>
          </div>
          {path && <p className="text-[10px] text-white/25 truncate" title={path}>{path}</p>}
        </>
      )}
    </Card>
  )
}

export function SwingsCard({ name }: { name: string }) {
  const records = useSwingDbStore((s) => s.records)
  useEffect(() => { if (!records) void useSwingDbStore.getState().load() }, [records])

  const mine = useMemo(
    () => (records ?? []).filter((r) => (r.kind === 'capture' || r.kind === 'import') && sameName(r.player, name)),
    [records, name]
  )
  const count = (key: (r: (typeof mine)[number]) => string) => {
    const m = new Map<string, number>()
    for (const r of mine) { const k = key(r); m.set(k, (m.get(k) ?? 0) + 1) }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }
  const byClub = count((r) => r.club || 'Untagged')
  const byAngle = count((r) => r.angle || 'No angle')
  const captures = mine.filter((r) => r.kind === 'capture').length
  const favorites = mine.filter((r) => r.favorite).length
  const topClub = byClub.find(([c]) => c !== 'Untagged')

  return (
    <Card icon={<Film size={15} className="text-gold-500" />} title="Swings" sub="From their Swing Database folder">
      {records === null ? (
        <p className="text-xs text-white/40">Loading…</p>
      ) : mine.length === 0 ? (
        <p className="text-xs text-white/40">No clips saved for {name} yet.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Metric label="Clips" value={mine.length} />
            <Metric label="Captured" value={captures} sub={`${mine.length - captures} imported`} />
            <Metric label="Favorites" value={favorites} />
            <Metric label="Most worked on" value={topClub ? clubLabel(topClub[0]) : '—'} sub={topClub ? `${topClub[1]} clips` : 'tag clubs to see'} />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-white/35 w-14">Clubs</span>
              {byClub.map(([c, n]) => (
                <span key={c} className={cn('px-2 py-0.5 rounded text-[11px]', c === 'Untagged' ? 'bg-white/[0.03] text-white/35' : 'bg-white/5 text-white/70')}>
                  {c === 'Untagged' ? c : clubLabel(c)} <span className="text-white/40">{n}</span>
                </span>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-white/35 w-14">Angles</span>
              {byAngle.map(([a, n]) => (
                <span key={a} className="px-2 py-0.5 rounded bg-white/5 text-[11px] text-white/70">{a} <span className="text-white/40">{n}</span></span>
              ))}
              {favorites > 0 && (
                <span className="ml-1 flex items-center gap-1 text-[11px] text-amber-300/80"><Star size={11} className="fill-current" /> {favorites}</span>
              )}
            </div>
          </div>
        </>
      )}
    </Card>
  )
}

/** Fields typed in before Nov 29 — kept, read-only, only shown if any were filled. */
export function EarlierNotes({ profile }: { profile: PlayerProfile }) {
  const [open, setOpen] = useState(false)
  const rows: Array<[string, string]> = ([
    ['Ball flight', profile.ballFlight],
    ['Usual miss', profile.usualMiss],
    ['Goals', profile.goals],
    ['Drills', profile.drills],
    ['Driver', profile.equipment.driver],
    ['Woods / hybrids', profile.equipment.woods],
    ['Irons', profile.equipment.irons],
    ['Wedges', profile.equipment.wedges],
    ['Putter', profile.equipment.putter],
    ['Ball', profile.equipment.ball],
    ['Club speed', profile.numbers.clubSpeed && `${profile.numbers.clubSpeed} mph`],
    ['Ball speed', profile.numbers.ballSpeed && `${profile.numbers.ballSpeed} mph`],
    ['Driver carry', profile.numbers.driverCarry && `${profile.numbers.driverCarry} yd`],
    ['7-iron carry', profile.numbers.sevenIronCarry && `${profile.numbers.sevenIronCarry} yd`]
  ] as Array<[string, string]>).filter(([, v]) => v && v.trim())
  if (!rows.length) return null
  return (
    <section className="rounded-2xl border border-white/[0.07] bg-forest-850/60">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-2 px-4 py-2.5 text-xs text-white/50 hover:text-white/80">
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        Earlier notes <span className="text-white/30">({rows.length}, typed in before the Scorecard; read-only)</span>
      </button>
      {open && (
        <div className="px-4 pb-3 flex flex-col">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-3 text-xs py-1 border-t border-white/5 first:border-t-0">
              <span className="text-white/45 w-28 shrink-0">{k}</span>
              <span className="text-white/75 min-w-0 whitespace-pre-line break-words">{v}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

export function PlayerData({ name, profile }: { name: string; profile?: PlayerProfile }) {
  return (
    <div className="flex flex-col gap-4">
      <ScorecardCard name={name} profile={profile} />
      <SwingsCard name={name} />
      {profile && <EarlierNotes profile={profile} />}
    </div>
  )
}
