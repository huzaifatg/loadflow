import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { isPrismaSchemaSyncError, prisma } from '@/lib/prisma';

function getDemoAuthConfig() {
  const email = process.env.DEMO_USER_EMAIL?.trim();
  const password = process.env.DEMO_USER_PASSWORD;

  // Prefer dedicated demo Supabase project credentials when provisioned;
  // never silently mix URL/key across different projects.
  const demoUrl = process.env.DEMO_SUPABASE_URL?.trim();
  const demoAnonKey = process.env.DEMO_SUPABASE_ANON_KEY?.trim();

  if (demoUrl || demoAnonKey) {
    return {
      email,
      password,
      supabaseUrl: demoUrl,
      supabaseAnonKey: demoAnonKey,
    };
  }

  return {
    email,
    password,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(),
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
  };
}

export async function GET(request: Request) {
  const config = getDemoAuthConfig();

  if (!config.email || !config.password || !config.supabaseUrl || !config.supabaseAnonKey) {
    return NextResponse.json(
      {
        error: 'Demo environment credentials are not configured on the server.',
        code: 'DEMO_NOT_CONFIGURED',
      },
      { status: 503 }
    );
  }

  const cookieStore = await cookies();
  const pendingCookies: { name: string; value: string; options?: CookieOptions }[] = [];

  const supabase = createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        pendingCookies.push(...cookiesToSet);
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Redirect response below also attaches all pendingCookies explicitly
        }
      },
    },
  });

  let signedIn = false;

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: config.email,
      password: config.password,
    });

    if (error || !data.user) {
      console.error('Demo login failed:', error?.message);
      return NextResponse.json(
        { error: 'Failed to authenticate demo user.', code: 'DEMO_AUTH_FAILED' },
        { status: 401 }
      );
    }

    signedIn = true;

    // Strict isolation guard: verify the signed-in demo user maps ONLY to an
    // explicit demo company (`isDemo === true` and optional `DEMO_COMPANY_ID`).
    const member = await prisma.companyMember.findFirst({
      where: { userId: data.user.id },
      include: { company: true },
    });

    const expectedDemoCompanyId = process.env.DEMO_COMPANY_ID?.trim();
    const isValidDemoTenant =
      Boolean(member?.company) &&
      member!.company.isDemo === true &&
      (!expectedDemoCompanyId || member!.company.id === expectedDemoCompanyId);

    if (!isValidDemoTenant) {
      await supabase.auth.signOut().catch(() => {});
      console.error(
        '[SECURITY] Demo login blocked: demo account is not bound to an isolated isDemo=true company.'
      );
      return NextResponse.json(
        {
          error: 'Demo workspace is not isolated or configured properly.',
          code: 'DEMO_ISOLATION_REQUIRED',
        },
        { status: 503 }
      );
    }

    const redirectResponse = NextResponse.redirect(new URL('/dashboard', request.url));
    for (const { name, value, options } of pendingCookies) {
      redirectResponse.cookies.set(name, value, options);
    }
    return redirectResponse;
  } catch (error) {
    if (signedIn) {
      await supabase.auth.signOut().catch(() => {});
    }

    if (isPrismaSchemaSyncError(error)) {
      console.error('Demo route schema error: Sprint 20 migration is not applied to this database.');
      return NextResponse.json(
        {
          error: 'Demo workspace setup is incomplete: database schema migration is pending.',
          code: 'SCHEMA_NOT_SYNCED',
        },
        { status: 503 }
      );
    }

    console.error('Demo route error:', error);
    return NextResponse.json(
      { error: 'Unable to launch demo workspace right now.', code: 'DEMO_UNAVAILABLE' },
      { status: 500 }
    );
  }
}
