import { NextResponse, type NextRequest } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse, invalidIdResponse, isValidUuid } from '@/lib/security';
import { canViewAutomations } from '@/lib/security/roles';
import { EXECUTION_STATUSES } from '@/lib/automations/types';
import { listAutomationExecutions } from '@/lib/automations/service';

export async function GET(request: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (!canViewAutomations(auth.role)) {
      return NextResponse.json({ error: 'Insufficient role permissions.' }, { status: 403 });
    }

    if (auth.isDemo) {
      return NextResponse.json({ executions: [], isDemo: true });
    }

    const { searchParams } = new URL(request.url);
    const automationId = searchParams.get('automationId') || undefined;
    if (automationId && !isValidUuid(automationId)) {
      return invalidIdResponse();
    }

    const rawStatus = searchParams.get('status') || undefined;
    if (rawStatus && !EXECUTION_STATUSES.includes(rawStatus as never)) {
      return NextResponse.json({ error: 'Invalid execution status filter.' }, { status: 400 });
    }

    const rawTake = searchParams.get('take');
    const take = rawTake ? Math.min(Math.max(Number(rawTake) || 30, 1), 100) : 30;

    const executions = await listAutomationExecutions(prisma, auth.companyId, {
      automationId,
      status: rawStatus,
      take,
    });

    return NextResponse.json({ executions, isDemo: false });
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { error: 'Automation database migration is pending deployment.', code: 'SCHEMA_SYNC_REQUIRED' },
        { status: 503 }
      );
    }
    console.error('[GET /api/automations/executions]', err);
    return NextResponse.json({ error: 'Failed to load execution history.' }, { status: 500 });
  }
}
