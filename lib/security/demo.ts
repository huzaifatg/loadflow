// ─── Demo Workspace Detection & Restriction Guards ───────────────────────────
// Ensures visitors exploring the public demo cannot corrupt the company
// profile, change credentials, revoke tracking links permanently, delete core
// records, or escalate access.

import { NextResponse } from 'next/server';

export function isDemoUserEmail(
  email: string | null | undefined,
  demoEmail: string | undefined = process.env.DEMO_USER_EMAIL
): boolean {
  if (!email || !demoEmail) return false;
  return email.trim().toLowerCase() === demoEmail.trim().toLowerCase();
}

export function isDemoWorkspace(
  input:
    | { isDemo?: boolean | null; email?: string | null; company?: { isDemo?: boolean | null } | null }
    | null
    | undefined
): boolean {
  if (!input) return false;
  if (input.isDemo === true || input.company?.isDemo === true) return true;
  return isDemoUserEmail(input.email);
}

export function demoRestrictionResponse(actionDescription: string) {
  return NextResponse.json(
    {
      error: {
        message: `${actionDescription} is disabled in the public demo workspace. Request private preview access for a full company workspace.`,
      },
      code: 'DEMO_RESTRICTED',
    },
    { status: 403 }
  );
}
