import { NextResponse, type NextRequest } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse, invalidIdResponse, isValidUuid } from '@/lib/security';
import { canViewAutomations } from '@/lib/security/roles';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { getAutomationExecutionDetail } from '@/lib/automations/service';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ executionId: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (!canViewAutomations(auth.role)) {
      return NextResponse.json({ error: 'Insufficient role permissions.' }, { status: 403 });
    }
    if (auth.isDemo) {
      return demoRestrictionResponse('Viewing live execution records');
    }

    const { executionId } = await params;
    if (!isValidUuid(executionId)) return invalidIdResponse();

    const res = await getAutomationExecutionDetail(prisma, auth.companyId, executionId);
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
    console.error('[GET /api/automations/executions/[executionId]]', err);
    return NextResponse.json({ error: 'Failed to load execution detail.' }, { status: 500 });
  }
}
