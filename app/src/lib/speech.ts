let lastSpoken: { text: string; at: number } | null = null
let pendingRetry: { text: string; at: number } | null = null
let voicesListenerAttached = false
let speechUnlocked = false
let priming = false

/** Ignore identical utterances triggered again within this window (effect re-fires). */
export const SPEAK_DEDUPE_MS = 600
const ACTIVATION_KEEPALIVE_MS = 45000

function scheduleKeepAlive(): void {
  try {
    speechSynthesis.resume()
  } catch {
    /* best effort */
  }
}

function getVoice(): SpeechSynthesisVoice | undefined {
  try {
    return speechSynthesis.getVoices().find((v) => /^ja/i.test(v.lang))
  } catch {
    return undefined
  }
}

function speakNow(text: string, options: { priming?: boolean } = {}): boolean {
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'
  u.rate = 1
  u.pitch = 1
  if (options.priming) u.volume = 0.25
  const voice = getVoice()
  if (voice) u.voice = voice

  try {
    // iOS quirk: cancel() before the first speak() can make it queue silently.
    if (speechUnlocked || options.priming) speechSynthesis.cancel()
    speechSynthesis.speak(u)
    if (options.priming) {
      priming = true
      speechUnlocked = true
      scheduleKeepAlive()
    }
    return true
  } catch {
    return false
  }
}

/** Start voice loading early; retry a pending utterance when voices arrive. */
export function ensureVoices(): void {
  if (!('speechSynthesis' in window)) return
  try {
    if (getVoice() || speechSynthesis.getVoices().length > 0) return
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
 * Prime the speech pipeline synchronously from a user gesture. iOS allows the
 * first syntheses only from such a call stack, so the speech unlock should run
 * before navigation/state changes (and ideally before its async neighbours).
 * Priming with a faint utterance also makes the reopened app session ready.
 * (Volume 0 utterances are ignored by iOS, hence faint rather than silent.)
 */
export function primeSpeech(): void {
  if (!('speechSynthesis' in window)) return
  try {
    ensureVoices()
    if (speechUnlocked) {
      try {
        speechSynthesis.resume()
      } catch {
        /* best effort */
      }
      return
    }
    if (priming) return
    if (speakNow('あ', { priming: true })) {
      priming = true
      speechUnlocked = true
      scheduleKeepAlive()
    }
  } catch {
    /* best effort */
  }
}

/** Prime a specific item synchronously in a gesture handler (used by lesson start and manual Listen taps). */
export function primeSpeechForText(text: string): boolean {
  if (!('speechSynthesis' in window)) return false
  try {
    if (!speechUnlocked && !priming) {
      ensureVoices()
      if (speakNow('あ', { priming: true })) {
        priming = true
        speechUnlocked = true
        scheduleKeepAlive()
      }
    }
    if (!speechUnlocked && !priming) return false
    return speakNow(text)
  } catch {
    return false
  }
}

/** Speak from a user-gesture handler, unlocking iOS speech first when needed. */
export function speakJaFromGesture(text: string): boolean {
  return primeSpeechForText(text)
}

/** Effective keep-alive interval, exported for tests. */
export const ACTIVATION_KEEPALIVE_MS_FOR_TEST = ACTIVATION_KEEPALIVE_MS

/**
 * Speak Japanese text with the device's ja-JP voice (iOS built-in, offline).
 * Before unlock, keep a one-shot retry for the first successful priming.
 */
export function speakJa(text: string): void {
  if (!text || !('speechSynthesis' in window)) return
  const nowMs = performance.now()
  if (lastSpoken && lastSpoken.text === text && nowMs - lastSpoken.at < SPEAK_DEDUPE_MS) return
  lastSpoken = { text, at: nowMs }

  if (!speechUnlocked && !priming) {
    pendingRetry = { text, at: nowMs }
    ensureVoices()
    return
  }

  const hadVoice = !!getVoice()
  if (speakNow(text)) {
    scheduleKeepAlive()
  }
  if (!hadVoice) {
    pendingRetry = { text, at: nowMs }
    ensureVoices()
  }
}

/** Test helper: reset module-level speech state between tests. */
export function resetSpeechStateForTests(): void {
  lastSpoken = null
  pendingRetry = null
  voicesListenerAttached = false
  speechUnlocked = false
  priming = false
}
