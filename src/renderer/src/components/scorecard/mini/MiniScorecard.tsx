/**
 * The Scorecard overlay (see miniWindow.tsx). Dec 4 2026, second pass
 * (Brendan): the widget is just the circle and its rings.
 *
 *   centre disc   the score being shown, big, drawn like the INVERSE club
 *                 badge (filled gold, dark-green serif number), with a small
 *                 label above it ("LAST SHOT", "7I · RUNNING" …)
 *   rings         one per score, each its own colour so cycling is easy to
 *                 follow: Last shot (gold), This club (green), Session (blue),
 *                 All-time (coral). The score in the middle gets the ring
 *                 hugging the disc, drawn a little thicker in its colour; the
 *                 other three keep their order outside it. Each ring fills
 *                 clockwise from 12 o'clock to its grade.
 *   ring labels   at about 11:30, one per ring, e.g. "SES 76", bigger and
 *                 outlined so they read over any sim scene
 *   club circle   a small circle attached outside the rings (bottom right)
 *                 with the current club's badge
 *   two buttons   floating outside the rings in the top corners: rotate (left)
 *                 and close (right)
 *
 * Only the circle, the club circle and the buttons take the mouse; the rest
 * of the window is see-through and click-through (miniWindow.tsx looks for
 * data-hit). Drag by the centre disc. Inline styles: the overlay is its own
 * document without the app's Tailwind (same as the Stream window).
 */
import React from 'react'
import { RotateCw, X } from 'lucide-react'
import { useScorecardStore } from '../../../store/scorecardStore'
import { useScorecard } from '../../../lib/scorecard/useScorecard'
import { useRating } from '../../../lib/scorecard/useRating'
import { poolKey } from '../../../lib/scorecard/profile'
import { clubLabel } from '../../../../../shared/clubs'
import { ClubBadge, BADGE_GOLD, BADGE_GREEN } from '../../common/ClubBadge'

export type OverlayFocus = 'shot' | 'club' | 'session' | 'master'

/** Window size (px, square) */
export const OVERLAY_SIZE = 300

const S = OVERLAY_SIZE
const c = S / 2
/** Centre disc radius */
const DISC_R = 60
const GAP = 3
/** The ring hugging the disc (the score in the middle) */
const FOCUS_W = 19
/** The other rings */
const RING_W = 13
/** Outer edge of the outermost ring; miniWindow uses it for click-through */
export const RINGS_OUTER = DISC_R + GAP + FOCUS_W + 3 * (GAP + RING_W)
/** Club circle: radius and where its centre sits (bottom right, touching the rings) */
const CLUB_R = 25
const CLUB_AT = { x: c + (RINGS_OUTER + CLUB_R - 8) * Math.SQRT1_2, y: c + (RINGS_OUTER + CLUB_R - 8) * Math.SQRT1_2 }
/** Buttons: top corners, outside the rings */
const BTN = 26
const BTN_INSET = 10

/** One colour per score, so cycling through is easy to follow */
const COLOR: Record<OverlayFocus, string> = {
  shot: '#f2c14e',
  club: '#4ade80',
  session: '#38bdf8',
  master: '#fb7185'
}
const ORDER: OverlayFocus[] = ['shot', 'club', 'session', 'master']

const fmt = (v: number | undefined): string => (v === undefined ? '—' : String(Math.round(v)))

const drag = { WebkitAppRegion: 'drag' } as React.CSSProperties
const noDrag = { WebkitAppRegion: 'no-drag' } as React.CSSProperties
/** Readable over any sim scene: a dark outline under the text */
const outline: React.CSSProperties = { paintOrder: 'stroke', stroke: 'rgba(0,0,0,0.75)', strokeWidth: 3, strokeLinejoin: 'round' }

const NEXT: Record<OverlayFocus, string> = { shot: 'this club', club: 'session', session: 'all-time', master: 'last shot' }

