import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Trash2, Info, KeyRound } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { emptyProfile, sameName, usePlayerStore, type PlayerProfile } from '../../store/playerStore'

/**
 * The player profile form, shown in place (Profile tab, first-launch setup,
 * "New player" on the Who's hitting screen). No popup.
 *
 *  - mode "full":  every section; Save/Discard bar appears once something changed
 *  - mode "setup": first launch / quick add: name, handed, email, handicap, GHIN
 *                  and Stay signed in only (the rest can be filled in later)
 *
 * Parents should pass key={profile id} so switching players resets the form.
 */
const MISSES = ['Slice', 'Hook', 'Push', 'Pull', 'Fat', 'Thin', 'Topped', 'Shank', 'Pop-up', 'Toe strike', 'Heel strike']

/** "12.4", "+1.2", "54", "0": WHS handicap index range is +10 to 54. */
const HANDICAP_RE = /^\+?\d{1,2}(\.\d)?$/

function Field({ label, hint, error, children, wide }: {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
  wide?: boolean
}) {
  return (
    <label className={cn('flex flex-col gap-1 min-w-0', wide && 'col-span-2')}>
      <span className="text-[11px] font-medium text-white/55">{label}</span>
      {children}
      {error ? <span className="text-[11px] text-red-400">{error}</span>
        : hint ? <span className="text-[11px] text-white/35">{hint}</span> : null}
    </label>
  )
}

const inputCls = 'h-9 px-3 rounded-md bg-surface-900 border border-white/10 text-sm text-white/90 placeholder:text-white/25 focus:outline-none focus:border-accent-500/70'
const areaCls = 'px-3 py-2 rounded-md bg-surface-900 border border-white/10 text-sm text-white/90 placeholder:text-white/25 focus:outline-none focus:border-accent-500/70 resize-y min-h-[64px]'

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-white/40">{title}</h3>
      {note}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">{children}</div>
    </section>
  )
}

/** On/off switch used for "Stay signed in". */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn('relative w-10 h-6 rounded-full transition-colors shrink-0', checked ? 'bg-accent-500' : 'bg-white/15')}
    >
      <span className={cn('absolute top-1 w-4 h-4 rounded-full bg-white transition-all', checked ? 'left-5' : 'left-1')} />
    </button>
  )
}

export function SignInSetting({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-white/[0.04] border border-white/5">
      <KeyRound size={16} className="text-white/40 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/85">Stay signed in on this PC</p>
        <p className="text-[11px] text-white/40">
          {value
            ? 'The app opens straight into this player’s session.'
            : 'The app asks “Who’s hitting today?” every time it opens. Good for shared bays.'}
        </p>
      </div>
      <Toggle checked={value} onChange={onChange} label="Stay signed in on this PC" />
    </div>
  )
}

