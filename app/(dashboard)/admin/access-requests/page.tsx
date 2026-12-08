import React from 'react';
import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isPlatformAdminEmail } from '@/lib/security/platform-admin';
import { listAccessRequests } from '@/lib/services/access-requests';
import { PageHeader } from '@/components/ui/PageHeader';
import { AccessRequestsClient } from '@/components/admin/AccessRequestsClient';

export default async function AdminAccessRequestsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  // Hide platform-admin review console cleanly from regular workspace users
  if (!isPlatformAdminEmail(user.email)) {
    notFound();
  }

  const rows = await listAccessRequests(prisma);
  const serialized = rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
  }));

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Platform Administration"
        title="Access Requests"
        description="Review incoming private preview applications and issue one-time OWNER invitations."
      />

      <AccessRequestsClient initialItems={serialized} />
    </div>
  );
}
