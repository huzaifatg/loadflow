'use client';

import React, { useState, type FormEvent } from 'react';
import { format } from 'date-fns';
import { Check, Copy, Trash2, UserPlus, Users } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import { toast } from 'sonner';

export interface MemberView {
  id: string;
  userId: string;
  role: 'OWNER' | 'ADMIN' | 'MEMBER';
  email: string;
  isCurrentUser: boolean;
  createdAt: string;
}

export interface InvitationView {
  id: string;
  email: string;
  role: 'OWNER' | 'ADMIN' | 'MEMBER';
  tokenPreview: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  invitedByEmail: string | null;
}

interface TeamManagementPanelProps {
  currentRole: 'OWNER' | 'ADMIN' | 'MEMBER';
  isDemo: boolean;
  initialMembers: MemberView[];
  initialInvitations: InvitationView[];
}

export function TeamManagementPanel({
  currentRole,
  isDemo,
  initialMembers,
  initialInvitations,
}: TeamManagementPanelProps) {
  const [members, setMembers] = useState<MemberView[]>(initialMembers);
  const [invitations, setInvitations] = useState<InvitationView[]>(initialInvitations);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'MEMBER' | 'ADMIN'>('MEMBER');
  const [sending, setSending] = useState(false);
  const [issuedUrl, setIssuedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const canInvite = !isDemo && (currentRole === 'OWNER' || currentRole === 'ADMIN');

  async function handleInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSending(true);
    setIssuedUrl(null);
    try {
      const res = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      const payload = (await res.json()) as {
        data?: { invitation: InvitationView; inviteUrl: string };
        error?: { message?: string };
      };
      if (!res.ok || !payload.data) {
        toast.error(payload.error?.message || 'Failed to create invitation.');
        return;
      }
      setInvitations((prev) => [payload.data!.invitation, ...prev]);
      setIssuedUrl(payload.data.inviteUrl);
      setInviteEmail('');
      toast.success('Single-use invitation created. Copy and share the link below.');
    } catch {
      toast.error('Network error creating invitation.');
    } finally {
      setSending(false);
    }
  }

  async function handleRevoke(id: string) {
    try {
      const res = await fetch(`/api/invitations/${id}`, { method: 'DELETE' });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(payload.error?.message || 'Unable to revoke invitation.');
        return;
      }
      setInvitations((prev) =>
        prev.map((inv) => (inv.id === id ? { ...inv, status: 'REVOKED' } : inv))
      );
      toast.success('Invitation revoked.');
    } catch {
      toast.error('Failed to revoke invitation.');
    }
  }

  async function handleRemoveMember(memberId: string) {
    try {
      const res = await fetch(`/api/company/members/${memberId}`, { method: 'DELETE' });
      const payload = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        toast.error(payload.error?.message || 'Unable to remove member.');
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      toast.success('Member removed from workspace.');
    } catch {
      toast.error('Failed to remove member.');
    }
  }

  async function copyIssuedUrl() {
    if (!issuedUrl) return;
    try {
      await navigator.clipboard.writeText(issuedUrl);
      setCopied(true);
      toast.success('Invitation URL copied to clipboard.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Copy failed — copy the link manually.');
    }
  }

  const pendingInvites = invitations.filter((i) => i.status === 'PENDING');

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-gray-100 bg-gray-50/50 px-6 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
            <Users className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Team &amp; Access Invitations</h3>
            <p className="text-xs text-gray-500">
              Manage authorized dispatchers and administrators inside this company workspace.
            </p>
          </div>
        </div>
        <ContextualHelp topic="team-roles" variant="icon" align="right" preserveFormContext />
      </div>

      <div className="space-y-6 p-6">
        {isDemo && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            Team invitations and member changes are disabled in the public demo workspace.
          </p>
        )}

        {canInvite && (
          <form onSubmit={handleInvite} className="space-y-3 rounded-lg border border-gray-200 bg-gray-50/60 p-4">
            <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-6">
                <Input
                  label="Teammate email"
                  type="email"
                  placeholder="dispatcher@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                  disabled={sending}
                />
              </div>
              <div className="sm:col-span-3">
                <Select
                  label="Role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'MEMBER' | 'ADMIN')}
                  options={[
                    { value: 'MEMBER', label: 'Member (Dispatcher)' },
                    ...(currentRole === 'OWNER' ? [{ value: 'ADMIN', label: 'Admin' }] : []),
                  ]}
                  disabled={sending}
                />
              </div>
              <div className="sm:col-span-3">
                <Button type="submit" loading={sending} className="w-full">
                  <UserPlus className="h-4 w-4" />
                  Create Invite
                </Button>
              </div>
            </div>

            {issuedUrl && (
              <div className="rounded-md border border-success-200 bg-success-50 p-3">
                <p className="text-xs font-medium text-success-900">
                  One-time invitation link (valid 7 days; share directly with your teammate):
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="flex-1 truncate rounded border border-success-200 bg-white px-2 py-1 text-xs text-gray-800">
                    {issuedUrl}
                  </code>
                  <Button type="button" variant="secondary" size="sm" onClick={copyIssuedUrl}>
                    {copied ? <Check className="h-3.5 w-3.5 text-success-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
            )}
          </form>
        )}

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
            Workspace Members ({members.length})
          </h4>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
            {members.map((m) => {
              const canRemove =
                !isDemo &&
                !m.isCurrentUser &&
                ((currentRole === 'OWNER' && m.role !== 'OWNER') ||
                  (currentRole === 'ADMIN' && m.role === 'MEMBER'));
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-gray-900">
                      {m.email}{' '}
                      {m.isCurrentUser && (
                        <span className="text-xs font-normal text-gray-500">(you)</span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500">
                      Joined {format(new Date(m.createdAt), 'MMM d, yyyy')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={m.role === 'OWNER' ? 'primary' : 'neutral'}>{m.role}</Badge>
                    {canRemove && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${m.email}`}
                        onClick={() => handleRemoveMember(m.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-danger-600" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {(currentRole === 'OWNER' || currentRole === 'ADMIN') && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
              Pending Invitations ({pendingInvites.length})
            </h4>
            {pendingInvites.length === 0 ? (
              <p className="text-xs text-gray-500">No pending invitations.</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {pendingInvites.map((inv) => {
                  const canRevoke =
                    !isDemo && (currentRole === 'OWNER' || inv.role === 'MEMBER');
                  return (
                    <li
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-gray-900">{inv.email}</span> ·{' '}
                        <Badge tone="neutral" size="sm">
                          {inv.role}
                        </Badge>
                        <span className="ml-2 text-gray-500">
                          Expires {format(new Date(inv.expiresAt), 'MMM d, yyyy')}
                        </span>
                      </div>
                      {canRevoke && (
                        <Button
                          variant="danger-subtle"
                          size="xs"
                          onClick={() => handleRevoke(inv.id)}
                        >
                          Revoke
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
