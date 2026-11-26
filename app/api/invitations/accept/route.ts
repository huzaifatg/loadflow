import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { sanitizePlainText } from '@/lib/services/access-requests';
import {
  acceptInvitation,
  inspectInvitationByToken,
  isValidInvitationTokenFormat,
  normalizeInviteEmail,
} from '@/lib/services/invitations';

const ACCEPT_LIMIT = 10;
const ACCEPT_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`invite-accept:${ip}`, ACCEPT_LIMIT, ACCEPT_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: `Too many invitation attempts. Try again in ${rate.retryAfterSeconds} seconds.`,
          },
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid JSON request body.' } },
        { status: 400 }
      );
    }

    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!isValidInvitationTokenFormat(token)) {
      return NextResponse.json(
        { data: null, error: { message: 'Invalid invitation token format.' } },
        { status: 400 }
      );
    }

    // Mode A: User is already signed in
    const existingUser = await getCurrentUser();
    if (existingUser) {
      if (!existingUser.email) {
        return NextResponse.json(
          { data: null, error: { message: 'Authenticated account has no email address.' } },
          { status: 400 }
        );
      }

      const result = await acceptInvitation(prisma, {
        rawToken: token,
        userId: existingUser.id,
        userEmail: existingUser.email,
      });

      if (!result.ok) {
        return NextResponse.json(
          { data: null, error: { message: result.error }, code: result.code },
          { status: result.status }
        );
      }

      return NextResponse.json({ data: result.data, error: null });
    }

    // Mode B: Unauthenticated invitee creating a brand-new password account
    const inspected = await inspectInvitationByToken(prisma, token);
    if (!inspected) {
      return NextResponse.json(
        { data: null, error: { message: 'Invitation link is invalid or does not exist.' } },
        { status: 404 }
      );
    }
    if (!inspected.valid) {
      const message =
        inspected.reason === 'EXPIRED'
          ? 'This invitation link has expired.'
          : inspected.reason === 'REVOKED'
            ? 'This invitation has been revoked.'
            : inspected.reason === 'ACCEPTED'
              ? 'This invitation has already been used.'
              : 'This invitation cannot be accepted.';
      return NextResponse.json(
        { data: null, error: { message }, code: inspected.reason },
        { status: inspected.reason === 'ACCEPTED' ? 409 : 410 }
      );
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        {
          data: null,
          error: { message: 'Password must be between 8 and 128 characters.' },
        },
        { status: 400 }
      );
    }

    const cleanFullName = sanitizePlainText(body.fullName, 120);
    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        {
          data: null,
          code: 'ADMIN_CLIENT_UNAVAILABLE',
          error: {
            message:
              'Account creation on invite links requires server-side SUPABASE_SERVICE_ROLE_KEY configuration, or sign in with an existing account first.',
          },
        },
        { status: 503 }
      );
    }

    const inviteEmail = normalizeInviteEmail(inspected.email);
    const { data: createdAuth, error: createError } = await admin.auth.admin.createUser({
      email: inviteEmail,
      password,
      email_confirm: true,
      user_metadata: cleanFullName ? { full_name: cleanFullName } : undefined,
    });

    if (createError || !createdAuth.user) {
      const msg = createError?.message?.toLowerCase() ?? '';
      if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
        return NextResponse.json(
          {
            data: null,
            code: 'ACCOUNT_EXISTS',
            error: {
              message:
                'An account already exists for this email address. Please sign in with your password to accept this invitation.',
            },
          },
          { status: 409 }
        );
      }

      console.error('[invitations/accept] createUser error:', createError?.message);
      return NextResponse.json(
        { data: null, error: { message: 'Unable to create your user account right now.' } },
        { status: 500 }
      );
    }

    const acceptResult = await acceptInvitation(prisma, {
      rawToken: token,
      userId: createdAuth.user.id,
      userEmail: inviteEmail,
    });

    if (!acceptResult.ok) {
      // Compensating rollback: do not leave an unattached orphaned auth account
      await admin.auth.admin.deleteUser(createdAuth.user.id).catch((e) => {
        console.error('[invitations/accept] rollback deleteUser failed:', e);
      });
      return NextResponse.json(
        { data: null, error: { message: acceptResult.error }, code: acceptResult.code },
        { status: acceptResult.status }
      );
    }

    // Establish browser session cookie so user enters /dashboard directly
    const supabase = await createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: inviteEmail,
      password,
    });

    return NextResponse.json({
      data: {
        ...acceptResult.data,
        signedIn: !signInError,
      },
      error: null,
    });
  } catch (error) {
    console.error('POST /api/invitations/accept error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Failed to accept invitation.' } },
      { status: 500 }
    );
  }
}
