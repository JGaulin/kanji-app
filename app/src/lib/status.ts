import type { CSSProperties } from 'react'
import type { Card } from '../db/db'

export interface StatusInfo {
  kind: 'unknown' | 'known' | 'suspended'
  /** FSRS stability in days (0 when unknown / no FSRS state yet). */
  stabilityDays: number
}

interface FsrsLike {
  stability?: number
}

/**
 * Display status for coloring items (browse, detail cross-links):
 * - unknown: no card
 * - known: card exists — colored on a green gradient by stability
 *   (<= 7 days lightest green, >= 30 days darkest green, gradient between)
 * - suspended: dimmed (no gradient)
 */
export function statusInfo(card: Card | undefined | null): StatusInfo {
  if (!card) return { kind: 'unknown', stabilityDays: 0 }
  if (card.suspended) return { kind: 'suspended', stabilityDays: 0 }
  const fsrs = (card.fsrs ?? null) as FsrsLike | null
  return { kind: 'known', stabilityDays: fsrs?.stability ?? 0 }
}

export function statusClass(info: StatusInfo): string {
  return info.kind === 'unknown' ? '' : `status-${info.kind}`
}

export function leechClass(card: Card | undefined | null): string {
  return card?.leech ? 'status-leech' : ''
}

const LIGHT = [46, 157, 79, 0.22] // <= 7 days
const DARK = [15, 94, 55, 1] // >= 30 days

/** Inline background for the known-gradient; undefined for unknown/suspended. */
export function statusStyle(info: StatusInfo): CSSProperties | undefined {
  if (info.kind !== 'known') return undefined
  const t = Math.min(1, Math.max(0, (info.stabilityDays - 7) / (30 - 7)))
  const c = LIGHT.map((from, i) => from + (DARK[i] - from) * t)
  const [r, g, b, a] = c
  return {
    backgroundColor: `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(2)})`,
    color: t > 0.55 ? '#fff' : undefined,
  }
}
