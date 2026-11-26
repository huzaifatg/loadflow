import { type NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext } from '@/lib/auth';
import { forbiddenResponse, unauthorizedResponse } from '@/lib/security';
import { demoRestrictionResponse } from '@/lib/security/demo';
import { canManageBilling, canManageCompanySettings } from '@/lib/security/roles';
import { revalidatePath } from 'next/cache';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function PATCH(request: NextRequest) {
  try {
    const auth = await getAuthContext();
    if (!auth) return unauthorizedResponse();
    if (auth.isDemo) return demoRestrictionResponse('Editing company settings');

    if (!canManageCompanySettings(auth.role)) {
      return forbiddenResponse('Only company owners or admins can update company settings.');
    }

    const company = auth.company;
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid JSON request body.' } },
        { status: 400 }
      );
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return NextResponse.json(
        { data: null, error: { message: 'Company name is required' } },
        { status: 400 }
      );
    }

    let billingEmailUpdate: string | null | undefined = undefined;
    if (body.billingEmail !== undefined) {
      if (!canManageBilling(auth.role)) {
        return forbiddenResponse('Only the company owner can update billing settings.');
      }
      if (body.billingEmail === null || body.billingEmail === '') {
        billingEmailUpdate = null;
      } else if (typeof body.billingEmail === 'string') {
        const trimmed = body.billingEmail.trim().toLowerCase();
        if (!EMAIL_REGEX.test(trimmed) || trimmed.length > 254) {
          return NextResponse.json(
            { data: null, error: { message: 'Billing email must be a valid email address.' } },
            { status: 400 }
          );
        }
        billingEmailUpdate = trimmed;
      } else {
        return NextResponse.json(
          { data: null, error: { message: 'Invalid billing email value.' } },
          { status: 400 }
        );
      }
    }

    const updatedCompany = await prisma.company.update({
      where: { id: company.id },
      data: {
        name,
        ...(typeof body.timezone === 'string' ? { timezone: body.timezone } : {}),
        ...(typeof body.units === 'string' ? { units: body.units } : {}),
        ...(typeof body.emailNotifications === 'boolean'
          ? { emailNotifications: body.emailNotifications }
          : {}),
        ...(typeof body.dispatchAlerts === 'boolean'
          ? { dispatchAlerts: body.dispatchAlerts }
          : {}),
        ...(typeof body.weeklyReport === 'boolean'
          ? { weeklyReport: body.weeklyReport }
          : {}),
        ...(typeof body.fullName === 'string' ? { fullName: body.fullName.trim() } : {}),
        ...(typeof body.displayName === 'string' ? { displayName: body.displayName.trim() } : {}),
        ...(typeof body.phone === 'string' ? { phone: body.phone.trim() } : {}),
        ...(billingEmailUpdate !== undefined ? { billingEmail: billingEmailUpdate } : {}),
      },
    });

    revalidatePath('/settings');
    revalidatePath('/', 'layout');

    return NextResponse.json({ data: updatedCompany, error: null }, { status: 200 });
  } catch (error) {
    console.error('PATCH /api/company error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to update company' } },
      { status: 500 }
    );
  }
}
