import { NextResponse, type NextRequest } from 'next/server';
import { prisma, isPrismaSchemaSyncError } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse } from '@/lib/security';
import { canManageAutomations, canViewAutomations } from '@/lib/security/roles';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { listAutomations, createAutomation } from '@/lib/automations/service';
import { AUTOMATION_TEMPLATES } from '@/lib/automations/templates';

export async function GET() {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (!canViewAutomations(auth.role)) {
      return NextResponse.json({ error: 'Insufficient role permissions.' }, { status: 403 });
    }

    if (auth.isDemo) {
      return NextResponse.json({
        automations: [],
        templates: AUTOMATION_TEMPLATES,
        isDemo: true,
        canManage: false,
      });
    }

    const automations = await listAutomations(prisma, auth.companyId);
    return NextResponse.json({
      automations,
      templates: AUTOMATION_TEMPLATES,
      isDemo: false,
      canManage: canManageAutomations(auth.role),
    });
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        {
          error: 'Automation database migration is pending deployment.',
          code: 'SCHEMA_SYNC_REQUIRED',
        },
        { status: 503 }
      );
    }
    console.error('[GET /api/automations]', err);
    return NextResponse.json({ error: 'Failed to load automations.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) {
      return demoRestrictionResponse('Creating or saving persistent automations');
    }
    if (!canManageAutomations(auth.role)) {
      return NextResponse.json(
        { error: 'Only workspace Owners and Admins can create or modify automations.' },
        { status: 403 }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const res = await createAutomation(prisma, auth.companyId, auth.userId, {
      name: body.name,
      description: body.description,
      templateKey: body.templateKey,
      definition: body.definition,
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error, ...(res.issues ? { issues: res.issues } : {}) },
        { status: res.status }
      );
    }

    return NextResponse.json({ automation: res.data }, { status: 201 });
  } catch (err) {
    if (isPrismaSchemaSyncError(err)) {
      return NextResponse.json(
        { error: 'Automation database migration is pending deployment.', code: 'SCHEMA_SYNC_REQUIRED' },
        { status: 503 }
      );
    }
    console.error('[POST /api/automations]', err);
    return NextResponse.json({ error: 'Failed to create automation.' }, { status: 500 });
  }
}
