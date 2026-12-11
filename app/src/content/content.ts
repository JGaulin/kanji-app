import type { Content, KanjiEntry, Sequence, WordEntry } from './types'

async function fetchJson<T>(name: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}content/${name}`)
  if (!res.ok) throw new Error(`Failed to load ${name} (${res.status})`)
  return res.json() as Promise<T>
}

let cache: Promise<Content> | null = null

export function loadContent(): Promise<Content> {
  cache ??= (async () => {
    const [kanji, words, sequence, pairs] = await Promise.all([
      fetchJson<KanjiEntry[]>('kanji.json'),
      fetchJson<WordEntry[]>('words.json'),
      fetchJson<Sequence>('sequence.json'),
      fetchJson<[string, string][]>('confusable-pairs.json'),
    ])
    return {
      kanji,
      words,
      sequence,
      kanjiById: new Map(kanji.map((k) => [k.id, k])),
      wordById: new Map(words.map((w) => [w.id, w])),
      kanjiByChar: new Map(kanji.map((k) => [k.char, k])),
      confusablePairs: new Set(pairs.map(([a, b]) => [a, b].sort().join('|'))),
    }
  })()
  return cache
}
