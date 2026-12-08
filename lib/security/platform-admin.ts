// ─── Platform Admin Allowlist ────────────────────────────────────────────────
// Platform administrators review incoming access requests and provision new
// customer workspaces. Configured via comma-separated emails in
// PLATFORM_ADMIN_EMAILS (server-only env var). Fail-closed when unset.

export function getPlatformAdminEmails(
  envValue: string | undefined = process.env.PLATFORM_ADMIN_EMAILS
): string[] {
  if (!envValue) return [];
  return envValue
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0 && e.includes('@'));
}

export function isPlatformAdminEmail(
  email: string | null | undefined,
  envValue: string | undefined = process.env.PLATFORM_ADMIN_EMAILS,
  demoEmail: string | undefined = process.env.DEMO_USER_EMAIL
): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  // Never grant platform-admin rights to the demo account
  if (demoEmail && normalized === demoEmail.trim().toLowerCase()) {
    return false;
  }

  const allowlist = getPlatformAdminEmails(envValue);
  return allowlist.includes(normalized);
}
