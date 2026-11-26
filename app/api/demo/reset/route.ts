import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isValidUuid } from '@/lib/security/constants';
import { NonDemoCompanyError, resetDemoCompany } from '@/lib/services/demo-reset';

function isAuthorizedResetCaller(authHeader: string | null): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  if (token.length < 16) return false;

  const resetSecret = process.env.DEMO_RESET_SECRET?.trim();
  const cronSecret = process.env.DEMO_CRON_SECRET?.trim();

  if (resetSecret && resetSecret.length >= 16 && token === resetSecret) return true;
  if (cronSecret && cronSecret.length >= 16 && token === cronSecret) return true;
  return false;
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_RESET !== 'true') {
    return NextResponse.json(
      { error: 'Demo reset is disabled in production unless ALLOW_DEMO_RESET=true.' },
      { status: 403 }
    );
  }

  const resetSecret = process.env.DEMO_RESET_SECRET?.trim();
  const cronSecret = process.env.DEMO_CRON_SECRET?.trim();
  const hasValidConfiguredSecret =
    (resetSecret && resetSecret.length >= 16) || (cronSecret && cronSecret.length >= 16);

  if (!hasValidConfiguredSecret) {
    console.error('[SECURITY] DEMO_RESET_SECRET or DEMO_CRON_SECRET (>=16 chars) is missing.');
    return NextResponse.json({ error: 'Server configuration error.' }, { status: 500 });
  }

  if (!isAuthorizedResetCaller(request.headers.get('Authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    let targetCompanyId = process.env.DEMO_COMPANY_ID?.trim() || null;
    let demoUserId: string | undefined;

    const demoEmail = process.env.DEMO_USER_EMAIL?.trim().toLowerCase();
    if (demoEmail) {
      const users = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM auth.users WHERE lower(email) = ${demoEmail} LIMIT 1
      `;
      if (users[0]?.id) {
        demoUserId = users[0].id;
        if (!targetCompanyId) {
          const member = await prisma.companyMember.findFirst({
            where: { userId: demoUserId, company: { isDemo: true } },
            select: { companyId: true },
          });
          targetCompanyId = member?.companyId ?? null;
        }
      }
    }

    if (!targetCompanyId) {
      const demoCompanies = await prisma.company.findMany({
        where: { isDemo: true },
        select: { id: true },
        take: 2,
      });
      if (demoCompanies.length === 1) {
        targetCompanyId = demoCompanies[0].id;
      }
    }

    if (!targetCompanyId || !isValidUuid(targetCompanyId)) {
      return NextResponse.json(
        { error: 'No isolated demo company (isDemo=true) could be resolved.' },
        { status: 404 }
      );
    }

    const result = await resetDemoCompany(prisma, targetCompanyId, { demoUserId });

    return NextResponse.json({
      success: true,
      message: 'Demo workspace reset cleanly.',
      counts: result.counts,
    });
  } catch (error: unknown) {
    if (error instanceof NonDemoCompanyError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    console.error('Demo reset failed:', error);
    return NextResponse.json(
      {
        error: 'Failed to reset demo environment',
        ...(process.env.NODE_ENV !== 'production' && error instanceof Error
          ? { details: error.message }
          : {}),
      },
      { status: 500 }
    );
  }
}
