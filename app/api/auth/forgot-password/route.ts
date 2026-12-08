import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { isDemoUserEmail } from '@/lib/security/demo';
import { siteConfig } from '@/lib/site-config';

const RECOVERY_LIMIT = 5;
const RECOVERY_WINDOW_MS = 15 * 60 * 1000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`forgot-password:${ip}`, RECOVERY_LIMIT, RECOVERY_WINDOW_MS);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          data: null,
          error: {
            message: `Too many password recovery attempts. Please wait ${rate.retryAfterSeconds} seconds.`,
          },
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        }
      );
    }

    const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(rawEmail) || rawEmail.length > 254) {
      return NextResponse.json(
        { data: null, error: { message: 'Please enter a valid email address.' } },
        { status: 400 }
      );
    }

    // Never issue recovery emails for the shared demo account, while keeping
    // the response identical so account existence is never disclosed.
    if (!isDemoUserEmail(rawEmail)) {
      const supabase = await createClient();
      const origin = request.nextUrl.origin || siteConfig.url;
      const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent('/reset-password')}`;
      const { error } = await supabase.auth.resetPasswordForEmail(rawEmail, { redirectTo });
      if (error) {
        console.warn('[auth/forgot-password] Provider resetPasswordForEmail notice:', error.message);
      }
    }

    return NextResponse.json({
      data: {
        message:
          'If an active LoadFlow account exists for that email address and email delivery is configured, a password reset link has been sent.',
      },
      error: null,
    });
  } catch (error) {
    console.error('POST /api/auth/forgot-password error:', error);
    return NextResponse.json(
      { data: null, error: { message: 'Unable to process password recovery right now.' } },
      { status: 500 }
    );
  }
}
