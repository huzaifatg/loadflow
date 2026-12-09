// ─── Company Role & Redirect Authorization Helpers ────────────────────────────
// Minimal B2B role model built on the existing Role enum (OWNER | ADMIN | MEMBER):
//   - OWNER  : full workspace management, billing contact, invite ADMIN/MEMBER, remove ADMIN/MEMBER
//   - ADMIN  : company settings, invite MEMBER, remove MEMBER
//   - MEMBER : daily logistics operations (deliveries, fleet, loads, dispatch, tracking links)

import type { Role } from '@prisma/client';

export function canManageCompanySettings(role: Role): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

export function canManageBilling(role: Role): boolean {
  return role === 'OWNER';
}

export function canViewInvitations(role: Role): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

export function canInviteRole(actorRole: Role, targetRole: Role): boolean {
  // Never allow inviting another OWNER from inside a workspace; initial OWNER
  // invitations come exclusively from platform-admin approval.
  if (targetRole === 'OWNER') return false;
  if (actorRole === 'OWNER') {
    return targetRole === 'ADMIN' || targetRole === 'MEMBER';
  }
  if (actorRole === 'ADMIN') {
    return targetRole === 'MEMBER';
  }
  return false;
}

export function canRevokeInvitation(actorRole: Role, invitationRole: Role): boolean {
  if (actorRole === 'OWNER') return true;
  if (actorRole === 'ADMIN') return invitationRole === 'MEMBER';
  return false;
}

export function canManageAutomations(role: Role | null | undefined): boolean {
  return role === 'OWNER' || role === 'ADMIN';
}

export function canViewAutomations(role: Role | null | undefined): boolean {
  return role === 'OWNER' || role === 'ADMIN' || role === 'MEMBER';
}

export function canRemoveMember(
  actorRole: Role,
  actorUserId: string,
  targetRole: Role,
  targetUserId: string,
  ownerCount: number
): boolean {
  // Prevent self-removal from UI/API so an owner cannot strand a company
  if (actorUserId === targetUserId) return false;

  if (targetRole === 'OWNER') {
    // Only an OWNER can remove another OWNER, and never the last OWNER
    return actorRole === 'OWNER' && ownerCount > 1;
  }
  if (targetRole === 'ADMIN') {
    return actorRole === 'OWNER';
  }
  // targetRole === 'MEMBER'
  return actorRole === 'OWNER' || actorRole === 'ADMIN';
}

/**
 * Prevent open redirects in auth login / callback `next` parameters.
 * Accepts only same-origin relative paths starting with a single `/`.
 */
export function sanitizeRelativeRedirect(
  next: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!next || typeof next !== 'string') return fallback;
  const trimmed = next.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (/[\r\n]/.test(trimmed)) return fallback;
  return trimmed;
}
