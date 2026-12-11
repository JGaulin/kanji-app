import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('speakJa dedupe', () => {
  const speak = vi.fn()
  let speakJa: (t: string) => void
  let primeSpeech: () => void
  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak, getVoices: () => [] })
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string
        lang = ''
        voice: unknown
        constructor(t: string) {
          this.text = t
        }
      },
    )
    speak.mockClear()
    const mod = await import('./speech')
    speakJa = mod.speakJa
    primeSpeech = mod.primeSpeech
  })
  afterEach(() => vi.unstubAllGlobals())

  it('speaks once for immediate duplicate calls with the same text', () => {
    speakJa('日本')
    speakJa('日本')
    expect(speak).toHaveBeenCalledTimes(1)
  })
  it('speaks different text right away', () => {
    speakJa('日本')
    speakJa('本')
    expect(speak).toHaveBeenCalledTimes(2)
  })
  it('primeSpeech speaks a faint priming utterance', () => {
    primeSpeech()
    expect(speak).toHaveBeenCalledTimes(1)
    expect(speak.mock.calls[0][0].volume).toBe(0.25)
  })
})
