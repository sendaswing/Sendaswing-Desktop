/**
 * Club data as pictures (3D range view, Dec 8 2026): Sendaswing's own
 * infographics for what the club did at impact.
 *
 *   Overhead   — target line, club path, face, launch direction from above
 *   Side on    — attack angle, dynamic loft and the spin loft between them
 *   Strike     — where the ball met the face
 *   Spin axis  — the ball's tilted axis and which way it curves
 *   Speed      — club speed → ball speed with the smash factor dial
 *
 * Numbers in are WORLD signs (ShotMetrics: + = right of target). The words
 * (open/closed, in-to-out) are golfer-relative through anatomy.ts, so a
 * left-hander reads them the right way round. Angles in the overhead and
 * side pictures are drawn 2× so small numbers are visible; the labels give
 * the real values. Values the engine filled in (not read from the monitor)
 * show with *.
 */
import React from 'react'
import { toOpenSide, type Hand } from '../../../lib/scorecard/physics/anatomy'
import type { ShotMetrics } from '../../../lib/scorecard/types'

const GOLD = '#c9a15a'
const GOLD_LT = '#ecd9a8'
const PATH = '#7dd3fc'
const FACE = '#f3e6c4'
const DIM = 'rgba(255,255,255,0.18)'
const EXAG = 2
const MAX_DRAW = 32

export interface ClubData {
  m: ShotMetrics
  /** Keys the engine estimated (shown with *) */
  estimated?: Set<keyof ShotMetrics>
  hand: Hand
}

const f1 = (v: number): string => (Math.abs(v) < 0.05 ? '0' : Math.abs(v).toFixed(1).replace(/\.0$/, ''))
const star = (d: ClubData, k: keyof ShotMetrics): string => (d.estimated?.has(k) ? '*' : '')
const draw = (deg: number): number => Math.max(-MAX_DRAW, Math.min(MAX_DRAW, deg * EXAG))
const rad = (deg: number): number => (deg * Math.PI) / 180

function Frame({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <figure title={note} className="flex flex-col gap-1.5 rounded-xl bg-black/25 border border-white/[0.06] p-2.5 min-w-0">
      <figcaption className="text-[10px] uppercase tracking-[0.1em] font-semibold text-gold-500/90">{title}</figcaption>
      {children}
      {note && <p className="text-[9px] text-white/30 leading-snug">{note}</p>}
    </figure>
  )
}

function Missing({ what }: { what: string }) {
  return <div className="h-[110px] flex items-center justify-center text-[11px] text-white/30 text-center px-4">No {what} from the monitor on this shot</div>
}

function Legend({ items }: { items: Array<{ color: string; label: string; value: string; dashed?: boolean }> }) {
  return (
    <div className="flex flex-col gap-0.5">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-1.5 text-[11px] leading-tight">
          <svg width="12" height="6" className="shrink-0"><line x1="0" y1="3" x2="12" y2="3" stroke={it.color} strokeWidth="2.5" strokeDasharray={it.dashed ? '3 2' : undefined} /></svg>
          <span className="text-white/50 whitespace-nowrap">{it.label}</span>
          <span className="flex-1" />
          <span className="text-white/90 tabular-nums whitespace-nowrap">{it.value}</span>
        </div>
      ))}
    </div>
  )
}

/** Arrow from (x,y) at `deg` from straight up (+ = clockwise/right), length len */
function Arrow({ x, y, deg, len, color, dashed, width = 2.5, back = 0 }: { x: number; y: number; deg: number; len: number; color: string; dashed?: boolean; width?: number; back?: number }) {
  const dx = Math.sin(rad(deg))
  const dy = -Math.cos(rad(deg))
  const x0 = x - dx * back
  const y0 = y - dy * back
  const x1 = x + dx * len
  const y1 = y + dy * len
  const hx = -dy
  const hy = dx
  const h = 6
  return (
    <g>
      <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dashed ? '5 4' : undefined} />
      <path d={`M${x1 + dx * 2} ${y1 + dy * 2} L${x1 - dx * h + hx * h * 0.6} ${y1 - dy * h + hy * h * 0.6} L${x1 - dx * h - hx * h * 0.6} ${y1 - dy * h - hy * h * 0.6} Z`} fill={color} />
    </g>
  )
}

