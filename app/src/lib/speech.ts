let lastSpoken: { text: string; at: number } | null = null

/** Ignore identical utterances triggered again within this window (effect re-fires). */
export const SPEAK_DEDUPE_MS = 600

/** Speak Japanese text with the device's ja-JP voice (iOS built-in, offline). */
export function speakJa(text: string): void {
  if (!text || !('speechSynthesis' in window)) return
  const nowMs = performance.now()
  if (lastSpoken && lastSpoken.text === text && nowMs - lastSpoken.at < SPEAK_DEDUPE_MS) return
  lastSpoken = { text, at: nowMs }
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'
  const voice = speechSynthesis.getVoices().find((v) => /^ja/i.test(v.lang))
  if (voice) u.voice = voice
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}
