import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { forbiddenResponse, unauthorizedResponse } from '@/lib/security';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { canViewInvitations } from '@/lib/security/roles';
import {
  createCompanyInvitation,
  listCompanyInvitations,
} from '@/lib/services/invitations';
import { siteConfig } from '@/lib/site-config';

export async function GET() {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();

    if (!canViewInvitations(auth.role)) {
      return forbiddenResponse('Only company owners or admins can view invitations.');
    }

    const invitations = await listCompanyInvitations(prisma, auth.companyId);
    return NextResponse.json({ data: invitations, error: null });
  } catch (error) {
    console.error('GET /api/invitations error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to load company invitations.' } },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) return demoRestrictionResponse('Inviting workspace members');

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid JSON request body.' } },
        { status: 400 }
      );
    }

    const result = await createCompanyInvitation(prisma, {
      companyId: auth.companyId,
      actorUserId: auth.userId,
      actorEmail: auth.email,
      actorRole: auth.role,
      email: body.email,
      role: body.role ?? 'MEMBER',
    });

    if (!result.ok) {
      return NextResponse.json(
        { data: null, error: { message: result.error }, code: result.code },
        { status: result.status }
      );
    }

    const origin = request.nextUrl.origin || siteConfig.url;
    const inviteUrl = `${origin}/invite/${result.data.rawToken}`;

    return NextResponse.json(
      {
        data: {
          invitation: result.data.invitation,
          inviteUrl,
        },
        error: null,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/invitations error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to create invitation.' } },
      { status: 500 }
    );
  }
}