export function MiniScorecard({ focus, onRotate, onClose }: { focus: OverlayFocus; onRotate: () => void; onClose: () => void }) {
  const currentClub = useScorecardStore((s) => s.currentClub)
  const { shots, session } = useScorecard()
  const { rating } = useRating()

  // The four scores
  const last = shots[shots.length - 1]
  const lastGrade = last ? session?.shots[last.id] : undefined
  const pool = poolKey(currentClub)
  const clubGrade = session?.clubs.find((g) => g.club === pool)
  const clubTag = currentClub ? clubLabel(currentClub).toUpperCase() : 'NO CLUB'
  const score: Record<OverlayFocus, number | undefined> = {
    shot: (lastGrade?.final ?? lastGrade?.live)?.total,
    club: clubGrade?.running ?? clubGrade?.grade,
    session: session?.overall?.grade,
    master: rating?.overall
  }
  const label: Record<OverlayFocus, string> = { shot: 'Last shot', club: `${clubTag} · running`, session: 'Session', master: 'All-time' }
  const tag: Record<OverlayFocus, string> = { shot: 'SHOT', club: currentClub ? clubLabel(currentClub).toUpperCase() : 'CLUB', session: 'SES', master: 'ALL' }

  // The score in the middle hugs the disc; the others keep their order outside it
  const others = ORDER.filter((f) => f !== focus)
  const rings: Array<{ id: OverlayFocus; r: number; w: number }> = [
    { id: focus, r: DISC_R + GAP + FOCUS_W / 2, w: FOCUS_W },
    ...others.map((id, i) => ({ id, r: DISC_R + GAP + FOCUS_W + GAP + RING_W / 2 + i * (RING_W + GAP), w: RING_W }))
  ]

  return (
    <div style={{ position: 'relative', width: S, height: S, filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.8)) drop-shadow(0 2px 6px rgba(0,0,0,0.4))' }}>
      <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        {/* Score rings */}
        {rings.map(({ id, r, w }) => {
          const len = 2 * Math.PI * r
          const v = score[id] === undefined ? 0 : Math.max(0, Math.min(100, score[id]!))
          return (
            <g key={id} transform={`rotate(-90 ${c} ${c})`}>
              <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(10,15,12,0.62)" strokeWidth={w} />
              <circle cx={c} cy={c} r={r} fill="none" stroke={COLOR[id]} strokeOpacity={0.18} strokeWidth={w} />
              {v > 0 && (
                <circle
                  cx={c} cy={c} r={r} fill="none" stroke={COLOR[id]} strokeWidth={w - 2}
                  strokeLinecap="round" strokeDasharray={`${(len * v) / 100} ${len}`}
                  style={{ transition: 'stroke-dasharray 600ms ease' }}
                />
              )}
            </g>
          )
        })}

        {/* Ring labels at about 11:30: "SES 76" */}
        {rings.map(({ id, r, w }) => (
          <text
            key={`t-${id}`} x={c - 8} y={c - r + (w >= FOCUS_W ? 4.5 : 4)} textAnchor="end"
            fontSize={w >= FOCUS_W ? 13 : 11.5} fontWeight={800} letterSpacing={0.3}
            fill={COLOR[id]} style={outline}
          >
            {tag[id]} {fmt(score[id])}
          </text>
        ))}

        {/* Centre disc: the inverse club badge look */}
        <circle cx={c} cy={c} r={DISC_R} fill={BADGE_GOLD} />
        <circle cx={c} cy={c} r={DISC_R - 5} fill="none" stroke={BADGE_GREEN} strokeOpacity={0.35} strokeWidth={1.2} />
        <text x={c} y={c - 22} textAnchor="middle" fontSize={10} fontWeight={800} letterSpacing={1.2} fill={BADGE_GREEN}>
          {label[focus].toUpperCase()}
        </text>
        <text
          x={c} y={c + 24} textAnchor="middle" fontSize={56} fontWeight={700}
          fontFamily='Georgia, "Times New Roman", serif' fill={BADGE_GREEN} style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {fmt(score[focus])}
        </text>

        {/* Club circle, attached outside the rings */}
        <circle data-hit cx={CLUB_AT.x} cy={CLUB_AT.y} r={CLUB_R} fill="rgba(15,21,18,0.92)" stroke={BADGE_GOLD} strokeOpacity={0.6} strokeWidth={1.5} />
      </svg>

      {/* The club's badge inside the club circle */}
      <div data-hit title={currentClub ? `Club: ${clubLabel(currentClub)}` : 'No club picked'} style={{ position: 'absolute', left: CLUB_AT.x - CLUB_R + 3, top: CLUB_AT.y - CLUB_R + 3, width: (CLUB_R - 3) * 2, height: (CLUB_R - 3) * 2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <ClubBadge club={currentClub} size={(CLUB_R - 3) * 2} />
      </div>

      {/* Drag by the centre disc (a square inside it) */}
      <div style={{ ...drag, position: 'absolute', left: c - 40, top: c - 40, width: 80, height: 80 }} />

      {/* Buttons floating outside the rings, top corners */}
      <CornerButton side="left" title={`Show ${NEXT[focus]} in the middle`} onClick={onRotate}><RotateCw size={13} /></CornerButton>
      <CornerButton side="right" title="Close the overlay" onClick={onClose}><X size={14} /></CornerButton>
    </div>
  )
}

function CornerButton({ side, title, onClick, children }: { side: 'left' | 'right'; title: string; onClick: () => void; children: React.ReactNode }) {
  const [hover, setHover] = React.useState(false)
  return (
    <button
      data-hit
      title={title}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        ...noDrag, position: 'absolute', top: BTN_INSET, [side]: BTN_INSET, width: BTN, height: BTN, padding: 0, borderRadius: BTN / 2, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        border: `1.5px solid ${hover ? BADGE_GOLD : 'rgba(201,161,90,0.55)'}`,
        background: hover ? BADGE_GOLD : 'rgba(15,21,18,0.85)',
        color: hover ? BADGE_GREEN : '#ecd9a8'
      }}
    >
      {children}
    </button>
  )
}
