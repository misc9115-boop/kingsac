import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { missingEnvVars } from './lib/env'

const root = createRoot(document.getElementById('root')!)
const missing = missingEnvVars()

if (missing.length > 0) {
  // Without these the app cannot reach Supabase; say exactly what to set.
  root.render(
    <main className="login">
      <h1>kingsac</h1>
      <div className="card">
        <p>The app is missing its Supabase settings: {missing.join(', ')}.</p>
        <p className="muted">
          Set them in a local .env file, or in the Cloudflare Pages project's environment
          variables, then rebuild. See README.md.
        </p>
      </div>
    </main>,
  )
} else {
  // Imported only now, so the Supabase client is never created without settings.
  import('./App').then(({ default: App }) => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
}
