import { startColorScheme } from '@nerdstep/medina/lib/color-scheme'
import { setTheme } from '@tauri-apps/api/app'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App'
import { start, store } from './store'

import './styles.css'

// The person's Theme choice, before the first render. The title bar follows it too. Closing
// the window destroys it, and each new one loads this page again, so the choice reaches it.
startColorScheme((scheme) => void setTheme(scheme === 'system' ? null : scheme))

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
start().catch((e) => store.setState((s) => ({ ...s, error: String(e) })))
