import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { forbiddenResponse, unauthorizedResponse } from '@/lib/security';
import { isPlatformAdminEmail } from '@/lib/security/platform-admin';
import { reviewAccessRequest } from '@/lib/services/access-requests';
import { siteConfig } from '@/lib/site-config';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || !user.email) return unauthorizedResponse();

    if (!isPlatformAdminEmail(user.email)) {
      return forbiddenResponse('Platform administrator access is required.');
    }

    const { id } = await params;

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid JSON request body.' } },
        { status: 400 }
      );
    }

    const result = await reviewAccessRequest(prisma, {
      requestId: id,
      decision: body.decision,
      reviewNotes: body.reviewNotes,
      adminUserId: user.id,
      adminEmail: user.email,
    });

    if (!result.ok) {
      return NextResponse.json(
        { data: null, error: { message: result.error } },
        { status: result.status }
      );
    }

    const origin = request.nextUrl.origin || siteConfig.url;
    const inviteUrl = result.data.rawInviteToken
      ? `${origin}/invite/${result.data.rawInviteToken}`
      : null;

    return NextResponse.json({
      data: {
        request: result.data.request,
        provisionedCompanyId: result.data.provisionedCompanyId,
        inviteUrl,
      },
      error: null,
    });
  } catch (error) {
    console.error('PATCH /api/admin/access-requests/[id] error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to update access request.' } },
      { status: 500 }
    );
  }
}
