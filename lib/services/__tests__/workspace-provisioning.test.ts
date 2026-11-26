import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Company } from '@prisma/client';
import { resolveWorkspaceAccess, type WorkspaceLookupDb } from '@/lib/auth';
import { isPublicRoute } from '@/lib/security/public-routes';
import { isWorkspaceAccessibleForSubscription } from '@/lib/services/subscription';

function mockCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: '10000000-0000-4000-8000-000000000001',
    name: 'Northwind Foods',
    createdAt: new Date(),
    updatedAt: new Date(),
    timezone: 'America/Chicago',
    units: 'metric',
    emailNotifications: true,
    dispatchAlerts: true,
    weeklyReport: false,
    fullName: 'Jordan',
    displayName: 'Northwind',
    phone: '',
    isDemo: false,
    subscriptionStatus: 'ACTIVE',
    billingEmail: 'billing@northwind.example',
    billingOwnerUserId: '20000000-0000-4000-8000-000000000001',
    subscriptionUpdatedAt: null,
    ...overrides,
  };
}

describe('Sprint 20 — Invite-Only Provisioning & Subscription Access Gate', () => {
  it('never auto-provisions a workspace for an authenticated user without membership', async () => {
    let findCalled = 0;
    const db: WorkspaceLookupDb = {
      companyMember: {
        findFirst: async () => {
          findCalled++;
          return null;
        },
      },
    };

    const access = await resolveWorkspaceAccess(db, {
      id: '20000000-0000-4000-8000-000000000099',
      email: 'uninvited@stranger.example',
    });

    assert.equal(findCalled, 1);
    assert.equal(access.status, 'no_workspace');
  });

  it('blocks suspended and canceled non-demo workspaces while allowing PILOT/ACTIVE/PAST_DUE', async () => {
    assert.equal(isWorkspaceAccessibleForSubscription('PILOT'), true);
    assert.equal(isWorkspaceAccessibleForSubscription('ACTIVE'), true);
    assert.equal(isWorkspaceAccessibleForSubscription('PAST_DUE'), true);
    assert.equal(isWorkspaceAccessibleForSubscription('SUSPENDED'), false);
    assert.equal(isWorkspaceAccessibleForSubscription('CANCELED'), false);

    const suspendedDb: WorkspaceLookupDb = {
      companyMember: {
        findFirst: async () => ({
          id: 'mem-1',
          role: 'OWNER',
          company: mockCompany({ subscriptionStatus: 'SUSPENDED', isDemo: false }),
        }),
      },
    };
    const res = await resolveWorkspaceAccess(suspendedDb, {
      id: '20000000-0000-4000-8000-000000000001',
      email: 'owner@northwind.example',
    });
    assert.equal(res.status, 'subscription_inactive');
  });

  it('allows active company member and keeps demo workspaces accessible', async () => {
    const activeDb: WorkspaceLookupDb = {
      companyMember: {
        findFirst: async () => ({
          id: 'mem-1',
          role: 'ADMIN',
          company: mockCompany({ subscriptionStatus: 'PILOT', isDemo: false }),
        }),
      },
    };
    const res = await resolveWorkspaceAccess(activeDb, {
      id: '20000000-0000-4000-8000-000000000001',
      email: 'admin@northwind.example',
    });
    assert.equal(res.status, 'active');
    if (res.status === 'active') {
      assert.equal(res.auth.role, 'ADMIN');
      assert.equal(res.auth.isDemo, false);
    }
  });

  it('returns service_error instead of unauthenticated when DB workspace lookup throws', async () => {
    const failingDb: WorkspaceLookupDb = {
      companyMember: {
        findFirst: async () => {
          throw new Error('The column companies.is_demo does not exist');
        },
      },
    };
    const res = await resolveWorkspaceAccess(failingDb, {
      id: '20000000-0000-4000-8000-000000000001',
      email: 'user@northwind.example',
    });
    assert.equal(res.status, 'service_error');
  });

  it('keeps public commercial/auth pages public and operational routes protected', () => {
    assert.equal(isPublicRoute('/'), true);
    assert.equal(isPublicRoute('/request-access'), true);
    assert.equal(isPublicRoute('/privacy'), true);
    assert.equal(isPublicRoute('/terms'), true);
    assert.equal(isPublicRoute('/contact'), true);
    assert.equal(isPublicRoute('/forgot-password'), true);
    assert.equal(isPublicRoute('/reset-password'), true);
    assert.equal(isPublicRoute('/workspace-unavailable'), true);
    assert.equal(isPublicRoute('/invite/abc-123'), true);
    assert.equal(isPublicRoute('/track/abc-123'), true);

    assert.equal(isPublicRoute('/dashboard'), false);
    assert.equal(isPublicRoute('/dispatch'), false);
    assert.equal(isPublicRoute('/loads'), false);
    assert.equal(isPublicRoute('/settings'), false);
    assert.equal(isPublicRoute('/admin/access-requests'), false);
  });
});
