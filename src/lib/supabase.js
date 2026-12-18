import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

const hasValidUrl =
  Boolean(supabaseUrl) &&
  !supabaseUrl.includes('your-project-id') &&
  supabaseUrl.startsWith('https://');

const hasValidKey =
  Boolean(supabaseAnonKey) &&
  !supabaseAnonKey.includes('your-supabase-anon-key') &&
  supabaseAnonKey.length > 20;

export const isSupabaseConfigured = hasValidUrl && hasValidKey;

// Sandbox mode is ONLY allowed in local dev/test or when explicitly opted-in via env flag
export const isSandboxAllowed =
  !isSupabaseConfigured &&
  (import.meta.env.DEV ||
    import.meta.env.MODE === 'test' ||
    import.meta.env.VITE_ENABLE_SANDBOX_FALLBACK === 'true');

export const isConfigMissing = !isSupabaseConfigured && !isSandboxAllowed;

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;
