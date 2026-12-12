// Reads the public build-time settings. Both values are safe to ship to the
// browser: the publishable key only reaches what Row Level Security allows.
export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
  supabaseKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '',
}

export function missingEnvVars(): string[] {
  const missing: string[] = []
  if (!env.supabaseUrl) missing.push('VITE_SUPABASE_URL')
  if (!env.supabaseKey) missing.push('VITE_SUPABASE_PUBLISHABLE_KEY')
  return missing
}

// Cloud mode (Supabase login + database) when both settings are present;
// otherwise local mode: no login, data kept in this browser.
export function isCloudMode(): boolean {
  return missingEnvVars().length === 0
}
