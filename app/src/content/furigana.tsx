import type { ReactNode } from 'react'
import { toHiragana } from './browseLogic'

interface Segment {
  text: string
  ruby?: string
}

const RUN_RE = /[一-鿿]+|[^\u4e00-\u9fff]+/g

/**
 * Segment a written word against its reading for furigana ruby:
 * kanji runs get the intervening reading; kana runs stand alone.
 * Falls back to whole-word ruby when alignment fails (e.g. jukujikun).
 */
export function segmentFurigana(written: string, reading: string): Segment[] {
  const runs = written.match(RUN_RE) ?? [written]
  const readingH = toHiragana(reading)
  const segments: Segment[] = []
  let pos = 0
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]
    const isKanji = /[一-鿿]/.test(run[0])
    if (!isKanji) {
      const runH = toHiragana(run)
      if (!readingH.startsWith(runH, pos)) return [{ text: written, ruby: reading }]
      segments.push({ text: run })
      pos += runH.length
    } else {
      const nextKana = runs[i + 1] && !/[一-鿿]/.test(runs[i + 1][0]) ? toHiragana(runs[i + 1]) : null
      let end: number
      if (nextKana) {
        const idx = readingH.indexOf(nextKana, pos)
        if (idx === -1) return [{ text: written, ruby: reading }]
        end = idx
      } else {
        end = readingH.length
      }
      const ruby = reading.slice(pos, end) // readings are kana; slicing matches hiragana alignment
      if (!ruby) return [{ text: written, ruby: reading }]
      segments.push({ text: run, ruby })
      pos = end
    }
  }
  if (pos !== readingH.length) return [{ text: written, ruby: reading }]
  return segments
}

export function FuriganaText({
  written,
  reading,
  enabled,
}: {
  written: string
  reading: string
  enabled: boolean
}): ReactNode {
  if (!enabled || !/[一-鿿]/.test(written)) return <>{written}</>
  return (
    <>
      {segmentFurigana(written, reading).map((s, i) =>
        s.ruby ? (
          <ruby key={i}>
            {s.text}
            <rt>{s.ruby}</rt>
          </ruby>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  )
}
