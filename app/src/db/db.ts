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

export class KanjiDB extends Dexie {
  cards!: EntityTable<Card, 'id'>
  reviewLogs!: EntityTable<ReviewLog, 'id'>
  confusions!: EntityTable<Confusion, 'id'>
  definitionEdits!: EntityTable<DefinitionEdit, 'itemKey'>
  settings!: EntityTable<Setting, 'key'>

  constructor(name = 'kanji-app') {
    super(name)
    this.version(1).stores({
      cards: 'id, itemType, due, suspended, leech',
      reviewLogs: '++id, cardId, timestamp',
      confusions: 'id, targetId',
      definitionEdits: 'itemKey',
      settings: 'key',
    })
  }
}

export const db = new KanjiDB()

export const TABLES = ['cards', 'reviewLogs', 'confusions', 'definitionEdits', 'settings'] as const
