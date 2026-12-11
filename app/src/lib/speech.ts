/** Speak Japanese text with the device's ja-JP voice (iOS built-in, offline). */
export function speakJa(text: string): void {
  if (!('speechSynthesis' in window)) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'ja-JP'
  const voice = speechSynthesis.getVoices().find((v) => /^ja/i.test(v.lang))
  if (voice) u.voice = voice
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}
