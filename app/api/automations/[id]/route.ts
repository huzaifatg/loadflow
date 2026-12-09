import { NextResponse, type NextRequest } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse, invalidIdResponse, isValidUuid } from '@/lib/security';
import { canManageAutomations, canViewAutomations } from '@/lib/security/roles';
import { demoRestrictionResponse } from '@/lib/security/demo';
import {
  getAutomationDetail,
  updateAutomationDraft,
  archiveOrDeleteAutomation,
} from '@/lib/automations/service';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (!canViewAutomations(auth.role)) {
      return NextResponse.json({ error: 'Insufficient role permissions.' }, { status: 403 });
    }

    const { id } = await params;
    if (!isValidUuid(id)) return invalidIdResponse();
    if (auth.isDemo) {
      return demoRestrictionResponse('Loading persisted demo automations');
    }

    const res = await getAutomationDetail(prisma, auth.companyId, id);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ automation: res.data });
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { error: 'Automation database migration is pending deployment.', code: 'SCHEMA_SYNC_REQUIRED' },
        { status: 503 }
      );
    }
    console.error('[GET /api/automations/[id]]', err);
    return NextResponse.json({ error: 'Failed to load automation.' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) {
      return demoRestrictionResponse('Saving automation edits');
    }
    if (!canManageAutomations(auth.role)) {
      return NextResponse.json(
        { error: 'Only workspace Owners and Admins can modify automations.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!isValidUuid(id)) return invalidIdResponse();

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const res = await updateAutomationDraft(prisma, auth.companyId, id, auth.userId, {
      name: body.name,
      description: body.description,
      definition: body.definition,
    });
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
    console.error('[PATCH /api/automations/[id]]', err);
    return NextResponse.json({ error: 'Failed to update automation.' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) {
      return demoRestrictionResponse('Archiving or deleting automations');
    }
    if (!canManageAutomations(auth.role)) {
      return NextResponse.json(
        { error: 'Only workspace Owners and Admins can remove automations.' },
        { status: 403 }
      );
    }

    const { id } = await params;
    if (!isValidUuid(id)) return invalidIdResponse();

    const res = await archiveOrDeleteAutomation(prisma, auth.companyId, id, auth.userId);
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json(res.data);
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { error: 'Automation database migration is pending deployment.', code: 'SCHEMA_SYNC_REQUIRED' },
        { status: 503 }
      );
    }
    console.error('[DELETE /api/automations/[id]]', err);
    return NextResponse.json({ error: 'Failed to remove automation.' }, { status: 500 });
  }
}
