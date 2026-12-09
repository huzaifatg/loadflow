import { NextResponse, type NextRequest } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse, invalidIdResponse, isValidUuid } from '@/lib/security';
import { canViewAutomations } from '@/lib/security/roles';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { revalidateLoadProposal, type RevalidateProposalDb } from '@/lib/automations/handlers/load-proposal';
import type { LoadProposalOutputPayload } from '@/lib/automations/types';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ executionId: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (!canViewAutomations(auth.role)) {
      return NextResponse.json({ error: 'Insufficient role permissions.' }, { status: 403 });
    }

    const { executionId } = await params;
    if (!isValidUuid(executionId)) return invalidIdResponse();

    let body: { stepId?: string; proposal?: LoadProposalOutputPayload } = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    // Demo dry-run proposal previews can revalidate client-passed proposal cleanly read-only
    if (auth.isDemo && body.proposal && body.proposal.kind === 'LOAD_PROPOSAL') {
      const check = await revalidateLoadProposal(
        prisma as unknown as RevalidateProposalDb,
        auth.companyId,
        body.proposal
      );
      return NextResponse.json({ revalidation: check });
    }
    if (auth.isDemo) {
      return demoRestrictionResponse('Revalidating persisted automation runs');
    }

    const actionRun = await prisma.automationActionExecution.findFirst({
      where: {
        executionId,
        companyId: auth.companyId,
        outputType: 'LOAD_PROPOSAL',
        ...(typeof body.stepId === 'string' && body.stepId ? { stepId: body.stepId } : {}),
      },
      orderBy: { sortOrder: 'asc' },
    });

    if (!actionRun || !actionRun.outputPayload) {
      return NextResponse.json(
        { error: 'Load proposal output not found for this execution.' },
        { status: 404 }
      );
    }

    const check = await revalidateLoadProposal(
      prisma as unknown as RevalidateProposalDb,
      auth.companyId,
      actionRun.outputPayload as unknown as LoadProposalOutputPayload
    );
    return NextResponse.json({ revalidation: check });
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { error: 'Automation database migration is pending deployment.', code: 'SCHEMA_SYNC_REQUIRED' },
        { status: 503 }
      );
    }
    console.error('[POST /api/automations/executions/[executionId]/revalidate]', err);
    return NextResponse.json({ error: 'Failed to revalidate proposal.' }, { status: 500 });
  }
}
