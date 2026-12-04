/**
 * Online profiles + leaderboards — v1.0.1 PLACEHOLDER (Dec 3 2026).
 *
 * Plan (docs/ONLINE-PROFILES.md, decision D25 in AI-NOTES): a "Sendaswing Connect"
 * WordPress plugin on sendaswing.com (own tables + /wp-json/sas/v1) keeps a light record per golfer — public name, handed,
 * all-time rating, records and sim rounds — so golfers on different PCs (home
 * sims, Granite Links bays) can compare. Videos and raw shots never go up
 * through this. Everything is OFF until a golfer links their account.
 *
 * Nothing here talks to the network yet. These types fix the shape so the app,
 * the simulator (shared/simBridge.ts) and the server can be built separately.
 */

import type { SimRound } from './simBridge'

export const ONLINE_API_VERSION = 1

/** Where this PC's scores come from — lets leaderboards show "verified at a bay". */
export type DeviceKind = 'bay' | 'home' | 'unknown'

/**
 * One account everywhere (Brendan, Dec 3): sign up once, on the site or in the
 * app; email is the key. What the app sends to create the site account.
 */
export interface RegisterRequest {
  email: string
  username: string
  name: string
  handed: 'Right' | 'Left' | ''
  termsAcceptedAt: string
  termsVersion: string
  deviceId: string
}

export type RegisterResult =
  | { status: 'created'; accountId: string; confirmed: false }   // set-password email sent
  | { status: 'exists' }                                          // email has an account: log in to link instead
  | { status: 'username-taken' }                                  // pick another username
  | { status: 'error'; message: string }

/** A golfer's link between a local profile and their sendaswing.com account. */
export interface OnlineLink {
  /** Local profile id (players.json). */
  localId: string
  /** Account id on the server (from the sendaswing.com login). */
  accountId: string
  /** Username — what leaderboards show (required, unique across the site + app). */
  username: string
  /** When the golfer agreed to the Terms (which state 18+ use) + which version. The server refuses a link without it. */
  termsAcceptedAt: string
  termsVersion: string
  /** Show on public leaderboards at all. Off until the golfer turns it on. */
  public: boolean
  linkedAt: string
}

/** Personal bests, overall and per club (Profile + scoring roadmap item). */
export interface OnlineRecords {
  fastestBallSpeed: { mph: number; club: string | null; date: string } | null
  longestCarry: { yards: number; club: string | null; date: string } | null
  highestGrade: { grade: number; club: string | null; date: string } | null
  hundreds: number
  perClub: Record<string, { fastestBallSpeed?: number; longestCarry?: number; highestGrade?: number; hundreds?: number }>
}

/** What one PC pushes for one golfer (only what changed since the last push). */
export interface ProfilePush {
  apiVersion: number
  accountId: string
  deviceId: string
  deviceKind: DeviceKind
  appVersion: string
  /** Scoring model the rating was made with, so old and new ratings aren't mixed blindly. */
  scoringModel: string
  handed: 'Right' | 'Left' | ''
  rating: { overall: number | null; provisional: boolean; clubs: Record<string, number> } | null
  records: OnlineRecords | null
  rounds: SimRound[]
  pushedAt: string
}

export type LeaderboardKind = 'rating' | 'ball-speed' | 'carry' | 'hundreds' | 'sim-course'

export interface LeaderboardEntry {
  rank: number
  username: string
  value: number
  /** Club key for per-club boards, course seed for sim boards. */
  scope: string | null
  deviceKind: DeviceKind
  at: string
}

/** Planned endpoints (server side not built). Kept here so both ends agree. */
export const ONLINE_ENDPOINTS = {
  /** App sign-up → creates the sendaswing.com account (same email, name, terms); WordPress emails a set-password link. */
  register: 'POST /wp-json/sas/v1/register',
  link: 'POST /wp-json/sas/v1/link',
  push: 'POST /wp-json/sas/v1/profile',
  me: 'GET /wp-json/sas/v1/me',
  leaderboard: 'GET /wp-json/sas/v1/leaderboard/:kind'
} as const

/** One address for the API, so it can move (other host, Cloudflare, home server) without an app change. */
export const ONLINE_API_BASE = 'https://api.sendaswing.com'

/** Until the server exists the app always reports this. */
export const ONLINE_ENABLED = false
