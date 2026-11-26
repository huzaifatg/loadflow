import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { prisma } from '@/lib/prisma';

function getDemoAuthConfig() {
  const email = process.env.DEMO_USER_EMAIL?.trim();
  const password = process.env.DEMO_USER_PASSWORD;

  // Prefer dedicated demo Supabase project credentials when provisioned;
  // never silently mix a different Supabase project if URL/key is half-configured.
  const demoUrl = process.env.DEMO_SUPABASE_URL?.trim();
  const demoAnonKey = process.env.DEMO_SUPABASE_ANON_KEY?.trim();

  if (demoUrl || demoAnonKey) {
    return {
      email,
      password,
      supabaseUrl: demoUrl,
      supabaseAnonKey: demoAnonKey,
      isolatedProject: true,
    };
  }

  return {
    email,
    password,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(),
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim(),
    isolatedProject: false,
  };
}

export async function GET(request: Request) {
  const config = getDemoAuthConfig();

  if (!config.email || !config.password || !config.supabaseUrl || !config.supabaseAnonKey) {
    return NextResponse.json(
      { error: 'Demo environment credentials are not configured.' },
      { status: 500 }
    );
  }

  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Safe to ignore if cookie store rejects outside response context
          }
        },
      },
    });

    const { data, error } = await supabase.auth.signInWithPassword({
      email: config.email,
      password: config.password,
    });

    if (error || !data.user) {
      console.error('Demo login failed:', error?.message);
      return NextResponse.json(
        { error: 'Failed to authenticate demo user.' },
        { status: 401 }
      );
    }

    // Strict isolation guard: verify the signed-in demo user maps ONLY to an
    // explicit demo company (isDemo === true and optional DEMO_COMPANY_ID).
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
        { error: 'Demo workspace is not isolated or configured properly.' },
        { status: 503 }
      );
    }

    return NextResponse.redirect(new URL('/dashboard', request.url));
  } catch (error) {
    console.error('Demo route error:', error);
    return NextResponse.json(
      { error: 'Internal server error.' },
      { status: 500 }
    );
  }
}
