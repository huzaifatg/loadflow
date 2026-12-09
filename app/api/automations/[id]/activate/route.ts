import { NextResponse, type NextRequest } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse, invalidIdResponse, isValidUuid } from '@/lib/security';
import { canManageAutomations } from '@/lib/security/roles';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { activateAutomation } from '@/lib/automations/service';

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) {
      return demoRestrictionResponse('Activating live automations');
    }
    if (!canManageAutomations(auth.role)) {
      return NextResponse.json(
        { error: 'Only workspace Owners and Admins can activate automations.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!isValidUuid(id)) return invalidIdResponse();

    const res = await activateAutomation(prisma, auth.companyId, id, auth.userId);
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, ...(res.issues ? { issues: res.issues } : {}) },
        { status: res.status }
      );
    }
    return NextResponse.json({ automation: res.data });
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { error: 'Automation database migration is pending deployment.', code: 'SCHEMA_SYNC_REQUIRED' },
        { status: 503 }
      );
    }
    console.error('[POST /api/automations/[id]/activate]', err);
    return NextResponse.json({ error: 'Failed to activate automation.' }, { status: 500 });
  }
}
