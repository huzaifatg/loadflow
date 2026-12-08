import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { forbiddenResponse, unauthorizedResponse } from '@/lib/security';
import { isPlatformAdminEmail } from '@/lib/security/platform-admin';
import { listAccessRequests } from '@/lib/services/access-requests';

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return unauthorizedResponse();

    if (!isPlatformAdminEmail(user.email)) {
      return forbiddenResponse('Platform administrator access is required.');
    }

    const status = request.nextUrl.searchParams.get('status');
    const items = await listAccessRequests(prisma, status);

    return NextResponse.json({ data: items, error: null });
  } catch (error) {
    console.error('GET /api/admin/access-requests error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to load access requests.' } },
      { status: 500 }
    );
  }
}
