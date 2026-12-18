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

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;