export function ProfileForm({
  initial, recordingNames, mode = 'full', onSaved, onCancel, onDeleted, submitLabel, autoFocus = false
}: {
  /** Existing profile to edit, or a name to start a new one with (e.g. a player folder). */
  initial: PlayerProfile | { newName: string }
  /** Player folder names seen in the recordings (for the rename warning). */
  recordingNames: string[]
  mode?: 'full' | 'setup'
  onSaved?: (p: PlayerProfile) => void
  /** Shown as a Cancel button on new profiles. */
  onCancel?: () => void
  onDeleted?: () => void
  submitLabel?: string
  autoFocus?: boolean
}) {
  const players = usePlayerStore((s) => s.players)
  const upsert = usePlayerStore((s) => s.upsert)
  const remove = usePlayerStore((s) => s.remove)
  const isNew = 'newName' in initial
  const original = isNew ? null : initial
  const start = useMemo<PlayerProfile>(
    () => (isNew ? emptyProfile(initial.newName) : structuredClone(initial)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )
  const [p, setP] = useState<PlayerProfile>(start)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [touched, setTouched] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)
  const firstRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (autoFocus) firstRef.current?.focus() }, [autoFocus])

  const set = <K extends keyof PlayerProfile>(k: K, v: PlayerProfile[K]) => setP((x) => ({ ...x, [k]: v }))
  const setEq = (k: keyof PlayerProfile['equipment'], v: string) => setP((x) => ({ ...x, equipment: { ...x.equipment, [k]: v } }))
  const setNum = (k: keyof PlayerProfile['numbers'], v: string) => setP((x) => ({ ...x, numbers: { ...x.numbers, [k]: v } }))

  const [baseline, setBaseline] = useState(() => JSON.stringify(start))
  const dirty = isNew || JSON.stringify(p) !== baseline

  const errors = useMemo(() => {
    const e: Partial<Record<'name' | 'handicap' | 'ghin' | 'email', string>> = {}
    const name = p.name.trim()
    if (!name) e.name = 'Enter a name'
    else if (/[\\/:*?"<>|]/.test(name)) e.name = 'Leave out \\ / : * ? " < > | (it becomes a folder name)'
    else if (name.toLowerCase() === 'guest') e.name = '"Guest" is used for sessions with no player'
    else if (players.some((x) => x.id !== p.id && sameName(x.name, name))) e.name = 'There is already a player with this name'
    if (p.handicap.trim() && !HANDICAP_RE.test(p.handicap.trim())) e.handicap = 'Use a number like 12.4, or +1.2 for a plus handicap'
    else if (p.handicap.trim() && !p.handicap.startsWith('+') && parseFloat(p.handicap) > 54) e.handicap = 'Handicap index tops out at 54'
    if (p.ghin.trim() && !/^\d{5,10}$/.test(p.ghin.trim())) e.ghin = 'Numbers only'
    if (p.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) e.email = 'Check the email address'
    return e
  }, [p, players])
  const hasErrors = Object.keys(errors).length > 0
  // "Enter a name" waits until Save on a fresh form; everything else shows as you type
  const err = (k: keyof typeof errors) => (k === 'name' && !touched && !p.name.trim() ? undefined : errors[k])

  const renamed = !!original && !sameName(original.name, p.name) && recordingNames.some((n) => sameName(n, original.name))

  const save = async () => {
    setTouched(true)
    if (hasErrors) return
    setSaving(true)
    setSaveError(null)
    const out: PlayerProfile = {
      ...p,
      handicap: p.handicap.trim(),
      ghin: p.ghin.trim(),
      email: p.email.trim(),
      handicapUpdatedAt: p.handicap.trim() !== (original?.handicap ?? '').trim()
        ? new Date().toISOString()
        : p.handicapUpdatedAt
    }
    const ok = await upsert(out)
    setSaving(false)
    if (!ok) {
      setSaveError("Couldn't save to this PC. Your changes are still here. Try Save again.")
      return
    }
    setP(out)
    setBaseline(JSON.stringify(out))
    setSavedFlash(true)
    setTimeout(() => setSavedFlash(false), 1500)
    onSaved?.(out)
  }

  const discard = () => { setP(JSON.parse(baseline)); setTouched(false); setSaveError(null) }

  const doDelete = async () => {
    if (!original) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    await remove(original.id)
    onDeleted?.()
  }

  const handicapStamp = p.handicapUpdatedAt
    ? `Last changed ${new Date(p.handicapUpdatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
    : undefined
  const setup = mode === 'setup'

  return (
    <form
      data-no-global-hotkeys
      className="flex flex-col gap-6"
      onSubmit={(e) => { e.preventDefault(); void save() }}
    >
      <SignInSetting value={p.staySignedIn} onChange={(v) => set('staySignedIn', v)} />

      <Section title="Basics">
        <Field label="Name" error={err('name')} hint={renamed ? undefined : 'Used as this player’s folder name in the Swing Database'} wide>
          <input ref={firstRef} className={inputCls} value={p.name} onChange={(e) => set('name', e.target.value)} placeholder="John Smith" />
        </Field>
        {renamed && (
          <p className="col-span-2 -mt-1 flex gap-2 text-[11px] text-amber-400/90">
            <Info size={13} className="shrink-0 mt-px" />
            Recording folders keep the name "{original!.name}", so those swings won't show under the new name. Renaming folders comes with the Students tab.
          </p>
        )}
        <Field label="Handed">
          <select className={inputCls} value={p.handedness} onChange={(e) => set('handedness', e.target.value as PlayerProfile['handedness'])}>
            <option value="">—</option>
            <option value="Right">Right-handed</option>
            <option value="Left">Left-handed</option>
          </select>
        </Field>
        <Field label="Email" error={err('email')}>
          <input type="email" className={inputCls} value={p.email} onChange={(e) => set('email', e.target.value)} placeholder="name@email.com" />
        </Field>
        {!setup && (
          <>
            <Field label="Phone">
              <input type="tel" className={inputCls} value={p.phone} onChange={(e) => set('phone', e.target.value)} placeholder="(617) 555-0142" />
            </Field>
            <Field label="Client since" hint="Blank = date of their first recording">
              <input type="date" className={inputCls} value={p.clientSince} onChange={(e) => set('clientSince', e.target.value)} />
            </Field>
            <Field label="Home course" wide>
              <input className={inputCls} value={p.homeCourse} onChange={(e) => set('homeCourse', e.target.value)} placeholder="Granite Links" />
            </Field>
          </>
        )}
      </Section>

      <Section
        title="Handicap"
        note={
          <p className="flex gap-2 text-[11px] text-white/40 -mt-1">
            <Info size={13} className="shrink-0 mt-px" />
            GHIN doesn't have a public API, so type the index in for now. The GHIN number is saved for a sync later.
          </p>
        }
      >
        <Field label="Handicap index" error={err('handicap')} hint={handicapStamp ?? (setup ? 'Optional' : undefined)}>
          <input className={inputCls} value={p.handicap} onChange={(e) => set('handicap', e.target.value)} placeholder="12.4" inputMode="decimal" />
        </Field>
        <Field label="GHIN number" error={err('ghin')} hint={setup ? 'Optional' : undefined}>
          <input className={inputCls} value={p.ghin} onChange={(e) => set('ghin', e.target.value.replace(/\s/g, ''))} placeholder="1234567" inputMode="numeric" />
        </Field>
      </Section>

      {!setup && (
        <>
          <Section title="Swing">
            <Field label="Ball flight">
              <select className={inputCls} value={p.ballFlight} onChange={(e) => set('ballFlight', e.target.value as PlayerProfile['ballFlight'])}>
                <option value="">—</option>
                <option value="Draw">Draw</option>
                <option value="Straight">Straight</option>
                <option value="Fade">Fade</option>
              </select>
            </Field>
            <Field label="Usual miss">
              <input className={inputCls} list="sas-misses" value={p.usualMiss} onChange={(e) => set('usualMiss', e.target.value)} placeholder="Slice" />
              <datalist id="sas-misses">{MISSES.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
            <Field label="Working on" hint="Shows in the Home header" wide>
              <textarea className={areaCls} value={p.focus} onChange={(e) => set('focus', e.target.value)} placeholder="Shallowing the club in transition; keeping trail elbow in front" />
            </Field>
            <Field label="Goals" wide>
              <textarea className={areaCls} value={p.goals} onChange={(e) => set('goals', e.target.value)} placeholder="Break 80 by June; more consistent driver" />
            </Field>
            <Field label="Drills" hint="One per line" wide>
              <textarea className={areaCls} value={p.drills} onChange={(e) => set('drills', e.target.value)} placeholder={'Pump drill, 3 × 10\nFeet-together 9-to-3 swings'} />
            </Field>
          </Section>

          <Section title="Equipment">
            <Field label="Driver"><input className={inputCls} value={p.equipment.driver} onChange={(e) => setEq('driver', e.target.value)} placeholder="TaylorMade Qi10, 10.5°, stiff" /></Field>
            <Field label="Woods / hybrids"><input className={inputCls} value={p.equipment.woods} onChange={(e) => setEq('woods', e.target.value)} placeholder="3W 15°, 4H" /></Field>
            <Field label="Irons"><input className={inputCls} value={p.equipment.irons} onChange={(e) => setEq('irons', e.target.value)} placeholder="Mizuno JPX 925, 5–PW" /></Field>
            <Field label="Wedges"><input className={inputCls} value={p.equipment.wedges} onChange={(e) => setEq('wedges', e.target.value)} placeholder="50°, 54°, 58°" /></Field>
            <Field label="Putter"><input className={inputCls} value={p.equipment.putter} onChange={(e) => setEq('putter', e.target.value)} placeholder="Odyssey 2-Ball, 34 in" /></Field>
            <Field label="Ball"><input className={inputCls} value={p.equipment.ball} onChange={(e) => setEq('ball', e.target.value)} placeholder="Pro V1" /></Field>
          </Section>

          <Section title="Numbers" note={<p className="text-[11px] text-white/40 -mt-1">From the launch monitor, driver unless noted.</p>}>
            <Field label="Club speed (mph)"><input className={inputCls} value={p.numbers.clubSpeed} onChange={(e) => setNum('clubSpeed', e.target.value)} placeholder="98" inputMode="decimal" /></Field>
            <Field label="Ball speed (mph)"><input className={inputCls} value={p.numbers.ballSpeed} onChange={(e) => setNum('ballSpeed', e.target.value)} placeholder="142" inputMode="decimal" /></Field>
            <Field label="Driver carry (yd)"><input className={inputCls} value={p.numbers.driverCarry} onChange={(e) => setNum('driverCarry', e.target.value)} placeholder="225" inputMode="decimal" /></Field>
            <Field label="7-iron carry (yd)"><input className={inputCls} value={p.numbers.sevenIronCarry} onChange={(e) => setNum('sevenIronCarry', e.target.value)} placeholder="150" inputMode="decimal" /></Field>
          </Section>

          <Section title="Notes">
            <Field label="Coach notes" wide>
              <textarea className={cn(areaCls, 'min-h-[96px]')} value={p.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Anything else worth remembering" />
            </Field>
          </Section>
        </>
      )}

      {/* Save bar: sticks to the bottom of the scrolling page while there are unsaved changes */}
      <div className={cn(
        'flex items-center gap-2 py-3',
        !setup && 'sticky bottom-0 -mx-1 px-1 bg-surface-900/95 border-t border-white/5'
      )}>
        {original && !setup && (
          <button
            type="button"
            onClick={doDelete}
            onBlur={() => setConfirmDelete(false)}
            title="Removes the profile only. Recordings stay in the Swing Database."
            className={cn(
              'flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors',
              confirmDelete ? 'bg-red-600 text-white' : 'text-red-400/80 hover:text-red-300 hover:bg-red-500/10'
            )}
          >
            <Trash2 size={14} /> {confirmDelete ? 'Click again to delete' : 'Delete profile'}
          </button>
        )}
        <span className="flex-1 text-[11px] truncate px-2">
          {saveError
            ? <span className="text-red-400">{saveError}</span>
            : savedFlash ? <span className="text-accent-400">Saved</span>
            : dirty && !isNew ? <span className="text-amber-400/80">Unsaved changes</span> : null}
        </span>
        {isNew && onCancel && (
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg border border-white/15 text-sm text-white/75 hover:text-white hover:border-white/30 transition-colors">
            Cancel
          </button>
        )}
        {!isNew && dirty && (
          <button type="button" onClick={discard} className="px-4 py-2 rounded-lg border border-white/15 text-sm text-white/75 hover:text-white hover:border-white/30 transition-colors">
            Discard
          </button>
        )}
        <button
          type="submit"
          disabled={saving || (!isNew && !dirty)}
          className="px-5 py-2 rounded-lg bg-accent-500 text-black text-sm font-semibold hover:bg-accent-400 transition-colors disabled:opacity-40"
        >
          {saving ? 'Saving…' : submitLabel ?? (isNew ? 'Add player' : 'Save changes')}
        </button>
      </div>
    </form>
  )
}
