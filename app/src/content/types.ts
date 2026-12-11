export type Level = 'n5' | 'n4' | 'n3' | 'n2' | 'n1'
export const LEVELS: Level[] = ['n5', 'n4', 'n3', 'n2', 'n1']

export interface KanjiEntry {
  id: string // "kanji:日"
  char: string
  level: Level
  meanings: string[]
  onyomi: string[]
  kunyomi: string[]
  strokeCount: number | null
  frequency: number | null
  radical: string | null
  listed: boolean
  orderInLevel: number
  wordIds: string[]
}

export interface WordEntry {
  id: string // "word:<openjlpt-id>"
  jmdictId: string | null
  written: string
  reading: string
  romaji: string
  allReadings: string[]
  meanings: string[]
  level: Level // effective level (push-up rule applied)
  sourceLevel: Level
  pos: string[]
  kanjiIds: string[] // "kanji:日" ...
}

export interface SequenceItem {
  type: 'kanji' | 'word'
  id: string
}
export type Sequence = Record<Level, SequenceItem[]>

export interface Content {
  kanji: KanjiEntry[]
  words: WordEntry[]
  sequence: Sequence
  kanjiById: Map<string, KanjiEntry>
  wordById: Map<string, WordEntry>
  kanjiByChar: Map<string, KanjiEntry>
  /** Curated confusable pairs as normalized "a|b" keys (H2 hard exclusions). */
  confusablePairs: Set<string>
}