// ── Overhead: path, face, start line ─────────────────────────────────────────

export function OverheadDelivery({ d }: { d: ClubData }) {
  const { m, hand } = d
  const path = m.clubPath
  const face = m.faceAngle ?? (path !== undefined && m.faceToPath !== undefined ? path + m.faceToPath : undefined)
  const ftp = m.faceToPath ?? (face !== undefined && path !== undefined ? face - path : undefined)
  const start = m.launchDirection
  if (path === undefined && face === undefined && start === undefined) return <Frame title="Overhead"><Missing what="club path or face" /></Frame>
  const cx = 100
  const cy = 118
  const pathWord = (v: number): string => (toOpenSide(v, hand) > 0.05 ? 'in-to-out' : toOpenSide(v, hand) < -0.05 ? 'out-to-in' : 'square')
  const faceWord = (v: number): string => (toOpenSide(v, hand) > 0.05 ? 'open' : toOpenSide(v, hand) < -0.05 ? 'closed' : 'square')
  // in-to-out for a right-hander points right; the world sign already says which way
  let shape = ''
  if (ftp !== undefined) {
    const o = toOpenSide(ftp, hand)
    shape = Math.abs(o) < 1 ? 'Straight-ish curve' : o > 0 ? (hand === 'R' ? 'Curves right (fade/slice side)' : 'Curves left (fade/slice side)') : hand === 'R' ? 'Curves left (draw/hook side)' : 'Curves right (draw/hook side)'
  }
  return (
    <Frame title="Overhead · club delivery" note="Seen from above, target at the top. Angles drawn 2× for clarity.">
      <svg viewBox="0 0 200 170" className="w-full h-[112px]">
        {/* target line */}
        <line x1={cx} y1="8" x2={cx} y2="164" stroke={GOLD} strokeOpacity="0.45" strokeDasharray="2 4" />
        <text x={cx + 4} y="14" fontSize="8" fill={GOLD} fillOpacity="0.8">TARGET</text>
        {/* angle ticks */}
        {[-20, -10, 10, 20].map((a) => (
          <line key={a} x1={cx + Math.sin(rad(a * EXAG)) * 70} y1={cy - Math.cos(rad(a * EXAG)) * 70} x2={cx + Math.sin(rad(a * EXAG)) * 76} y2={cy - Math.cos(rad(a * EXAG)) * 76} stroke={DIM} />
        ))}
        {/* club path through the ball */}
        {path !== undefined && <Arrow x={cx} y={cy} deg={draw(path)} len={62} back={44} color={PATH} />}
        {/* start line */}
        {start !== undefined && <Arrow x={cx} y={cy} deg={draw(start)} len={92} color="#ffffff" dashed width={1.6} />}
        {/* face: a bar square to its aim, centred on the ball's back */}
        {face !== undefined && (
          <g transform={`rotate(${draw(face)} ${cx} ${cy + 9})`}>
            <rect x={cx - 22} y={cy + 7} width="44" height="5" rx="2" fill={FACE} />
            <line x1={cx} y1={cy + 7} x2={cx} y2={cy - 26} stroke={FACE} strokeOpacity="0.55" strokeWidth="1.2" />
          </g>
        )}
        <circle cx={cx} cy={cy} r="5.5" fill="#fff" />
      </svg>
      <Legend items={[
        ...(path !== undefined ? [{ color: PATH, label: 'Path', value: `${f1(path)}°${star(d, 'clubPath')} ${pathWord(path)}` }] : []),
        ...(face !== undefined ? [{ color: FACE, label: 'Face', value: `${f1(face)}°${star(d, 'faceAngle')} ${faceWord(face)}` }] : []),
        ...(ftp !== undefined ? [{ color: GOLD, label: 'Face–path', value: `${f1(ftp)}°${star(d, 'faceToPath')} ${faceWord(ftp)}` }] : []),
        ...(start !== undefined ? [{ color: '#ffffff', label: 'Start', value: `${f1(start)}°${star(d, 'launchDirection')} ${start > 0.05 ? 'right' : start < -0.05 ? 'left' : 'straight'}`, dashed: true }] : [])
      ]} />
      {shape && <p className="text-[11px] text-gold-200/80">{shape}</p>}
    </Frame>
  )
}

