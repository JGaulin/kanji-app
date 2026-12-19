import { speakJaFromGesture } from '../lib/speech'

/** Circular play-button (triangle in a circle) that speaks the given Japanese text. */
export function ListenButton({
  text,
  onSpeak,
  size = 30,
}: {
  text: string
  onSpeak?: (t: string) => void
  size?: number
}) {
  return (
    <button
      className="listen-button"
      aria-label={`Listen: ${text}`}
      title="Listen"
      onClick={() => (onSpeak ? onSpeak(text) : speakJaFromGesture(text))}
    >
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <polygon points="10,8 17,12 10,16" fill="currentColor" />
      </svg>
    </button>
  )
}
