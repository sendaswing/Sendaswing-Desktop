import { emptyProfile, sameName, usePlayerStore, type PlayerProfile } from '../../store/playerStore'
import { useSwingDbStore } from '../../store/swingDbStore'
import { TERMS_VERSION } from '../../../../shared/terms'

/**
 * One account for sendaswing.com + the app (v1.0.1, D25). Renderer side:
 * "Log in with sendaswing.com" opens main's small locked window
 * (main/ipc/online.ts); the account that comes back is tied to a local profile
 * (PlayerProfile.onlineAccountId). The site's username + email win, so the app
 * and the site always agree. Guests never link.
 *
 * Dec 3 2026 (Brendan): no more names. A golfer IS their sendaswing.com
 * username: the profile's name, folder in the Swing Database and everything
 * shown in the app is the username. New golfers are only made through the
 * sign-up pop-up (signUpOrLogIn); an older profile is renamed to its username
 * (folder included) when it links. No internet → Guest.
 */

export interface OnlineAccount {
  accountId: string
  username: string
  email: string
  displayName: string
  termsVersion: string
  linkedAt: string
  site: string
}

type ConnectResult = { ok: true; account: OnlineAccount } | { ok: false; code: string; error: string }

const api = () => (window as any).electronAPI?.online

/** Open the locked log-in window. Resolves with the linked account, or an error message (null = closed by the golfer). */
export async function connectToSite(): Promise<{ account?: OnlineAccount; error?: string | null }> {
  const r = (await api()?.connect?.().catch(() => null)) as ConnectResult | null
  if (!r) return { error: 'The app couldn’t open the log-in window.' }
  if (r.ok) return { account: r.account }
  return { error: r.code === 'cancelled' ? null : r.error }
}

function withAccount(p: PlayerProfile, a: OnlineAccount): PlayerProfile {
  const agreed = !!a.termsVersion
  return {
    ...p,
    name: a.username,
    onlineAccountId: a.accountId,
    email: a.email,
    username: a.username,
    ...(agreed && !p.termsAcceptedAt ? { termsAcceptedAt: new Date().toISOString(), termsVersion: a.termsVersion || TERMS_VERSION } : {}),
    updatedAt: new Date().toISOString()
  }
}

/**
 * Tie an account to a profile on this PC.
 *  - `target` given (Profile tab → Online card): link that profile, unless another profile here
 *    already has this account or email.
 *  - no target (Who's hitting? → Log in with sendaswing.com): use the profile already linked to
 *    this account (or with its email); otherwise make a new one from the account.
 */
export async function linkProfile(account: OnlineAccount, target?: PlayerProfile): Promise<{ profile?: PlayerProfile; error?: string }> {
  const { players, upsert } = usePlayerStore.getState()
  const email = account.email.trim().toLowerCase()
  const owner = players.find((p) => p.onlineAccountId === account.accountId) ??
    players.find((p) => (p.email ?? '').trim().toLowerCase() === email) ??
    // An older, unlinked profile already called by this username is the same golfer
    players.find((p) => !p.onlineAccountId && sameName(p.name, account.username))

  const save = async (base: PlayerProfile): Promise<{ profile?: PlayerProfile; error?: string }> => {
    const out = withAccount(base, account)
    // Someone else on this PC already uses this name (folder): don't mix their swings
    const clash = players.find((x) => x.id !== base.id && sameName(x.name, out.name))
    if (clash) return { error: `Another profile on this PC is already called ${clash.name}. Log in as that golfer, or rename it first.` }
    // Old name → username: rename their Swing Database folder first (swings, Scorecard follow)
    const renaming = players.some((x) => x.id === base.id) && base.name.trim() !== out.name.trim()
    if (renaming) {
      const err = await useSwingDbStore.getState().renameGolfer(base.name, out.name)
      if (err) return { error: `Couldn’t rename ${base.name}’s swing folder to ${out.name}: ${err}` }
    }
    if (await upsert(out)) return { profile: out }
    if (renaming) await useSwingDbStore.getState().renameGolfer(out.name, base.name)
    return { error: 'Couldn’t save the profile.' }
  }

  if (target) {
    if (owner && owner.id !== target.id) return { error: `${owner.name} on this PC already uses that account. Log in as ${owner.name} instead.` }
    return save(target)
  }
  if (owner) return save(owner)
  return save(emptyProfile(account.username))
}

/**
 * New golfer or log in (Who's hitting?, first launch, Profile tab): open the sendaswing.com
 * pop-up (Create your account first, Log in below), then find or make their profile on this PC.
 * `offline` = the site couldn't be reached: the caller offers Guest.
 */
export async function signUpOrLogIn(): Promise<{ profile?: PlayerProfile; error?: string | null; offline?: boolean }> {
  const r = (await api()?.connect?.().catch(() => null)) as ConnectResult | null
  if (!r) return { error: 'The app couldn’t open the sign-up window.' }
  if (!r.ok) {
    if (r.code === 'cancelled') return { error: null }
    return { error: r.error, offline: r.code === 'offline' }
  }
  return linkProfile(r.account)
}

/** What to tell a golfer when sendaswing.com can't be reached. */
export const OFFLINE_NOTE = 'Can’t reach sendaswing.com right now, so new golfers hit as Guest. Sign up once you’re online; Move (on Home) puts today’s Guest swings in your account.'

export async function unlinkProfile(profile: PlayerProfile): Promise<void> {
  if (profile.onlineAccountId) await api()?.unlink?.(profile.onlineAccountId).catch(() => null)
  await usePlayerStore.getState().upsert({ ...profile, onlineAccountId: '', updatedAt: new Date().toISOString() })
}
