let lastSpoken: { text: string; at: number } | null = null
let pendingRetry: { text: string; at: number } | null = null
let voicesListenerAttached = false

/** Ignore identical utterances triggered again within this window (effect re-fires). */
export const SPEAK_DEDUPE_MS = 600

function speakNow(text: string): void {
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'
  const voice = speechSynthesis.getVoices().find((v) => /^ja/i.test(v.lang))
  if (voice) u.voice = voice
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}

/** Start voice loading early; retry a pending utterance when voices arrive. */
export function ensureVoices(): void {
  if (!('speechSynthesis' in window)) return
  try {
    if (speechSynthesis.getVoices().length > 0) return
    if (voicesListenerAttached) return
    voicesListenerAttached = true
    const on = () => {
      if (speechSynthesis.getVoices().length === 0) return
      speechSynthesis.removeEventListener('voiceschanged', on)
      voicesListenerAttached = false
      if (pendingRetry && performance.now() - pendingRetry.at > 400) {
        const t = pendingRetry.text
        pendingRetry = null
        speakNow(t)
      }
    }
    speechSynthesis.addEventListener('voiceschanged', on)
  } catch {
    /* best effort */
  }
}

/**
 * Prime the speech pipeline with a quiet utterance. Call from the first
 * user gesture: iOS won't play programmatic speech until speech has been
 * triggered inside a gesture handler at least once per session.
 * (Volume 0 utterances are ignored by iOS, hence faint rather than silent.)
 */
export function primeSpeech(): void {
  if (!('speechSynthesis' in window)) return
  try {
    ensureVoices()
    const u = new SpeechSynthesisUtterance('あ')
    u.lang = 'ja-JP'
    u.volume = 0.25
    const voice = speechSynthesis.getVoices().find((v) => /^ja/i.test(v.lang))
    if (voice) u.voice = voice
    speechSynthesis.speak(u)
  } catch {
    /* best effort */
  }
}

/** Speak Japanese text with the device's ja-JP voice (iOS built-in, offline). */
export function speakJa(text: string): void {
  if (!text || !('speechSynthesis' in window)) return
  const nowMs = performance.now()
  if (lastSpoken && lastSpoken.text === text && nowMs - lastSpoken.at < SPEAK_DEDUPE_MS) return
  lastSpoken = { text, at: nowMs }
  const noVoices = speechSynthesis.getVoices().length === 0
  speakNow(text)
  if (noVoices) {
    // First-ever speak before voices loaded can silently no-op; retry when ready.
    pendingRetry = { text, at: nowMs }
    ensureVoices()
  }
}
