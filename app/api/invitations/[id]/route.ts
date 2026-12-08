import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { invalidIdResponse, unauthorizedResponse, validatePathId } from '@/lib/security';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { revokeCompanyInvitation } from '@/lib/services/invitations';

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) return demoRestrictionResponse('Revoking workspace invitations');

    const id = validatePathId((await params).id);
    if (!id) return invalidIdResponse();

    const result = await revokeCompanyInvitation(prisma, {
      companyId: auth.companyId,
      invitationId: id,
      actorUserId: auth.userId,
      actorEmail: auth.email,
      actorRole: auth.role,
    });

    if (!result.ok) {
      return NextResponse.json(
        { data: null, error: { message: result.error }, code: result.code },
        { status: result.status }
      );
    }

    return NextResponse.json({ data: result.data, error: null });
  } catch (error) {
    console.error('DELETE /api/invitations/[id] error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to revoke invitation.' } },
      { status: 500 }
    );
  }
}
