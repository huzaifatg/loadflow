// ─── Server-Only Supabase Admin Client ───────────────────────────────────────
// Used exclusively in server routes that need privileged Auth administration
// (e.g. creating a pre-confirmed user for an accepted single-use invitation when
// provider-level public signup is disabled). NEVER import from client files.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function createAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
