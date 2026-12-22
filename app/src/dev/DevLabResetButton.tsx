import { useState } from 'react'
import { loadContent } from '../content/content'
import { installEverythingScenario } from './lab'

/** Fixed dev-only control rendered outside the phone app shell (Mac lab only). */
export function DevLabResetButton() {
  const [busy, setBusy] = useState(false)
  async function reset() {
    setBusy(true)
    try {
      await installEverythingScenario(await loadContent())
      location.reload()
    } catch (e) {
      console.error(e)
      setBusy(false)
    }
  }
  return (
    <div className="dev-lab-bar">
      <span className="dev-lab-label">TEST LAB</span>
      <button data-testid="reset-everything" disabled={busy} onClick={reset}>
        {busy ? 'Resetting…' : '↻ Reset "Everything" scenario'}
      </button>
    </div>
  )
}
