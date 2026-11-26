import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { unauthorizedResponse } from '@/lib/security';

export async function GET() {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();

    const members = await prisma.companyMember.findMany({
      where: { companyId: auth.companyId },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
    });

    let emailByUserId = new Map<string, string>();
    const userIds = members.map((m) => m.userId);
    if (userIds.length > 0 && !auth.isDemo) {
      try {
        const rows = await prisma.$queryRaw<{ id: string; email: string }[]>`
          SELECT id::text AS id, email FROM auth.users WHERE id = ANY(${userIds}::uuid[])
        `;
        emailByUserId = new Map(rows.map((r) => [r.id, r.email]));
      } catch {
        // Fallback safely if auth schema cannot be queried from current DB role
      }
    }

    const data = members.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role,
      email:
        m.userId === auth.userId
          ? auth.email
          : auth.isDemo
            ? 'demo-member@northwind.example'
            : emailByUserId.get(m.userId) ?? 'Team member',
      isCurrentUser: m.userId === auth.userId,
      createdAt: m.createdAt,
    }));

    return NextResponse.json({ data, error: null });
  } catch (error) {
    console.error('GET /api/company/members error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to load company members.' } },
      { status: 500 }
    );
  }
}
