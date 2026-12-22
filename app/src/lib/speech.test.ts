import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('speakJa dedupe', () => {
  const speak = vi.fn()
  let speakJa: (t: string) => void
  let primeSpeech: (t?: string) => void
  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), resume: vi.fn(), speak, getVoices: () => [] })
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string
        lang = ''
        rate = 1
        pitch = 1
        volume = 1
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
    primeSpeech()
    speakJa('日本')
    speakJa('日本')
    expect(speak).toHaveBeenCalledTimes(2)
  })
  it('speaks different text right away', () => {
    primeSpeech()
    speakJa('日本')
    speakJa('本')
    expect(speak).toHaveBeenCalledTimes(3)
  })
  it('primeSpeech speaks a faint priming utterance', () => {
    primeSpeech()
    expect(speak).toHaveBeenCalledTimes(1)
    expect(speak.mock.calls[0][0].volume).toBe(0.25)
  })
  it('holds speakJa before unlock and can retry after prime', () => {
    speakJa('日本')
    speakJa('本')
    expect(speak).toHaveBeenCalledTimes(0)
    primeSpeech()
    expect(speak).toHaveBeenCalledTimes(1)
  })
  it('gesture speech speaks the real text directly, with no audible primer', async () => {
    const { speakJaFromGesture } = await import('./speech')
    speakJaFromGesture('日本')
    expect(speak).toHaveBeenCalledTimes(1)
    expect(speak.mock.calls[0][0].text).toBe('日本')
    expect(speak.mock.calls[0][0].volume).toBe(1)
  })
})
