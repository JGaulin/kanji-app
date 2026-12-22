import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ensureDevLabScenario } from './dev/lab'
import { DevLabResetButton } from './dev/DevLabResetButton'

const isDevLab = import.meta.env.DEV && __APP_VARIANT__ !== 'dev'

ensureDevLabScenario().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
      {isDevLab && <DevLabResetButton />}
    </StrictMode>,
  )
})
