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

    const DRY_RUN_EXECUTION_ID = '00000000-0000-4000-8000-000000000000';

    if (executionId === DRY_RUN_EXECUTION_ID) {
      if (!body.proposal || body.proposal.kind !== 'LOAD_PROPOSAL' || !Array.isArray(body.proposal.plans)) {
        return NextResponse.json(
          { error: 'Valid dry-run load proposal payload is required.' },
          { status: 400 }
        );
      }
      const totalDeliveries = body.proposal.plans.reduce(
        (sum, p) => sum + (Array.isArray(p?.deliveries) ? p.deliveries.length : 0),
        0
      );
      if (body.proposal.plans.length > 50 || totalDeliveries > 200) {
        return NextResponse.json(
          { error: 'Proposal payload exceeds revalidation limits.' },
          { status: 400 }
        );
      }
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
