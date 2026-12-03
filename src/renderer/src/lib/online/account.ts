import { emptyProfile, sameName, usePlayerStore, type PlayerProfile } from '../../store/playerStore'
import { TERMS_VERSION } from '../../../../shared/terms'

/**
 * One account for sendaswing.com + the app (v1.0.1, D25). Renderer side:
 * "Log in with sendaswing.com" opens main's small locked window
 * (main/ipc/online.ts); the account that comes back is tied to a local profile
 * (PlayerProfile.onlineAccountId). The site's username + email win, so the app
 * and the site always agree. Guests never link.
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

/** A profile name nobody on this PC has yet ("Sam", "Sam 2", …). */
function freeName(base: string, players: PlayerProfile[]): string {
  const clean = base.replace(/[\\/:*?"<>|]/g, '').trim() || 'Golfer'
  const root = clean.toLowerCase() === 'guest' ? `${clean} 1` : clean
  if (!players.some((p) => sameName(p.name, root))) return root
  for (let i = 2; i < 1000; i++) if (!players.some((p) => sameName(p.name, `${root} ${i}`))) return `${root} ${i}`
  return `${root} ${Date.now()}`
}

function withAccount(p: PlayerProfile, a: OnlineAccount): PlayerProfile {
  const agreed = !!a.termsVersion
  return {
    ...p,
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
    players.find((p) => (p.email ?? '').trim().toLowerCase() === email)

  if (target) {
    if (owner && owner.id !== target.id) return { error: `${owner.name} on this PC already uses that account. Log in as ${owner.name} instead.` }
    const out = withAccount(target, account)
    return (await upsert(out)) ? { profile: out } : { error: 'Couldn’t save the profile.' }
  }

  if (owner) {
    const out = withAccount(owner, account)
    return (await upsert(out)) ? { profile: out } : { error: 'Couldn’t save the profile.' }
  }
  const fresh = withAccount(emptyProfile(freeName(account.displayName || account.username, players)), account)
  return (await upsert(fresh)) ? { profile: fresh } : { error: 'Couldn’t save the new profile.' }
}

export async function unlinkProfile(profile: PlayerProfile): Promise<void> {
  if (profile.onlineAccountId) await api()?.unlink?.(profile.onlineAccountId).catch(() => null)
  await usePlayerStore.getState().upsert({ ...profile, onlineAccountId: '', updatedAt: new Date().toISOString() })
}
