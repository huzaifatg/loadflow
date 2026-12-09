import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse, isValidUuid } from '@/lib/security';
import { canViewAutomations } from '@/lib/security/roles';
import { testWorkflowDefinition, type SimulatorDb } from '@/lib/automations/simulator';

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (!canViewAutomations(auth.role)) {
      return NextResponse.json({ error: 'Insufficient role permissions.' }, { status: 403 });
    }

    let body: {
      definition?: unknown;
      mode?: 'sample' | 'workspace';
      automationId?: string;
      automationName?: string;
      sampleOverrides?: Record<string, unknown>;
    };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const mode = body.mode === 'workspace' ? 'workspace' : 'sample';
    const automationId =
      typeof body.automationId === 'string' && isValidUuid(body.automationId)
        ? body.automationId
        : undefined;
    const automationName =
      typeof body.automationName === 'string' ? body.automationName.slice(0, 80) : undefined;

    const simulation = await testWorkflowDefinition(
      prisma as unknown as SimulatorDb,
      auth.companyId,
      {
        definition: body.definition,
        mode,
        automationId,
        automationName,
        sampleOverrides: body.sampleOverrides as never,
      }
    );

    return NextResponse.json({ simulation });
  } catch (err) {
    console.error('[POST /api/automations/test]', err);
    return NextResponse.json({ error: 'Failed to simulate workflow.' }, { status: 500 });
  }
}
