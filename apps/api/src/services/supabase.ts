import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';

export function createSupabaseAdmin() {
  return createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const supabase = createSupabaseAdmin();
