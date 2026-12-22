import Dexie, { type EntityTable } from 'dexie'

// User-state database (progress, edits, settings). Content (kanji/words) ships as static JSON.

export type ItemType = 'kanji' | 'word'

export interface Card {
  id: string // "kanji:日" | "word:1234"
  itemType: ItemType
  itemId: string
  due: number
  fsrs: unknown // ts-fsrs card state (filled in Phase 4)
  suspended: boolean
  leech: boolean
  learnedAt: number
}

export interface ReviewLog {
  id?: number
  cardId: string
  rating: 'again' | 'good'
  wrongPicks: string[]
  timestamp: number
}

export interface Confusion {
  id: string // `${targetId}|${pickedId}`
  targetId: string
  pickedId: string
  count: number
  lastAt: number
  /** Consecutive first-try-correct answers on target since last confusion with pickedId. */
  streak?: number
}

/**
 * How many times an option was displayed for a target (directed: targetId
 * shown, optionId offered as a distractor). Used for the "Mixed up 2/5 times"
 * ratio; only counts answers recorded since this table was added.
 */
export interface OptionShow {
  id: string // `${targetId}|${optionId}`
  targetId: string
  optionId: string
  shown: number
  lastAt: number
}

export interface DefinitionEdit {
  itemKey: string // "word:1234" | "kanji:日"
  meanings: string[]
  updatedAt: number
}

export interface Setting {
  key: string
  value: unknown
}

export interface ExcludedPair {
  id: string // `${aId}|${bId}` sorted
  aId: string
  bId: string
  source: 'builtin' | 'manual'
  createdAt: number
}

export class KanjiDB extends Dexie {
  cards!: EntityTable<Card, 'id'>
  reviewLogs!: EntityTable<ReviewLog, 'id'>
  confusions!: EntityTable<Confusion, 'id'>
  optionShows!: EntityTable<OptionShow, 'id'>
  definitionEdits!: EntityTable<DefinitionEdit, 'itemKey'>
  settings!: EntityTable<Setting, 'key'>
  excludedPairs!: EntityTable<ExcludedPair, 'id'>

  constructor(name = 'kanji-app') {
    super(name)
    this.version(1).stores({
      cards: 'id, itemType, due, suspended, leech',
      reviewLogs: '++id, cardId, timestamp',
      confusions: 'id, targetId',
      definitionEdits: 'itemKey',
      settings: 'key',
    })
    this.version(2).stores({
      excludedPairs: 'id',
    })
    this.version(3).stores({
      optionShows: 'id, targetId',
    })
  }
}

export const db = new KanjiDB()

export const TABLES = [
  'cards',
  'reviewLogs',
  'confusions',
  'optionShows',
  'definitionEdits',
  'settings',
  'excludedPairs',
] as const
