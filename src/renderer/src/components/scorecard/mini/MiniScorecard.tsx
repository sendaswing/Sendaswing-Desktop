/**
 * What the Scorecard mini window shows (see miniWindow.tsx). Four versions:
 * all-time rating · session grade · last shot · all three. Top bar = drag
 * handle + version buttons + close.
 *
 * Styles are inline: the mini window is its own document and doesn't get
 * the app's Tailwind stylesheet (same as the Stream window). Colours follow
 * the Scorecard look (forest green + gold).
 */
import React from 'react'
import { Trophy, Flag, Target, LayoutGrid, X, AlertTriangle } from 'lucide-react'
import { useScorecardStore } from '../../../store/scorecardStore'
import { useLaunchMonitorStore } from '../../../store/launchMonitorStore'
import { useScorecard } from '../../../lib/scorecard/useScorecard'
import { useRating } from '../../../lib/scorecard/useRating'
import { poolKey } from '../../../lib/scorecard/profile'
import { clubLabel } from '../../../../../shared/clubs'
import type { MiniVariant } from './miniWindow'

const C = {
  bg: '#0f1512',
  bar: '#131b17',
  line: 'rgba(201,161,90,0.25)',
  gold: '#c9a15a',
  goldSoft: '#ecd9a8',
  dim: 'rgba(255,255,255,0.45)',
  faint: 'rgba(255,255,255,0.25)',
  amber: '#fcd34d'
}

/** Same bands as gradeColor() in useScorecard.ts, as plain colours */
function gradeHex(v: number | undefined): string {
  if (v === undefined) return 'rgba(255,255,255,0.2)'
  if (v >= 90) return '#6ee7b7'
  if (v >= 75) return '#ffffff'
  if (v >= 50) return '#fcd34d'
  return '#fca5a5'
}

const fmt = (v: number | undefined): string => (v === undefined ? '—' : String(Math.round(v)))

const VARIANTS: Array<{ id: MiniVariant; icon: typeof Trophy; title: string }> = [
  { id: 'master', icon: Trophy, title: 'All-time rating only' },
  { id: 'session', icon: Flag, title: 'Session grade' },
  { id: 'shot', icon: Target, title: 'Last shot' },
  { id: 'full', icon: LayoutGrid, title: 'All three' }
]

const drag = { WebkitAppRegion: 'drag' } as React.CSSProperties
const noDrag = { WebkitAppRegion: 'no-drag' } as React.CSSProperties