// ── Side on: attack, loft, spin loft, launch ─────────────────────────────────

export function SideDelivery({ d }: { d: ClubData }) {
  const { m } = d
  const aa = m.attackAngle
  const loft = m.dynamicLoft
  const launch = m.launchAngle
  const spinLoft = m.spinLoft ?? (loft !== undefined && aa !== undefined ? loft - aa : undefined)
  if (aa === undefined && loft === undefined && launch === undefined) return <Frame title="Side on"><Missing what="attack angle or loft" /></Frame>
  // Target to the right; ball at (70, 120)
  const bx = 64
  const by = 122
  const pt = (deg: number, len: number): [number, number] => [bx + Math.cos(rad(deg)) * len, by - Math.sin(rad(deg)) * len]
  const loftDraw = loft !== undefined ? Math.min(70, loft * 1.2) : undefined
  const aaDraw = aa !== undefined ? Math.max(-25, Math.min(25, aa * EXAG)) : undefined
  return (
    <Frame title="Side on · strike" note="Target to the right. Attack angle drawn 2×.">
      <svg viewBox="0 0 200 150" className="w-full h-[112px]">
        <line x1="6" y1={by + 6} x2="194" y2={by + 6} stroke={DIM} />
        {/* spin loft wedge */}
        {loftDraw !== undefined && aaDraw !== undefined && (
          <path d={`M${bx} ${by} L${pt(aaDraw, 70).join(' ')} A70 70 0 0 0 ${pt(loftDraw, 70).join(' ')} Z`} fill={GOLD} fillOpacity="0.14" />
        )}
        {aaDraw !== undefined && <Arrow x={bx} y={by} deg={90 - aaDraw} len={82} back={50} color={PATH} />}
        {loftDraw !== undefined && <line x1={bx} y1={by} x2={pt(loftDraw, 80)[0]} y2={pt(loftDraw, 80)[1]} stroke={FACE} strokeWidth="2.5" strokeLinecap="round" />}
        {launch !== undefined && <Arrow x={bx} y={by} deg={90 - Math.min(70, launch * 1.2)} len={110} color="#ffffff" dashed width={1.6} />}
        <circle cx={bx} cy={by} r="6" fill="#fff" />
      </svg>
      <Legend items={[
        ...(aa !== undefined ? [{ color: PATH, label: 'Attack', value: `${f1(aa)}°${star(d, 'attackAngle')} ${aa > 0.05 ? 'up' : aa < -0.05 ? 'down' : 'level'}` }] : []),
        ...(loft !== undefined ? [{ color: FACE, label: 'Loft', value: `${f1(loft)}°${star(d, 'dynamicLoft')}` }] : []),
        ...(spinLoft !== undefined ? [{ color: GOLD, label: 'Spin loft', value: `${f1(spinLoft)}°${star(d, 'spinLoft')}` }] : []),
        ...(launch !== undefined ? [{ color: '#ffffff', label: 'Launch', value: `${f1(launch)}°${star(d, 'launchAngle')}`, dashed: true }] : [])
      ]} />
    </Frame>
  )
}

// ── Strike location on the face ──────────────────────────────────────────────

