import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, Dices, Loader2 } from 'lucide-react'
import { designCode } from '../../../../shared/course/codes'
import { emptyLook, parseCourseCode } from '../../../../shared/course/courseCode'
import { nameOf } from '../../../../shared/course/courseName'
import { isDefaultTuning, withTuning } from '../../../../shared/course/tuning'
import { Surface } from '../../../../shared/course/types'
import { loadCourse, loadHole } from '../../lib/sim/courseClient'
import type { CourseInfo, HoleView } from '../../lib/sim/courseTypes'
import { BAND_NAME, makeD20Shot, rollD20, type D20Shot } from '../../lib/sim/d20Shot'
import { groundFromBag } from '../../lib/sim/groundSettings'
import { LIE_NAME, playShot, surfaceAt, type CourseShot, type P2 } from '../../lib/sim/playShot'
import { tourRow } from '../../lib/scorecard/physics/tourTable'
import { randomSeed, startCode } from './SimView'
import type { SimScene } from './SimScene'
import type { SimCamera } from './simCameras'

/**
 * d20 Quickplay (Dec 11 2026, Brendan): play the course on screen (the code the design menu or
 * Test → Course left in localStorage) with every full shot ROLLED instead of swung. Built to
 * playtest ball flight and collision: pick a club, click the ground to aim, roll (or force a roll),
 * watch the ball fly, hit trees, bounce and roll, then play the next shot from where it stopped.
 *
 * Roll → launch numbers: lib/sim/d20Shot.ts. Shot on the hole: lib/sim/playShot.ts.
 * First pass: no wind, the lie doesn't change the shot yet, and putting is a placeholder roll
 * (the Birdies d20 putting comes later).
 */

const BAG = ['DR', '3W', '5W', '4H', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW']
const carryOf = (club: string): number => tourRow(club)?.carry ?? 100
const dist = (a: P2, b: P2): number => Math.hypot(b.x - a.x, b.y - a.y)

function pointAlong(path: readonly P2[], s: number): P2 {
  let left = Math.max(0, s)
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1]
    const l = dist(a, b)
    if (left <= l || i === path.length - 2) {
      const k = l > 0 ? Math.min(1, left / l) : 0
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
    }
    left -= l
  }
  return path[path.length - 1]
}

/** The club whose tour carry first reaches this distance (the driver past that). */
function clubFor(yards: number): string {
  for (let i = BAG.length - 1; i >= 0; i--) if (carryOf(BAG[i]) >= yards - 3) return BAG[i]
  return 'DR'
}

/** Where to aim by default: along the hole's line from the tee, at the pin from anywhere else. */
function defaultAim(h: HoleView, ball: P2, club: string, onTee: boolean): P2 {
  const reach = carryOf(club)
  const toPin = dist(ball, h.pin)
  if (!onTee || toPin <= reach) {
    const k = Math.min(1, reach / Math.max(1, toPin))
    return { x: ball.x + (h.pin.x - ball.x) * k, y: ball.y + (h.pin.y - ball.y) * k }
  }
  return pointAlong(h.path, Math.min(reach, h.yards))
}

/** Placeholder putting: the roll a putt of this length needs to drop, and what a miss leaves. */
const puttNeeds = (feet: number): number => Math.max(2, Math.min(20, Math.round(2 + feet / 2)))

interface Played { from?: P2; aim?: P2; roll: number; d20: D20Shot | null; shot: CourseShot | null; putt?: { feet: number; holed: boolean; left: number } }

