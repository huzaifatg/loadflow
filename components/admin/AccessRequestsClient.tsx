'use client';

import React, { useState } from 'react';
import { format } from 'date-fns';
import { Check, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { toast } from 'sonner';

export interface AccessRequestViewItem {
  id: string;
  fullName: string;
  businessEmail: string;
  companyName: string;
  jobRole: string;
  fleetSize: string;
  planningMethod: string;
  message: string | null;
  status: 'PENDING' | 'REVIEWED' | 'APPROVED' | 'REJECTED';
  reviewNotes: string | null;
  reviewedAt: string | null;
  reviewedByEmail: string | null;
  provisionedCompanyId: string | null;
  createdAt: string;
  provisionedCompany?: {
    id: string;
    name: string;
    subscriptionStatus: string;
  } | null;
}

const STATUS_TONE = {
  PENDING: 'warning',
  REVIEWED: 'primary',
  APPROVED: 'success',
  REJECTED: 'danger',
} as const;

export function AccessRequestsClient({
  initialItems,
}: {
  initialItems: AccessRequestViewItem[];
}) {
  const [items, setItems] = useState<AccessRequestViewItem[]>(initialItems);
  const [filter, setFilter] = useState<string>('ALL');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [issuedInvites, setIssuedInvites] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const visibleItems =
    filter === 'ALL' ? items : items.filter((item) => item.status === filter);

  async function handleDecision(id: string, decision: 'REVIEWED' | 'APPROVED' | 'REJECTED') {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/access-requests/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          reviewNotes: notesById[id] || undefined,
        }),
      });
      const payload = (await res.json()) as {
        data?: {
          request: AccessRequestViewItem;
          inviteUrl: string | null;
        };
        error?: { message?: string };
      };

      if (!res.ok || !payload.data) {
        toast.error(payload.error?.message || 'Failed to update access request.');
        return;
      }

      const updated = payload.data.request;
      setItems((prev) => prev.map((it) => (it.id === id ? updated : it)));
      if (payload.data.inviteUrl) {
        const url = payload.data.inviteUrl;
        setIssuedInvites((prev) => ({ ...prev, [id]: url }));
        toast.success('Workspace provisioned and OWNER invitation link created.');
      } else {
        toast.success(`Request marked ${decision}.`);
      }
    } catch {
      toast.error('Network error updating access request.');
    } finally {
      setBusyId(null);
    }
  }

  async function copyInvite(id: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      toast.success('Invitation link copied to clipboard.');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2500);
    } catch {
      toast.error('Could not copy automatically — select and copy the URL manually.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {(['ALL', 'PENDING', 'REVIEWED', 'APPROVED', 'REJECTED'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              filter === status
                ? 'border-primary-600 bg-primary-50 text-primary-700'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            {status === 'ALL' ? `All (${items.length})` : status}
          </button>
        ))}
      </div>

      {visibleItems.length === 0 ? (
        <Card padding="lg">
          <p className="text-center text-sm text-gray-500">No access requests match this filter.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const inviteUrl = issuedInvites[item.id];
            const isTerminal = item.status === 'APPROVED' || item.status === 'REJECTED';
            return (
              <Card key={item.id}>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-gray-900">{item.companyName}</h3>
                        <Badge tone={STATUS_TONE[item.status]} dot>
                          {item.status}
                        </Badge>
                        <Badge tone="neutral">{item.fleetSize} vehicles</Badge>
                      </div>
                      <p className="mt-1 text-sm text-gray-700">
                        {item.fullName} ({item.jobRole}) ·{' '}
                        <span className="font-medium">{item.businessEmail}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">
                        Current method: {item.planningMethod} · Submitted{' '}
                        {format(new Date(item.createdAt), 'MMM d, yyyy HH:mm')}
                      </p>
                    </div>
                  </div>

                  {item.message && (
                    <p className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-700">
                      {item.message}
                    </p>
                  )}

                  {inviteUrl && (
                    <div className="rounded-lg border border-success-200 bg-success-50 p-3.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-success-900">
                        <ShieldCheck className="h-4 w-4 text-success-700" aria-hidden />
                        One-time OWNER invitation link (copy now — hashed in database)
                      </div>
                      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                        <code className="flex-1 break-all rounded border border-success-200 bg-white px-2.5 py-1.5 text-xs text-gray-800">
                          {inviteUrl}
                        </code>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => copyInvite(item.id, inviteUrl)}
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5 text-success-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedId === item.id ? 'Copied' : 'Copy link'}
                        </Button>
                        <a
                          href={inviteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  )}

                  {item.provisionedCompany && !inviteUrl && (
                    <p className="text-xs text-gray-600">
                      Provisioned workspace: <strong>{item.provisionedCompany.name}</strong> (
                      {item.provisionedCompany.subscriptionStatus})
                    </p>
                  )}

                  {!isTerminal && (
                    <div className="flex flex-col gap-3 border-t border-gray-100 pt-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <Input
                          label="Internal review notes (optional)"
                          placeholder="Pilot context or qualification note..."
                          value={notesById[item.id] ?? item.reviewNotes ?? ''}
                          onChange={(e) =>
                            setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          disabled={busyId === item.id}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {item.status === 'PENDING' && (
                          <Button
                            variant="secondary"
                            size="md"
                            loading={busyId === item.id}
                            onClick={() => handleDecision(item.id, 'REVIEWED')}
                          >
                            Mark Reviewed
                          </Button>
                        )}
                        <Button
                          variant="primary"
                          size="md"
                          loading={busyId === item.id}
                          onClick={() => handleDecision(item.id, 'APPROVED')}
                        >
                          Approve &amp; Create Invite
                        </Button>
                        <Button
                          variant="danger-subtle"
                          size="md"
                          loading={busyId === item.id}
                          onClick={() => handleDecision(item.id, 'REJECTED')}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  )}

                  {isTerminal && item.reviewNotes && (
                    <p className="text-xs text-gray-500">
                      Review note ({item.reviewedByEmail ?? 'admin'}): {item.reviewNotes}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