export function StrikeFace({ d, wood }: { d: ClubData; wood: boolean }) {
  const { m, hand } = d
  const off = m.impactOffset
  const ht = m.impactHeight
  if (off === undefined && ht === undefined) return <Frame title="Strike"><Missing what="impact location" /></Frame>
  // Looking at the face from the ball: a right-hander's toe is on the left
  const toeSign = hand === 'R' ? -1 : 1
  const scale = 2.1 // px per mm
  const cx = 100
  const cy = 62
  const x = cx + toeSign * (off ?? 0) * scale
  const y = cy - (ht ?? 0) * scale
  const where = [
    ht !== undefined ? (ht > 3 ? 'high' : ht < -3 ? 'low' : '') : '',
    off !== undefined ? (off > 4 ? 'toe' : off < -4 ? 'heel' : '') : ''
  ].filter(Boolean).join(' ') || 'centre'
  return (
    <Frame title="Strike · on the face" note={`Face seen from the ball. ${hand === 'R' ? 'Toe on the left.' : 'Toe on the right.'}`}>
      <svg viewBox="0 0 200 124" className="w-full h-[112px]">
        {wood ? (
          <path d="M28 70 C28 30 70 18 120 22 C160 26 176 44 174 70 C172 96 150 106 100 106 C52 106 28 98 28 70 Z" fill="#1a2520" stroke={GOLD} strokeOpacity="0.6" />
        ) : (
          <path d="M30 96 L36 36 C38 26 50 22 64 22 L150 18 C166 18 174 28 172 44 L168 96 Z" fill="#1a2520" stroke={GOLD} strokeOpacity="0.6" />
        )}
        {!wood && [40, 52, 64, 76, 88].map((gy) => <line key={gy} x1="44" y1={gy} x2="160" y2={gy - 3} stroke={DIM} />)}
        <line x1={cx - 8} y1={cy} x2={cx + 8} y2={cy} stroke={GOLD} strokeOpacity="0.7" />
        <line x1={cx} y1={cy - 8} x2={cx} y2={cy + 8} stroke={GOLD} strokeOpacity="0.7" />
        <circle cx={x} cy={y} r="8.5" fill="#fff" fillOpacity="0.95" />
        <circle cx={x} cy={y} r="12" fill="none" stroke="#fff" strokeOpacity="0.35" />
        <text x={toeSign < 0 ? 18 : 182} y="116" fontSize="9" textAnchor={toeSign < 0 ? 'start' : 'end'} fill={GOLD_LT} fillOpacity="0.7">TOE</text>
        <text x={toeSign < 0 ? 182 : 18} y="116" fontSize="9" textAnchor={toeSign < 0 ? 'end' : 'start'} fill={GOLD_LT} fillOpacity="0.7">HEEL</text>
      </svg>
      <Legend items={[
        ...(off !== undefined ? [{ color: '#fff', label: 'Heel–toe', value: `${f1(off)} mm${star(d, 'impactOffset')} ${off > 0.5 ? 'toe' : off < -0.5 ? 'heel' : ''}` }] : []),
        ...(ht !== undefined ? [{ color: '#fff', label: 'Low–high', value: `${f1(ht)} mm${star(d, 'impactHeight')} ${ht > 0.5 ? 'high' : ht < -0.5 ? 'low' : ''}` }] : [])
      ]} />
      <p className="text-[11px] text-gold-200/80">Struck {where}</p>
    </Frame>
  )
}

// ── Spin axis ────────────────────────────────────────────────────────────────

export function SpinAxis({ d }: { d: ClubData }) {
  const { m } = d
  const axis = m.spinAxis
  const spin = m.spinRate
  if (axis === undefined && spin === undefined) return <Frame title="Spin"><Missing what="spin" /></Frame>
  const a = axis ?? 0
  const cx = 100
  const cy = 64
  const r = 40
  const side = m.sideSpin ?? (spin !== undefined ? spin * Math.sin(rad(a)) : undefined)
  const back = m.backSpin ?? (spin !== undefined ? spin * Math.cos(rad(a)) : undefined)
  return (
    <Frame title="Spin · ball from behind">
      <svg viewBox="0 0 200 128" className="w-full h-[112px]">
        <circle cx={cx} cy={cy} r={r} fill="#f3f3ee" fillOpacity="0.08" stroke="#fff" strokeOpacity="0.5" />
        {/* dimples hint */}
        {[[-14, -12], [10, -18], [18, 6], [-6, 14], [-22, 6], [4, -2]].map(([dx, dy], i) => <circle key={i} cx={cx + dx} cy={cy + dy} r="3" fill="#fff" fillOpacity="0.07" />)}
        <line x1={cx} y1={cy - r - 14} x2={cx} y2={cy + r + 14} stroke={DIM} strokeDasharray="2 3" />
        <g transform={`rotate(${Math.max(-45, Math.min(45, a * EXAG))} ${cx} ${cy})`}>
          <line x1={cx} y1={cy - r - 12} x2={cx} y2={cy + r + 12} stroke={GOLD} strokeWidth="3" strokeLinecap="round" />
          <circle cx={cx} cy={cy - r - 12} r="3" fill={GOLD} />
        </g>
        {Math.abs(a) > 0.5 && <Arrow x={cx + Math.sign(a) * (r + 18)} y={cy + 22} deg={Math.sign(a) * 90 - Math.sign(a) * 40} len={22} color={PATH} />}
      </svg>
      <Legend items={[
        ...(axis !== undefined ? [{ color: GOLD, label: 'Axis', value: `${f1(axis)}°${star(d, 'spinAxis')} ${axis > 0.5 ? 'right' : axis < -0.5 ? 'left' : 'straight'}` }] : []),
        ...(spin !== undefined ? [{ color: '#fff', label: 'Total', value: `${Math.round(spin).toLocaleString()} rpm${star(d, 'spinRate')}` }] : []),
        ...(back !== undefined ? [{ color: DIM, label: 'Back', value: `${Math.round(back).toLocaleString()} rpm` }] : []),
        ...(side !== undefined ? [{ color: DIM, label: 'Side', value: `${Math.round(Math.abs(side)).toLocaleString()} rpm ${side > 0 ? 'R' : side < 0 ? 'L' : ''}` }] : [])
      ]} />
    </Frame>
  )
}

