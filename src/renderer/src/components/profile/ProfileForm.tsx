import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Trash2, Info, KeyRound, Check } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { emptyProfile, sameName, usePlayerStore, DEFAULT_BAG, USERNAME_RE, type PlayerProfile } from '../../store/playerStore'
import { BagSetup } from './BagEditor'
import { TERMS_TEXT, TERMS_TITLE } from '../../../../shared/terms'
import { useSwingDbStore } from '../../store/swingDbStore'

/**
 * The player profile form, shown in place (Profile tab, first-launch setup,
 * "New player" on the Who's hitting screen). No popup.
 *
 *  - mode "full":  basic info, handicap, coaching (working on + coach notes);
 *                  Save/Discard bar appears once something changed. Swing
 *                  tendencies, numbers and practice come from the player's
 *                  data instead (PlayerData: Scorecard + Swing Database).
 *                  Older typed fields (ball flight, usual miss, goals, drills,
 *                  equipment, numbers) stay in players.json, shown read-only.
 *  - mode "setup": first launch / quick add: name, handed, email, handicap, GHIN,
 *                  the bag (optional, skipped = DEFAULT_BAG) and Stay signed in
 *                  (the rest can be filled in later)
 *
 * New profiles need name and handed (email optional since Dec 2 2026, for the beta); everything
 * else is optional. Stay signed in sits below the fields.
 *
 * Parents should pass key={profile id} so switching players resets the form.
 *
 * Dec 3 2026 (Brendan): no more names. The USERNAME is the golfer's name in the
 * app (profile name, Swing Database folder, everything shown). There's no Name
 * field; saving sets name = username (and renames the folder when it changes).
 * Linked profiles show their sendaswing.com username + email read-only: the
 * site is where they're changed. New golfers sign up through the sendaswing.com
 * pop-up (lib/online/account.ts signUpOrLogIn), not this form.
 */
/** "12.4", "+1.2", "54", "0": WHS handicap index range is +10 to 54. */
const HANDICAP_RE = /^\+?\d{1,2}(\.\d)?$/

function Field({ label, hint, error, children, wide, required, group }: {
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
  wide?: boolean
  required?: boolean
  /** Holds buttons, not one input: a <div>, so a click on the label can't press the first button */
  group?: boolean
}) {
  const Tag = group ? 'div' : 'label'
  return (
    <Tag className={cn('flex flex-col gap-1 min-w-0', wide && 'col-span-2')}>
      <span className="text-[11px] font-medium text-white/55">{label}{required && <span className="text-gold-400"> *</span>}</span>
      {children}
      {error ? <span className="text-[11px] text-red-400">{error}</span>
        : hint ? <span className="text-[11px] text-white/35">{hint}</span> : null}
    </Tag>
  )
}

const inputCls = 'h-9 px-3 rounded-md bg-forest-950 border border-white/10 text-sm text-white/90 placeholder:text-white/25 focus:outline-none focus:border-gold-500/70'
const areaCls = 'px-3 py-2 rounded-md bg-forest-950 border border-white/10 text-sm text-white/90 placeholder:text-white/25 focus:outline-none focus:border-gold-500/70 resize-y min-h-[64px]'

function Section({ title, children, note }: { title: string; children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-500">{title}</h3>
      {note}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">{children}</div>
    </section>
  )
}

/** "I agree to the Terms & Conditions" checkbox. Not used since Dec 3 2026 (signing up on sendaswing.com agrees); kept for later. */
export function TermsAgree({ value, onChange, error }: { value: boolean; onChange: (v: boolean) => void; error?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col gap-1">
      <div className={cn(
        'flex items-center gap-3 p-3 rounded-lg border transition-colors',
        error ? 'border-red-400/60 bg-red-500/5' : 'border-white/5 bg-white/[0.04]'
      )}>
        <button
          type="button"
          role="checkbox"
          aria-checked={value}
          aria-label="I agree to the Terms & Conditions"
          onClick={() => onChange(!value)}
          className={cn(
            'w-5 h-5 rounded border flex items-center justify-center shrink-0',
            value ? 'bg-gold-500 border-gold-500' : 'border-white/30 hover:border-white/60'
          )}
        >
          {value && <Check size={14} className="text-forest-950" />}
        </button>
        <span className="flex-1 min-w-0 text-sm text-white/85">
          I agree to the{' '}
          <button type="button" onClick={() => setOpen((o) => !o)} className="text-gold-400 hover:underline">
            Terms &amp; Conditions
          </button>
          <span className="text-gold-400"> *</span>
        </span>
      </div>
      {open && (
        <div className="p-3 rounded-lg bg-black/30 border border-white/10 text-[11px] text-white/55 space-y-1.5 max-h-48 overflow-y-auto">
          <p className="text-xs font-medium text-white/75">{TERMS_TITLE}</p>
          {TERMS_TEXT.map((line, i) => <p key={i}>{line}</p>)}
        </div>
      )}
      {error && <span className="text-[11px] text-red-300">{error}</span>}
    </div>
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
      className={cn('relative w-10 h-6 rounded-full transition-colors shrink-0', checked ? 'bg-gold-500' : 'bg-white/15')}
    >
      <span className={cn('absolute top-1 w-4 h-4 rounded-full bg-white transition-all', checked ? 'left-5' : 'left-1')} />
    </button>
  )
}

