import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import {
  forbiddenResponse,
  invalidIdResponse,
  unauthorizedResponse,
  validatePathId,
} from '@/lib/security';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { canRemoveMember } from '@/lib/security/roles';
import { recordActivity } from '@/lib/services/activity';

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ memberId: string }> }
) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) return demoRestrictionResponse('Removing workspace members');

    const memberId = validatePathId((await params).memberId);
    if (!memberId) return invalidIdResponse();

    const target = await prisma.companyMember.findFirst({
      where: { id: memberId, companyId: auth.companyId },
    });

    if (!target) {
      return NextResponse.json(
        { data: null, error: { message: 'Team member not found.' } },
        { status: 404 }
      );
    }

    const ownerCount = await prisma.companyMember.count({
      where: { companyId: auth.companyId, role: 'OWNER' },
    });

    if (!canRemoveMember(auth.role, auth.userId, target.role, target.userId, ownerCount)) {
      return forbiddenResponse(
        'You do not have permission to remove this member, or cannot remove the last owner.'
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.companyMember.delete({
        where: { id: target.id, companyId: auth.companyId },
      });

      if (auth.company.billingOwnerUserId === target.userId) {
        await tx.company.update({
          where: { id: auth.companyId },
          data: { billingOwnerUserId: null },
        });
      }

      await recordActivity(tx, auth.companyId, { userId: auth.userId, label: auth.email }, [
        {
          entityType: 'COMPANY',
          entityId: auth.companyId,
          type: 'MEMBER_REMOVED',
          message: `Removed workspace member (${target.role})`,
          metadata: { removedMemberId: target.id, removedRole: target.role },
        },
      ]);
    });

    return NextResponse.json({ data: { id: target.id }, error: null });
  } catch (error) {
    console.error('DELETE /api/company/members/[memberId] error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to remove workspace member.' } },
      { status: 500 }
    );
  }
}
