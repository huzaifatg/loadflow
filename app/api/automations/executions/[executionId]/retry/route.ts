import { NextResponse, type NextRequest } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse, invalidIdResponse, isValidUuid } from '@/lib/security';
import { canManageAutomations } from '@/lib/security/roles';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { retryAutomationExecution } from '@/lib/automations/service';

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ executionId: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) {
      return demoRestrictionResponse('Retrying live automation executions');
    }
    if (!canManageAutomations(auth.role)) {
      return NextResponse.json(
        { error: 'Only workspace Owners and Admins can retry failed automation executions.' },
        { status: 403 }
      );
    }

    const { executionId } = await params;
    if (!isValidUuid(executionId)) return invalidIdResponse();

    const res = await retryAutomationExecution(prisma, auth.companyId, executionId);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ execution: res.data });
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { error: 'Automation database migration is pending deployment.', code: 'SCHEMA_SYNC_REQUIRED' },
        { status: 503 }
      );
    }
    console.error('[POST /api/automations/executions/[executionId]/retry]', err);
    return NextResponse.json({ error: 'Failed to retry automation execution.' }, { status: 500 });
  }
}