export function QuickplayView({ onBack }: { onBack: () => void }) {
  const [code] = useState(startCode)
  const full = useMemo(() => {
    try {
      return parseCourseCode(code)
    } catch {
      return null
    }
  }, [code])
  const genCode = full ? designCode(full.design) : code
  const tuning = useMemo(() => withTuning(full?.tuning), [full])
  const tuningArg = isDefaultTuning(tuning) ? null : tuning
  const look = full?.look ?? emptyLook()
  const ground = useMemo(() => groundFromBag(look.ground), [look.ground])

  const [course, setCourse] = useState<CourseInfo | null>(null)
  const [index, setIndex] = useState(0)
  const [hole, setHole] = useState<HoleView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ball, setBall] = useState<P2 | null>(null)
  const [aim, setAim] = useState<P2 | null>(null)
  const [club, setClub] = useState('DR')
  const [strokes, setStrokes] = useState(0)
  const [scores, setScores] = useState<number[]>([])
  const [forced, setForced] = useState<number | null>(null)
  const [last, setLast] = useState<Played | null>(null)
  const [flying, setFlying] = useState(false)
  const [holed, setHoled] = useState(false)
  const [camera, setCamera] = useState<SimCamera>('player')
  const [ready, setReady] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<SimScene | null>(null)

  // Course, then the hole on screen.
  useEffect(() => {
    loadCourse(genCode, tuningArg).then(setCourse).catch((e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genCode])
  useEffect(() => {
    if (!course) return
    setHole(null)
    const el = host.current
    const aspect = el && el.clientHeight > 50 ? Math.round((el.clientWidth / el.clientHeight) * 20) / 20 : 16 / 9
    let here = true
    void (async () => {
      try {
        const h = await loadHole(course.code, index, aspect, tuningArg)
        if (!here) return
        setHole(h)
        // The holes still to play, made in the background (the worker keeps them), so the next one is ready.
        for (let i = index + 1; here && i < course.pars.length; i++) await loadHole(course.code, i, aspect, tuningArg, true)
      } catch (e) {
        if (here) setError((e as Error).message)
      }
    })()
    return () => {
      here = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course, index])

  // The 3D scene (three.js loads only here).
  useEffect(() => {
    let alive = true
    void import('./SimScene').then(({ SimScene: Scene }) => {
      if (!alive || !host.current) return
      scene.current = new Scene(host.current)
      scene.current.setGround(ground)
      setReady(true)
    })
    return () => {
      alive = false
      scene.current?.dispose()
      scene.current = null
      setReady(false)
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A new hole: ball on the tee.
  useEffect(() => {
    if (!ready || !hole) return
    scene.current?.setHole(hole, true, look)
    const c = clubFor(hole.par === 3 ? hole.yards : Math.min(hole.yards, 280))
    setBall(hole.tee)
    setClub(c)
    setAim(defaultAim(hole, hole.tee, c, true))
    setStrokes(0)
    setLast(null)
    setHoled(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hole])

  useEffect(() => {
    if (!ready) return
    scene.current?.setPlay(ball, holed || flying ? null : aim)
  }, [ready, ball, aim, holed, flying])
  useEffect(() => {
    if (ready && hole && ball) scene.current?.setCamera(camera)
    // Re-frame when the ball moves (the Player camera sits behind it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, camera, hole, ball && Math.round(ball.x), ball && Math.round(ball.y)])
  useEffect(() => {
    if (!ready) return
    if (scene.current) scene.current.onPick = (p) => !flying && !holed && setAim(p)
  }, [ready, flying, holed])

  const lie = hole && ball ? surfaceAt(hole, ball.x, ball.y) : Surface.Tee
  const onGreen = lie === Surface.Green
  const toPin = hole && ball ? dist(ball, hole.pin) : 0
  const toAim = ball && aim ? dist(ball, aim) : 0

  const pickClub = (c: string): void => {
    setClub(c)
    if (hole && ball) setAim(defaultAim(hole, ball, c, strokes === 0))
  }

  const settle = useCallback(
    (p: Played, nextBall: P2, penalty: boolean, _from: P2) => {
      if (!hole) return
      setLast(p)
      setStrokes((s) => s + 1 + (penalty ? 1 : 0))
      setBall(nextBall)
      const sOn = surfaceAt(hole, nextBall.x, nextBall.y)
      if (sOn !== Surface.Green) {
        const c = clubFor(dist(nextBall, hole.pin))
        setClub(c)
        setAim(defaultAim(hole, nextBall, c, false))
      } else setAim(hole.pin)
      setFlying(false)
    },
    [hole],
  )

  const swing = (): void => {
    const view = scene.current
    if (!view || !hole || !ball || !aim || flying || holed) return
    const roll = forced ?? rollD20()
    const target = Math.max(5, toAim)
    const d20 = makeD20Shot({ club, target, roll, seed: randomSeed() })
    if (!d20) return
    const shot = playShot(hole, view.groundHole, ball, aim, d20, randomSeed())
    const from = ball
    setFlying(true)
    const aimed = aim
    setLast({ roll, d20, shot: null, from, aim: aimed })
    view.showShot({ path: shot.path, roll: shot.roll, flightSeconds: d20.flight.time }, () => {
      const penalty = shot.penalty !== null
      const next = shot.penalty === 'out' ? from : shot.penalty === 'water' ? shot.lastDry : shot.rest
      if (dist(shot.rest, hole.pin) < 0.12 && !penalty) {
        setLast({ roll, d20, shot, from, aim: aimed })
        setStrokes((s) => s + 1)
        setBall(hole.pin)
        setHoled(true)
        setFlying(false)
        return
      }
      settle({ roll, d20, shot, from, aim: aimed }, next, penalty, from)
    })
  }

  const putt = (): void => {
    if (!hole || !ball || holed) return
    const roll = forced ?? rollD20()
    const feet = toPin * 3
    const holedIt = roll === 20 || (roll !== 1 && roll >= puttNeeds(feet))
    const leftFeet = holedIt ? 0 : roll === 1 ? Math.max(2, feet * 0.6) : Math.max(1, (feet * (21 - roll)) / 40)
    const k = holedIt ? 1 : Math.max(0, 1 - leftFeet / Math.max(0.1, feet))
    // A miss finishes past or short of the hole along the line.
    const past = roll % 2 === 0 && !holedIt
    const along = past ? 1 + leftFeet / Math.max(0.1, feet) : k
    const next = { x: ball.x + (hole.pin.x - ball.x) * along, y: ball.y + (hole.pin.y - ball.y) * along }
    const p: Played = { roll, d20: null, shot: null, putt: { feet, holed: holedIt, left: leftFeet } }
    if (holedIt) {
      setLast(p)
      setStrokes((s) => s + 1)
      setBall(hole.pin)
      setHoled(true)
      return
    }
    settle(p, next, false, ball)
  }

  const nextHole = (): void => {
    setScores((s) => [...s.slice(0, index), strokes])
    if (course && index < course.pars.length - 1) setIndex(index + 1)
  }

  const total = scores.reduce((a, b) => a + b, 0)
  const parSoFar = course ? course.pars.slice(0, scores.length).reduce((a, b) => a + b, 0) : 0
  const vsPar = total - parSoFar
  const roundOver = course && holed && index === course.pars.length - 1

  return (
    <div className="h-full w-full flex bg-forest-950 text-white/85">
      <div ref={host} className="relative flex-1 min-w-0">
        {(!hole || !ready) && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-white/50 gap-2"><Loader2 className="animate-spin" size={18} /> Building the hole…</div>
        )}
        {error && <div className="absolute inset-0 flex items-center justify-center text-red-300 text-sm">{error}</div>}
        <div className="absolute top-3 left-3 flex gap-1.5">
          <button onClick={onBack} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-black/45 text-xs hover:bg-black/60"><ArrowLeft size={13} /> Game modes</button>
          {(['player', 'landing', 'green', 'overhead', 'free'] as SimCamera[]).map((c) => (
            <button key={c} onClick={() => setCamera(c)} className={`px-2.5 py-1.5 rounded-lg text-xs capitalize ${camera === c ? 'bg-gold-500/80 text-forest-950' : 'bg-black/45 hover:bg-black/60'}`}>{c}</button>
          ))}
        </div>
        {hole && !flying && !holed && <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-lg bg-black/45 text-xs text-white/70">Click the ground to aim · drag to look around · arrow keys to move</div>}
      </div>

      <aside className="w-[340px] shrink-0 border-l border-gold-500/15 overflow-auto p-4 flex flex-col gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-[0.18em] text-gold-500/80">d20 Quickplay</div>
          <div className="text-lg font-semibold text-gold-100 leading-tight">{full ? nameOf(full) : 'Course'}</div>
          {hole && <div className="text-sm text-white/60">Hole {hole.number} · Par {hole.par} · {hole.yards} yd</div>}
        </div>

        {hole && ball && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Strokes" value={String(strokes)} />
            <Stat label="To pin" value={onGreen ? `${Math.round(toPin * 3)} ft` : `${Math.round(toPin)} yd`} />
            <Stat label="Lie" value={holed ? 'Holed' : LIE_NAME[lie] ?? '?'} />
          </div>
        )}

        {hole && !holed && !onGreen && (
          <div className="flex flex-col gap-2">
            <div className="text-xs text-white/50">Club · aim {Math.round(toAim)} yd{toAim > carryOf(club) * 1.03 ? ' (past this club: it will come up short)' : ''}</div>
            <div className="grid grid-cols-5 gap-1">
              {BAG.map((c) => (
                <button key={c} onClick={() => pickClub(c)} disabled={flying} className={`py-1.5 rounded text-xs font-medium ${club === c ? 'bg-gold-500 text-forest-950' : 'bg-forest-800 hover:bg-forest-700'}`}>{c}</button>
              ))}
            </div>
          </div>
        )}

        {hole && !holed && (
          <div className="flex flex-col gap-2">
            <button
              onClick={onGreen ? putt : swing}
              disabled={flying}
              className="flex items-center justify-center gap-2 py-3 rounded-xl bg-gold-500 text-forest-950 font-semibold text-base hover:bg-gold-400 disabled:opacity-50"
            >
              <Dices size={20} /> {onGreen ? 'Roll the putt' : 'Roll the shot'}{forced ? ` (${forced})` : ''}
            </button>
            {onGreen && <div className="text-xs text-white/50">Putting is a stand-in for now: this putt drops on a {puttNeeds(toPin * 3)} or better.</div>}
            <details className="text-xs text-white/55">
              <summary className="cursor-pointer select-none">Force a roll (testing)</summary>
              <div className="grid grid-cols-10 gap-1 mt-2">
                {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                  <button key={n} onClick={() => setForced(forced === n ? null : n)} className={`py-1 rounded ${forced === n ? 'bg-gold-500 text-forest-950' : 'bg-forest-800 hover:bg-forest-700'}`}>{n}</button>
                ))}
              </div>
              <div className="mt-1 text-white/40">{forced ? `Every roll is a ${forced} until you click it again.` : 'Pick a number to roll it every time.'}</div>
            </details>
          </div>
        )}

        {last && <ShotCard p={last} />}

        {holed && (
          <div className="rounded-xl bg-forest-800 border border-gold-500/30 p-3 flex flex-col gap-2">
            <div className="text-gold-100 font-semibold">In the hole in {strokes} ({scoreWord(strokes - (hole?.par ?? 4))})</div>
            {!roundOver ? (
              <button onClick={nextHole} className="flex items-center justify-center gap-1 py-2 rounded-lg bg-gold-500/25 hover:bg-gold-500/35 text-gold-100 text-sm">Next hole <ChevronRight size={14} /></button>
            ) : (
              <div className="text-sm text-white/70">Round over: {total + strokes} ({fmtPar(vsPar + strokes - (hole?.par ?? 0))})</div>
            )}
          </div>
        )}

        {course && (
          <div className="text-xs text-white/50 flex flex-wrap gap-1">
            {course.pars.map((par, i) => (
              <span key={i} className={`w-7 text-center rounded py-0.5 ${i === index ? 'bg-gold-500/25 text-gold-100' : 'bg-forest-800'}`} title={`Hole ${i + 1}, par ${par}`}>{scores[i] ?? (i === index && holed ? strokes : '·')}</span>
            ))}
            {scores.length > 0 && <span className="ml-1 py-0.5">{total} ({fmtPar(vsPar)})</span>}
          </div>
        )}
      </aside>
    </div>
  )
}

const fmtPar = (n: number): string => (n === 0 ? 'E' : n > 0 ? `+${n}` : String(n))
function scoreWord(d: number): string {
  return ({ [-3]: 'albatross', [-2]: 'eagle', [-1]: 'birdie', 0: 'par', 1: 'bogey', 2: 'double bogey' } as Record<number, string>)[d] ?? fmtPar(d)
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-forest-800 py-1.5">
      <div className="text-[10px] uppercase tracking-wider text-white/40">{label}</div>
      <div className="text-sm font-semibold text-gold-100">{value}</div>
    </div>
  )
}

const EVENT_WORDS: Record<string, string> = {
  canopy: 'Hit the branches and dropped', trunk: 'Hit a trunk and bounced back', rock: 'Kicked off the rocks',
  water: 'In the water: one-stroke penalty, dropped where it went in', bunker: 'In a bunker', out: 'Out of bounds: one-stroke penalty, play again'
}

function ShotCard({ p }: { p: Played }) {
  const d = p.d20
  const nat = p.roll === 20 ? 'text-gold-300' : p.roll === 1 ? 'text-red-300' : 'text-gold-100'
  return (
    <div className="rounded-xl bg-forest-800 border border-gold-500/20 p-3 flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <div className={`w-12 h-12 rounded-xl bg-forest-950 border border-gold-500/30 flex items-center justify-center text-2xl font-bold ${nat}`}>{p.roll}</div>
        <div>
          <div className="text-sm font-semibold text-gold-100">
            {p.putt ? (p.putt.holed ? 'Putt holed' : 'Putt missed') : d ? (d.disaster ? `Disaster: ${d.disaster}` : BAND_NAME[d.band]) : ''}
          </div>
          <div className="text-xs text-white/50">
            {p.putt ? `${Math.round(p.putt.feet)} ft putt${p.putt.holed ? '' : `, ${Math.round(p.putt.left)} ft left`}` : d ? `${d.club}${d.tooFar ? ' · full swing, short of the aim' : ''}` : ''}
          </div>
        </div>
      </div>
      {d && (
        <div className="grid grid-cols-3 gap-1 text-center text-xs">
          <Num label="Ball speed" value={`${d.launch.ballSpeed.toFixed(1)} mph`} />
          <Num label="Launch" value={`${d.launch.launch.toFixed(1)}°`} />
          <Num label="Spin" value={`${Math.round(d.launch.spin)} rpm`} />
          <Num label="Spin axis" value={sided(d.launch.spinAxis ?? 0, '°')} />
          <Num label="Start" value={sided(d.launch.direction ?? 0, '°')} />
          <Num label="Apex" value={`${Math.round(d.flight.apex * 3)} ft`} />
          {p.shot && (
            <>
              <Num label="Carry" value={`${Math.round(p.shot.carry)} yd`} />
              <Num label="Total" value={`${Math.round(p.shot.total)} yd`} />
              <Num label="Offline" value={p.from && p.aim ? sided(offline(p.from, p.aim, p.shot.rest), ' yd') : '–'} />
            </>
          )}
        </div>
      )}
      {p.shot && p.shot.events.length > 0 && (
        <ul className="text-xs text-amber-200/90 space-y-0.5">
          {p.shot.events.map((e, i) => <li key={i}>• {EVENT_WORDS[e] ?? e}</li>)}
        </ul>
      )}
      {p.shot && <div className="text-xs text-white/50">Finished in the {LIE_NAME[p.shot.lie]?.toLowerCase()}.</div>}
    </div>
  )
}

const sided = (v: number, unit: string): string => (Math.abs(v) < 0.05 ? `0${unit}` : `${Math.abs(v).toFixed(unit === ' yd' ? 0 : 1)}${unit} ${v > 0 ? 'R' : 'L'}`)
function offline(from: P2, aim: P2, rest: P2): number {
  const l = dist(from, aim) || 1
  return ((rest.x - from.x) * -(aim.y - from.y) + (rest.y - from.y) * (aim.x - from.x)) / l
}

function Num({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded bg-forest-950/70 py-1">
      <div className="text-[9px] uppercase tracking-wider text-white/40">{label}</div>
      <div className="text-white/85">{value}</div>
    </div>
  )
}
