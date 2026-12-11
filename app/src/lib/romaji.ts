import { toHiragana } from '../content/browseLogic'

const SINGLE: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'e', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ゐ: 'i', ゑ: 'e',
}

const COMBO: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
}

interface Syllable {
  kana: string
  romaji: string
}

function syllablesOf(reading: string): Syllable[] {
  const s = toHiragana(reading)
  const out: Syllable[] = []
  let geminate = false
  for (let i = 0; i < s.length; ) {
    const c = s[i]
    if (c === 'っ') {
      geminate = true
      i++
      continue
    }
    if (c === 'ー') {
      const prev = out[out.length - 1]
      const vowel = prev?.romaji.match(/[aeiou]$/)?.[0] ?? 'o'
      out.push({ kana: c, romaji: vowel })
      i++
      continue
    }
    const two = s.slice(i, i + 2)
    let kana: string
    let romaji: string
    if (COMBO[two]) {
      kana = two
      romaji = COMBO[two]
      i += 2
    } else if (SINGLE[c]) {
      kana = c
      romaji = SINGLE[c]
      i++
    } else {
      kana = c
      romaji = c
      i++
    }
    if (geminate) {
      if (romaji.startsWith('ch')) romaji = 't' + romaji
      else if (/^[bcdfghjklmpqrstvwxz]/.test(romaji)) romaji = romaji[0] + romaji
      geminate = false
    }
    out.push({ kana, romaji })
  }
  return out
}

/** Hepburn romaji for a kana reading, e.g. にっぽん -> "nippon", にほん -> "nihon". */
export function kanaToRomaji(reading: string): string {
  return syllablesOf(reading).map((s) => s.romaji).join('')
}

/**
 * Romaji variants for search: the Hepburn form plus common alternate
 * spellings (へ as "he", を as "wo") applied across syllables.
 */
export function romajiVariants(reading: string): string[] {
  const sylls = syllablesOf(reading)
  const base = sylls.map((s) => s.romaji).join('')
  const alt = sylls
    .map((s) => {
      if (s.kana === 'へ') return 'he'
      if (s.kana === 'を') return 'wo'
      return s.romaji
    })
    .join('')
  return alt === base ? [base] : [base, alt]
}