export function MiniScorecard({ variant, onVariant, onClose }: { variant: MiniVariant; onVariant: (v: MiniVariant) => void; onClose: () => void }) {
  const currentClub = useScorecardStore((s) => s.currentClub)
  const player = useScorecardStore((s) => s.player)
  const scanDetail = useLaunchMonitorStore((s) => s.statuses['screen']?.detail ?? '')
  const { shots, session, deviationsFor } = useScorecard()
  const { rating } = useRating()

  // The numbers
  const last = shots[shots.length - 1]
  const lastGrade = last ? session?.shots[last.id] : undefined
  const shotTotal = (lastGrade?.final ?? lastGrade?.live)?.total
  const pool = poolKey(currentClub)
  const clubGrade = session?.clubs.find((c) => c.club === pool)
  const clubValue = clubGrade?.running ?? clubGrade?.grade
  const overall = session?.overall?.grade
  const allTime = rating?.overall
  const cause = lastGrade?.diagnosis && !/^On target/.test(lastGrade.diagnosis.summary) ? lastGrade.diagnosis.causes[0]?.text : undefined
  const why = cause ?? (lastGrade?.status === 'baseline' ? 'Setting baseline' : lastGrade?.diagnosis?.summary ?? lastGrade?.message ?? (last ? deviationsFor(last)[0]?.text : undefined))
  const shotInfo = last
    ? [clubLabel(last.club) || 'No club', last.metrics.carry !== undefined ? `${Math.round(last.metrics.carry)} yd` : ''].filter(Boolean).join(' · ')
    : 'No shots yet'

  // Screen reading paused because this box is over the sim's numbers
  const covering = /mini window/i.test(scanDetail) && /^Paused/.test(scanDetail)

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', background: C.bg, border: `1px solid ${covering ? C.amber : C.line}`, color: '#fff' }}>
      {/* Top bar: drag anywhere here */}
      <div style={{ ...drag, height: 22, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 2, padding: '0 3px 0 7px', background: C.bar, borderBottom: `1px solid ${C.line}` }}>
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.2, color: C.gold, flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
          {variant === 'full' && player ? `SCORECARD · ${player.toUpperCase()}` : 'SCORECARD'}
        </span>
        {VARIANTS.map(({ id, icon: Icon, title }) => (
          <button
            key={id}
            title={title}
            onClick={() => onVariant(id)}
            style={{ ...noDrag, width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', borderRadius: 4, cursor: 'pointer', background: variant === id ? 'rgba(201,161,90,0.22)' : 'transparent', color: variant === id ? C.goldSoft : C.faint, padding: 0 }}
          >
            <Icon size={11} />
          </button>
        ))}
        <button
          title="Close the mini window"
          onClick={onClose}
          style={{ ...noDrag, width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', borderRadius: 4, cursor: 'pointer', background: 'transparent', color: C.faint, padding: 0, marginLeft: 2 }}
        >
          <X size={11} />
        </button>
      </div>

      {/* Body: also a drag area, so the box moves from anywhere */}
      <div style={{ ...drag, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '4px 10px 6px' }}>
        {variant === 'master' && (
          <Big label="All-time" sub={rating?.provisional ? 'provisional' : player || undefined} value={allTime} />
        )}
        {variant === 'session' && (
          <Big
            label={`Session · ${shots.length} shot${shots.length === 1 ? '' : 's'}`}
            sub={clubGrade ? `${clubLabel(pool)} ${fmt(clubValue)}` : undefined}
            value={overall}
          />
        )}
        {variant === 'shot' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <Big label="Last shot" value={shotTotal} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: C.goldSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shotInfo}</div>
              {why && <div style={{ fontSize: 10.5, color: 'rgba(253,230,138,0.85)', lineHeight: 1.3, marginTop: 2, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{why}</div>}
            </div>
          </div>
        )}
        {variant === 'full' && (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-around', gap: 6 }}>
              <Big label="All-time" value={allTime} size={38} sub={rating?.provisional ? 'provisional' : undefined} />
              <Divider />
              <Big label={`Session · ${shots.length}`} value={overall} size={38} sub={clubGrade ? `${clubLabel(pool)} ${fmt(clubValue)}` : undefined} />
              <Divider />
              <Big label="Last shot" value={shotTotal} size={38} sub={last ? shotInfo : undefined} />
            </div>
            {why && (
              <div style={{ fontSize: 10.5, color: 'rgba(253,230,138,0.85)', textAlign: 'center', marginTop: 5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={why}>{why}</div>
            )}
          </>
        )}
      </div>

      {covering && (
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, padding: '2px 6px', background: 'rgba(252,211,77,0.15)', color: C.amber, fontSize: 9.5 }}>
          <AlertTriangle size={10} /> Over the sim's numbers — drag me aside
        </div>
      )}
    </div>
  )
}

function Big({ label, value, sub, size = 44 }: { label: string; value: number | undefined; sub?: string; size?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0 }}>
      <div style={{ fontSize: 9.5, fontWeight: 600, letterSpacing: 0.6, textTransform: 'uppercase', color: C.dim, whiteSpace: 'nowrap' }}>{label}</div>
      <div style={{ fontSize: size, fontWeight: 800, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', color: gradeHex(value) }}>{fmt(value)}</div>
      {sub && <div style={{ fontSize: 10, color: C.faint, whiteSpace: 'nowrap', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div>}
    </div>
  )
}

function Divider() {
  return <div style={{ width: 1, alignSelf: 'stretch', margin: '6px 0', background: C.line }} />
}
