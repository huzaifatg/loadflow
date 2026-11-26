// ─── Public Route Allowlist ─────────────────────────────────────────────────
// Pure helper shared between Next.js session middleware and automated tests so
// public commercial/auth pages stay accessible while dashboard routes stay gated.

const PUBLIC_EXACT_ROUTES = new Set([
  '/',
  '/request-access',
  '/privacy',
  '/terms',
  '/contact',
  '/forgot-password',
  '/reset-password',
  '/workspace-unavailable',
  '/opengraph-image',
  '/twitter-image',
]);

const PUBLIC_PREFIX_ROUTES = [
  '/login',
  '/signup',
  '/auth',
  '/invite',
  '/track',
  '/api',
] as const;

export function isPublicRoute(pathname: string): boolean {
  if (PUBLIC_EXACT_ROUTES.has(pathname)) return true;
  return PUBLIC_PREFIX_ROUTES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