// ── Speed and smash ──────────────────────────────────────────────────────────

export function SpeedSmash({ d }: { d: ClubData }) {
  const { m } = d
  const cs = m.clubSpeed
  const bs = m.ballSpeed
  const smash = m.smashFactor ?? (cs && bs ? bs / cs : undefined)
  if (cs === undefined && bs === undefined) return <Frame title="Speed"><Missing what="speed" /></Frame>
  // Smash dial: 1.00 … 1.55 over a half circle
  const lo = 1.0
  const hi = 1.55
  const k = smash !== undefined ? Math.max(0, Math.min(1, (smash - lo) / (hi - lo))) : 0
  const ang = Math.PI * (1 - k)
  const cx = 100
  const cy = 78
  const R = 56
  const nx = cx + Math.cos(ang) * (R - 8)
  const ny = cy - Math.sin(ang) * (R - 8)
  return (
    <Frame title="Speed · smash">
      <svg viewBox="0 0 200 96" className="w-full h-[112px]">
        <path d={`M${cx - R} ${cy} A${R} ${R} 0 0 1 ${cx + R} ${cy}`} fill="none" stroke={DIM} strokeWidth="8" strokeLinecap="round" />
        {smash !== undefined && (
          <path d={`M${cx - R} ${cy} A${R} ${R} 0 0 1 ${cx + Math.cos(ang) * R} ${cy - Math.sin(ang) * R}`} fill="none" stroke={GOLD} strokeWidth="8" strokeLinecap="round" />
        )}
        {[1.2, 1.3, 1.4, 1.5].map((v) => {
          const t = Math.PI * (1 - (v - lo) / (hi - lo))
          return <text key={v} x={cx + Math.cos(t) * (R + 14)} y={cy - Math.sin(t) * (R + 14) + 3} fontSize="8" textAnchor="middle" fill="#fff" fillOpacity="0.35">{v.toFixed(1)}</text>
        })}
        {smash !== undefined && <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="#fff" strokeWidth="2" strokeLinecap="round" />}
        <circle cx={cx} cy={cy} r="4" fill="#fff" />
        <text x={cx} y={cy - 18} fontSize="18" textAnchor="middle" fill={GOLD_LT} fontFamily="Georgia, serif" fontWeight="700">{smash !== undefined ? smash.toFixed(2) : '—'}</text>
      </svg>
      <Legend items={[
        ...(cs !== undefined ? [{ color: PATH, label: 'Club', value: `${f1(cs)} mph${star(d, 'clubSpeed')}` }] : []),
        ...(bs !== undefined ? [{ color: '#fff', label: 'Ball', value: `${f1(bs)} mph${star(d, 'ballSpeed')}` }] : [])
      ]} />
    </Frame>
  )
}