/**
 * "Open the app as me on this PC" (Dec 4 2026): one golfer per PC
 * (playerStore.keepActive); off for everyone = the app opens as Guest.
 * Changes straight away (not part of the form's Save).
 */
export function SignInSetting({ name }: { name: string }) {
  const value = usePlayerStore((s) => sameName(s.keepActive, name))
  const setKeepActive = usePlayerStore((s) => s.setKeepActive)
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl bg-forest-950/60 border border-white/[0.07]">
      <KeyRound size={16} className="text-white/40 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-sm text-white/85">Open the app as this golfer on this PC</p>
        <p className="text-[11px] text-white/40">
          {value
            ? 'The app opens straight into this golfer’s session. Only one golfer per PC.'
            : 'The app opens as Guest; signed-in golfers are one click away on Home and Capture.'}
        </p>
      </div>
      <Toggle checked={value} onChange={(v) => setKeepActive(v ? name : null)} label="Open the app as this golfer on this PC" />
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

  const [baseline, setBaseline] = useState(() => JSON.stringify(start))
  const dirty = isNew || JSON.stringify(p) !== baseline

  const errors = useMemo(() => {
    const e: Partial<Record<'name' | 'username' | 'handicap' | 'ghin' | 'email' | 'handedness' | 'terms', string>> = {}
    if (p.handicap.trim() && !HANDICAP_RE.test(p.handicap.trim())) e.handicap = 'Use a number like 12.4, or +1.2 for a plus handicap'
    else if (p.handicap.trim() && !p.handicap.startsWith('+') && parseFloat(p.handicap) > 54) e.handicap = 'Handicap index tops out at 54'
    if (p.ghin.trim() && !/^\d{5,10}$/.test(p.ghin.trim())) e.ghin = 'Numbers only'
    // Username + email required on every save (Brendan, Dec 3 2026, v1.0.1): one account for the app +
    // sendaswing.com (email is the key), username is what leaderboards show
    const uname = (p.username ?? '').trim()
    if (!uname) e.username = 'Pick a username (shown on leaderboards)'
    else if (!USERNAME_RE.test(uname)) e.username = '3–20 letters, numbers, . or _ (no spaces)'
    else if (uname.toLowerCase() === 'guest') e.username = '"Guest" is used for sessions with no player'
    else if (players.some((x) => x.id !== p.id && ((x.username ?? '').trim().toLowerCase() === uname.toLowerCase() || sameName(x.name, uname)))) e.username = 'That username is taken on this PC'
    if (!p.email.trim()) e.email = 'Enter an email (it’s your login for the app and sendaswing.com)'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) e.email = 'Check the email address'
    // One profile per email (Dec 1 2026): a second profile would start the golfer's Scorecard over
    else if (p.email.trim()) {
      const twin = players.find((x) => x.id !== p.id && (x.email ?? '').trim().toLowerCase() === p.email.trim().toLowerCase())
      if (twin) e.email = `${twin.name} already uses this email. Use that profile so their Scorecard progress carries on`
    }
    // Required on new profiles (older profiles saved without them can still be edited)
    // Handedness is needed by every Scorecard reading (draw vs fade, open vs closed): required on every save
    if (!p.handedness) e.handedness = 'Pick right- or left-handed'
    // Terms: agreed by signing up on sendaswing.com (no checkbox in the app, Dec 3 2026)
    return e
  }, [p, players, isNew])
  const hasErrors = Object.keys(errors).length > 0
  // "Missing" errors (name, email, handed) wait until Save on a fresh form; everything else shows as you type
  const err = (k: keyof typeof errors) => {
    if (touched) return errors[k]
    if (k === 'email' && !p.email.trim() && isNew) return undefined
    if (k === 'username' && !(p.username ?? '').trim() && isNew) return undefined
    if (k === 'handedness' && isNew) return undefined
    if (k === 'terms' && isNew) return undefined
    return errors[k]
  }

  const linked = !!p.onlineAccountId
  const renamed = !!original && !sameName(original.name, (p.username ?? '').trim()) && recordingNames.some((n) => sameName(n, original.name))

  const save = async () => {
    setTouched(true)
    if (hasErrors) return
    setSaving(true)
    setSaveError(null)
    // The bag is edited (and saved) on its own card: keep the latest saved one
    // (a new profile has none saved yet: its draft bag, or the default bag if it was emptied)
    const latestBag = players.find((x) => x.id === p.id)?.bag ?? (p.bag.length ? p.bag : [...DEFAULT_BAG])
    const out: PlayerProfile = {
      ...p,
      // The username is the golfer's name (and folder) in the app
      name: (p.username ?? '').trim() || p.name.trim(),
      username: (p.username ?? '').trim(),
      bag: latestBag,
      handicap: p.handicap.trim(),
      ghin: p.ghin.trim(),
      email: p.email.trim(),
      handicapUpdatedAt: p.handicap.trim() !== (original?.handicap ?? '').trim()
        ? new Date().toISOString()
        : p.handicapUpdatedAt
    }
    // Renamed: their Swing Database folder is renamed first (D23), so their swings,
    // Scorecard and links follow. If that can't be done, nothing is saved.
    const renaming = !!original && original.name.trim() !== out.name.trim()
    if (renaming) {
      const err = await useSwingDbStore.getState().renameGolfer(original!.name, out.name.trim())
      if (err) {
        setSaving(false)
        setSaveError(err)
        return
      }
    }
    const ok = await upsert(out)
    setSaving(false)
    if (!ok) {
      // Put the folder back so it still matches the saved profile
      if (renaming) await useSwingDbStore.getState().renameGolfer(out.name.trim(), original!.name)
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
      <Section title="Basics">
        <Field label="Username" required error={err('username')} hint={err('username') ? undefined : linked ? 'From their sendaswing.com account. Shown on leaderboards and used as their folder name.' : 'Shown on leaderboards and used as their folder name'} wide>
          <input
            ref={firstRef}
            className={cn(inputCls, linked && 'opacity-70 cursor-not-allowed')}
            value={p.username ?? ''}
            readOnly={linked}
            onChange={(e) => set('username', e.target.value.replace(/\s+/g, ''))}
            placeholder="birdiemaker22"
            maxLength={20}
          />
        </Field>
        {renamed && (
          <p className="col-span-2 -mt-1 flex gap-2 text-[11px] text-amber-400/90">
            <Info size={13} className="shrink-0 mt-px" />
            Saving renames {original!.name}’s swing folder to “{(p.username ?? '').trim()}” too. Their swings and Scorecard stay with them.
          </p>
        )}
        <Field label="Handed" required group error={err('handedness')} hint={p.handedness ? undefined : 'The Scorecard needs this to read draws, fades and face angles'}>
          {/* Two buttons, nothing picked until you pick (Dec 1 2026: a dropdown was easy to miss) */}
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Handed">
            {([['Right', 'Right-handed'], ['Left', 'Left-handed']] as const).map(([v, label]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={p.handedness === v}
                onClick={() => set('handedness', v)}
                className={cn(
                  'h-9 rounded-lg border text-sm transition-colors',
                  p.handedness === v
                    ? 'bg-gold-500/20 border-gold-400 text-white font-semibold'
                    : err('handedness') ? 'border-red-400/60 text-white/60 hover:bg-white/5' : 'border-white/15 text-white/60 hover:bg-white/5 hover:text-white'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Email" required error={err('email')} hint={err('email') ? undefined : 'Your login for the app and sendaswing.com'}>
          <input type="email" className={cn(inputCls, linked && 'opacity-70 cursor-not-allowed')} value={p.email} readOnly={linked} onChange={(e) => set('email', e.target.value)} placeholder="name@email.com" />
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
          <Section title="Coaching">
            <Field label="Working on" hint="Shows in the Home header" wide>
              <textarea className={areaCls} value={p.focus} onChange={(e) => set('focus', e.target.value)} placeholder="Shallowing the club in transition; keeping trail elbow in front" />
            </Field>
            <Field label="Coach notes" wide>
              <textarea className={cn(areaCls, 'min-h-[80px]')} value={p.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Anything else worth remembering" />
            </Field>
          </Section>
        </>
      )}

      {setup && <BagSetup bag={p.bag} onChange={(b) => set('bag', b)} />}

      {original && <SignInSetting name={original.name} />}

      {/* Save bar: sticks to the bottom of the scrolling page while there are unsaved changes */}
      <div className={cn(
        'flex items-center gap-2 py-3',
        !setup && 'sticky bottom-0 -mx-4 px-4 -mb-4 bg-forest-850/95 border-t border-white/[0.07] rounded-b-2xl'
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
            : savedFlash ? <span className="text-gold-400">Saved</span>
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
