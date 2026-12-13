import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/space-grotesk'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/600.css'
import './index.css'
import { isCloudMode } from './lib/env'

const root = createRoot(document.getElementById('root')!)

// Load only the mode in use, so local mode never creates a Supabase client.
const bootstrap = isCloudMode() ? import('./bootstrap/cloud') : import('./bootstrap/local')

Promise.all([bootstrap, import('./App')]).then(([{ Providers }, { default: App }]) => {
  root.render(
    <StrictMode>
      <App Providers={Providers} />
    </StrictMode>,
  )
})
