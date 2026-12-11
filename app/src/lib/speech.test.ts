import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('speakJa dedupe', () => {
  const speak = vi.fn()
  let speakJa: (t: string) => void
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
    speakJa = (await import('./speech')).speakJa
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
})
